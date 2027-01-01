// delcc-app/src/lib/profiles.ts
// Saved login profiles for the Default layout (see ../delcc/sketches/login.png).
// Quick-login = refresh token kept per profile. Burner rule still applies: this file
// never leaves the machine, never gets screenshotted.
// Pass #78 (Sonnet S2): the list — which carries the per-profile refresh tokens —
// moved to the DPAPI secure store (lib/secure.ts). The legacy plaintext copy
// (`delcc-profiles`) migrates on first boot and is deleted; plain-browser dev (no
// shell) keeps the documented localStorage behavior. `delcc-active-profile` stays in
// localStorage (a pointer, not a secret).
import type { TokenPair } from "./api";
import { logError } from "./applog";
import { secureGet, securePut } from "./secure";
import { isLockHash, isEncBlob, migrateProfiles } from "./vault";
import { shellInvoke } from "./transport";

// lockPw/savedPw used to be raw strings here (pass #9 lanes 2+3 replaced them with
// lockHash/savedPwEnc — see lib/vault.ts). A profile loaded from old localStorage may
// still carry the legacy fields; lib/vault.ts migrates them once, silently, at boot.
export interface Profile {
  id: string;
  username: string;
  locked: boolean;      // padlock glyph: lock password required to open
  lockHash: { salt: string; hash: string; iterations: number } | null; // PBKDF2(lockPw) — never the raw password
  savedPwEnc: { salt: string; iv: string; ct: string; iterations: number } | null; // AES-GCM(savedPw), key = PBKDF2(lockPw)
  needsReauth: boolean; // yellowed entry: stored token died, log in again
  token: TokenPair | null;
}

const LS = "delcc-profiles";
const SEC_NAME = "profiles";
const LS_ACTIVE = "delcc-active-profile";

// ---- pass #78: DPAPI-backed persistence ----
let cache: Profile[] | null = null;
let useShell: boolean | null = null;
let storeInit: Promise<Profile[]> | null = null;
let persistChain: Promise<void> = Promise.resolve();

// Awaited once by the boot path BEFORE anything reads profiles; idempotent.
export function initProfiles(): Promise<Profile[]> {
  if (!storeInit) {
    storeInit = (async () => {
      let legacyRaw: string | null = null;
      try { legacyRaw = localStorage.getItem(LS); } catch { /* storage unavailable */ }
      useShell = (await shellInvoke()) != null;
      const stored = useShell ? await secureGet(SEC_NAME) : null;
      let parsed: Profile[] = [], fromSecure = false, selected = false, secureNeedsRepair = false;
      let secureRecovery: Profile[] | null = null;
      for (const candidate of [{ raw: stored, secure: true }, { raw: legacyRaw, secure: false }]) {
        if (!candidate.raw || candidate.raw.length > 2_000_000) continue;
        try {
          const value: unknown = JSON.parse(candidate.raw);
          if (!Array.isArray(value)) continue;
          const projected = sanitizeProfiles(value, true);
          // A nonempty junk array is corruption, not an intentional empty store.
          if (value.length > 0 && projected.length === 0) continue;
          // A malformed credential must not make a secure copy authoritative over
          // a usable legacy profile. Keep its identity/lock projection as a last
          // resort if there is no valid fallback; never acknowledge it as durable.
          if (candidate.secure && value.slice(0, 128).some(p => p && typeof p === "object"
            && p.token != null && !validTokenPair(p.token))) {
            secureRecovery = projected;
            continue;
          }
          parsed = projected;
          fromSecure = candidate.secure;
          selected = true;
          break;
        } catch { /* a corrupt secure copy must not destroy the legacy fallback */ }
      }
      if (!selected && secureRecovery) {
        parsed = secureRecovery;
        fromSecure = true;
        secureNeedsRepair = true;
      }
      // Migration runs on a bounded private projection BEFORE modern fields hide
      // its plaintext input. Conversion failure leaves both original stores intact.
      const changed = await migrateProfiles(parsed);
      const modern = sanitizeProfiles(parsed);
      let durable = fromSecure && !changed && !secureNeedsRepair;
      if (useShell) {
        if (changed || (!fromSecure && legacyRaw && modern.length)) durable = await securePut(SEC_NAME, JSON.stringify(modern));
        if (durable) {
          try { localStorage.removeItem(LS); } catch { /* retry next boot */ }
        }
      } else if (changed) {
        try { localStorage.setItem(LS, JSON.stringify(modern)); } catch { /* keep original plaintext recovery copy */ }
      }
      cache = modern;
      return cache;
    })().catch(() => {
      storeInit = null;
      throw new Error("profiles: migration could not complete; stored data was preserved");
    });
  }
  return storeInit;
}

export function loadProfiles(): Profile[] {
  // The cache after initProfiles(); pre-init callers (none on the real boot path —
  // main.ts awaits initProfiles before any render) get the legacy localStorage view.
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(LS);
    if (raw && raw.length <= 2_000_000) return sanitizeProfiles(JSON.parse(raw));
  } catch { /* fresh start */ }
  return [];
}

export function saveProfiles(list: Profile[]): Promise<boolean> {
  // Capture before queueing: callers may mutate a profile during a later refresh.
  let snapshot: string;
  try { snapshot = JSON.stringify(list); } catch { return Promise.resolve(false); }
  cache = list;
  const done = persistChain.then(async (): Promise<boolean> => {
    if (useShell === null) await initProfiles(); // a persist can never outrun the probe
    if (useShell) {
      const ok = await securePut(SEC_NAME, snapshot);
      if (!ok) logError("profiles: secure store write failed — changes stay memory-only this boot");
      if (!ok) return false;
      try { localStorage.removeItem(LS); return true; } catch { return false; }
    } else {
      try { localStorage.setItem(LS, snapshot); return true; } catch { return false; }
    }
  }).catch(() => false);
  persistChain = done.then(() => {}); // a failed write must not wedge the queue
  return done;
}

export function activeId(): string | null {
  try { return localStorage.getItem(LS_ACTIVE); } catch { return null; }
}

export function setActiveId(id: string | null) {
  try {
    if (id) localStorage.setItem(LS_ACTIVE, id);
    else localStorage.removeItem(LS_ACTIVE);
  } catch { /* ignore */ }
}

export function upsertProfile(list: Profile[], p: Profile): Profile[] {
  const i = list.findIndex((x) => x.id === p.id);
  if (i >= 0) list[i] = p;
  else list.push(p);
  return list;
}


// pass #144 (wave-8 W8-L14): only well-shaped records survive the load — a sanitized
// store can be handed to any consumer without a shape guard at every read site.
function validTokenPair(v: unknown): boolean {
  if (v === null) return true;
  if (!v || typeof v !== "object") return false;
  const t = v as Record<string, unknown>;
  return typeof t.access_token === "string" && !!t.access_token.trim()
    && typeof t.refresh_token === "string" && !!t.refresh_token.trim()
    && Number.isFinite(t.access_expires_in) && Number.isFinite(t.refresh_expires_in);
}
function sanitizeProfiles(parsed: unknown, legacy = false): Profile[] {
  if (!Array.isArray(parsed)) return [];
  const out: Profile[] = [];
  for (const raw of parsed.slice(0, 128)) {
    const p = raw as Partial<Profile> | null;
    if (!p || typeof p !== "object") continue;
    if (typeof p.id !== "string" || !p.id || p.id.length > 128) continue;
    if (typeof p.username !== "string" || !p.username || p.username.length > 200) continue;
    if (typeof p.locked !== "boolean") continue;
    // pass #164 (W11-L11): the nested schemas are validated — lockHash/savedPwEnc via
    // the vault's shape guards (bounded iterations, decodable base64), the token pair
    // by shape. A poisoned field is DROPPED (the lock screen then fails closed like a
    // wrong password) instead of being copied unchecked into the auth flow.
    const clean: Profile = {
      id: p.id,
      username: p.username,
      locked: p.locked,
      lockHash: isLockHash(p.lockHash) ? p.lockHash : null,
      savedPwEnc: isEncBlob(p.savedPwEnc) ? p.savedPwEnc : null,
      needsReauth: p.needsReauth === true || (p.token != null && !validTokenPair(p.token)),
      token: validTokenPair(p.token) ? (p.token ?? null) : null,
    };
    if (legacy) {
      const old = raw as { lockPw?: unknown; savedPw?: unknown };
      const target = clean as Profile & { lockPw?: string; savedPw?: string };
      if (typeof old.lockPw === "string" && old.lockPw.length <= 4096) target.lockPw = old.lockPw;
      if (typeof old.savedPw === "string" && old.savedPw.length <= 4096) target.savedPw = old.savedPw;
    }
    out.push(clean);
  }
  return out;
}
