// Bounded local recovery records for ambiguous contest submissions. The exact
// payload is required for a user-requested idempotent retry; credentials are not
// stored. Native builds use the existing DPAPI secure store, browser dev uses its
// documented localStorage fallback.
import { shellInvoke } from "./transport";

export interface PendingSubmissionIntent {
  id: string;
  owner: string;
  contestKey: string;
  problemCode: string;
  languageKey: string;
  participationId: number;
  source: string;
  createdAt: number;
}

interface Store { version: 1; intents: PendingSubmissionIntent[] }
const STORE_NAME = "submission-intents";
const LOCAL_KEY = "delcc-submission-intents-v1";
const MAX_INTENTS = 4;
const MAX_SOURCE_BYTES = 220_000;
const MAX_STORE_BYTES = 248 * 1024;
const MAX_INTENT_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
let secureMode: boolean | null = null;
let cache: Store | null = null;
let chain: Promise<void> = Promise.resolve();
let readChain: Promise<Store> | null = null;

async function storeInvoke(): Promise<Awaited<ReturnType<typeof shellInvoke>>> {
  const invoke = await shellInvoke();
  // A failed desktop bridge probe must not hide native records or move the
  // exact retry source into browser storage. Pin the first backend selection.
  if (secureMode === null) secureMode = invoke !== null || (typeof window !== "undefined" && ("__TAURI__" in window || (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ != null));
  if (secureMode && !invoke) throw new Error("Secure storage is unavailable; pending submissions cannot be checked safely.");
  return secureMode ? invoke : null;
}

function byteLength(value: string): number { return new TextEncoder().encode(value).byteLength; }
function validIntent(value: unknown): value is PendingSubmissionIntent {
  if (!value || typeof value !== "object") return false;
  const x = value as Partial<PendingSubmissionIntent>;
  return typeof x.id === "string" && UUID.test(x.id)
    && typeof x.owner === "string" && x.owner.trim().length > 0 && x.owner.length <= 200
    && typeof x.contestKey === "string" && x.contestKey.length > 0 && x.contestKey.length <= 200
    && typeof x.problemCode === "string" && x.problemCode.length > 0 && x.problemCode.length <= 200
    && typeof x.languageKey === "string" && x.languageKey.length > 0 && x.languageKey.length <= 100
    && Number.isSafeInteger(x.participationId) && (x.participationId as number) > 0
    && typeof x.source === "string" && byteLength(x.source) <= MAX_SOURCE_BYTES
    && Number.isSafeInteger(x.createdAt) && (x.createdAt as number) > 0;
}
function freshIntent(value: PendingSubmissionIntent): boolean {
  const now = Date.now();
  return value.createdAt <= now + 5 * 60 * 1000 && now - value.createdAt <= MAX_INTENT_AGE_MS;
}

async function readStore(): Promise<Store> {
  const invoke = await storeInvoke();
  if (cache) return cache;
  if (!readChain) readChain = (async () => {
  let raw: string | null = null;
  if (invoke) {
    raw = await invoke("secure_get", { name: STORE_NAME }) as string | null;
  } else {
    try { raw = localStorage.getItem(LOCAL_KEY); } catch { throw new Error("Local recovery storage is unavailable."); }
  }
  let intents: PendingSubmissionIntent[] = [];
  let rewrite = false;
  if (raw !== null) {
    if (typeof raw !== "string" || byteLength(raw) > MAX_STORE_BYTES) throw new Error("Pending submission recovery data exceeds its safety limit; no record was changed.");
    let parsed: Partial<Store>;
    try { parsed = JSON.parse(raw) as Partial<Store>; }
    catch { throw new Error("Pending submission recovery data is corrupt; no record was changed."); }
    if (parsed?.version !== 1 || !Array.isArray(parsed.intents) || parsed.intents.length > MAX_INTENTS || !parsed.intents.every(validIntent)) {
      throw new Error("Pending submission recovery data is invalid; no record was changed.");
    }
    const ids = new Set(parsed.intents.map(x => x.id.toLowerCase()));
    if (ids.size !== parsed.intents.length) throw new Error("Pending submission recovery data contains duplicate IDs; no record was changed.");
    intents = parsed.intents.filter(freshIntent).map(x => ({ ...x }));
    rewrite = intents.length !== parsed.intents.length;
  }
  const next: Store = { version: 1, intents };
  if (rewrite) {
    try { await persist(next); } catch { /* retain the expired-record-free view if cleanup is unavailable */ }
  }
  // Publish only after the expiry cleanup settles. A concurrent save must await
  // this read rather than race a late cleanup write with its new recovery data.
  cache = next;
  return next;
  })();
  const pendingRead = readChain;
  try { return await pendingRead; }
  finally { if (readChain === pendingRead) readChain = null; }
}

async function persist(next: Store): Promise<void> {
  const raw = JSON.stringify(next);
  if (byteLength(raw) > MAX_STORE_BYTES) throw new Error("Pending submission recovery storage is full. Resolve an existing pending submission first.");
  const invoke = await storeInvoke();
  if (invoke) {
    await invoke("secure_put", { name: STORE_NAME, plaintext: raw });
  } else {
    try { localStorage.setItem(LOCAL_KEY, raw); }
    catch { throw new Error("Pending submission recovery could not be saved; no submission was sent."); }
  }
  cache = next;
}

function serialized<T>(work: () => Promise<T>): Promise<T> {
  const result = chain.then(work);
  chain = result.then(() => {}, () => {});
  return result;
}

export async function listPendingSubmissionIntents(owner: string): Promise<PendingSubmissionIntent[]> {
  const wanted = owner.trim().toLocaleLowerCase("en-US");
  if (!wanted) return [];
  return (await readStore()).intents.filter(x => x.owner.toLocaleLowerCase("en-US") === wanted).map(x => ({ ...x }));
}

export function savePendingSubmissionIntent(intent: PendingSubmissionIntent): Promise<void> {
  return serialized(async () => {
    if (!validIntent(intent) || !freshIntent(intent)) throw new Error("Pending submission recovery data is invalid or expired; no submission was sent.");
    const current = await readStore();
    const existing = current.intents.find(x => x.id.toLowerCase() === intent.id.toLowerCase());
    if (existing) {
      if (existing.owner.toLocaleLowerCase("en-US") !== intent.owner.toLocaleLowerCase("en-US")) {
        throw new Error("Pending submission ID is already owned by another account.");
      }
      if (existing.contestKey !== intent.contestKey || existing.problemCode !== intent.problemCode || existing.languageKey !== intent.languageKey || existing.participationId !== intent.participationId || existing.source !== intent.source) {
        throw new Error("Pending submission ID already has a different retry payload.");
      }
      return; // Re-saving the same intent preserves its original recovery bytes.
    }
    const intents = current.intents;
    if (intents.length >= MAX_INTENTS) throw new Error("There are too many unresolved submissions. Resolve one before submitting again.");
    await persist({ version: 1, intents: [...intents, { ...intent }] });
  });
}

export function acknowledgePendingSubmissionIntent(id: string, owner: string): Promise<void> {
  return serialized(async () => {
    const current = await readStore();
    const wanted = owner.trim().toLocaleLowerCase("en-US");
    const match = current.intents.find(x => x.id.toLowerCase() === id.toLowerCase() && x.owner.toLocaleLowerCase("en-US") === wanted);
    if (!match) return;
    await persist({ version: 1, intents: current.intents.filter(x => x !== match) });
  });
}

export function resetPendingSubmissionIntentCacheForTests(): void {
  cache = null; secureMode = null; readChain = null; chain = Promise.resolve();
}
