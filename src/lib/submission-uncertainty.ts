// Public/homework have no receipt lookup. Keep only an attempt marker, never a
// replay payload: a remount/restart cannot turn a lost reply into a safe retry.
import { shellInvoke } from "./transport";

export interface UnreceiptedSubmissionScope { owner: string; scope: string; problemCode: string }
export interface UnreceiptedSubmission extends UnreceiptedSubmissionScope { id: string; createdAt: number }
export interface UnreceiptedSubmissionState { attempt: UnreceiptedSubmission | null; inFlight: boolean }
export type UnreceiptedSubmissionOutcome = "accepted" | "rejected" | "not-sent" | "uncertain";
interface Store { version: 1; attempts: UnreceiptedSubmission[] }
const LOCAL_KEY = "delcc-submission-uncertainty-v1";
const MAX_ATTEMPTS = 32;
const MAX_STORE_BYTES = 64 * 1024;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const active = new Map<string, string>();
const listeners = new Map<string, Set<() => void>>();
let chain: Promise<void> = Promise.resolve();
let secureMode: boolean | null = null;
async function storeInvoke(): Promise<Awaited<ReturnType<typeof shellInvoke>>> {
  const invoke = await shellInvoke();
  if (secureMode === null) secureMode = invoke !== null || (typeof window !== "undefined" && ("__TAURI__" in window || (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ != null));
  if (secureMode && !invoke) throw new Error("Secure submission warning storage is unavailable; no new submission can be sent.");
  return secureMode ? invoke : null;
}

function normalized(value: UnreceiptedSubmissionScope): UnreceiptedSubmissionScope {
  if (!value || typeof value.owner !== "string" || !value.owner.trim() || value.owner.length > 200
    || typeof value.scope !== "string" || value.scope.length > 220 || !(value.scope === "public" || /^homework:.+$/u.test(value.scope))
    || typeof value.problemCode !== "string" || !value.problemCode || value.problemCode.length > 200
    || [value.owner, value.scope, value.problemCode].some(x => /[\u0000-\u001f\u007f]/u.test(x))) {
    throw new Error("Submission warning scope is invalid; no submission was sent.");
  }
  const owner = value.owner.trim().toLocaleLowerCase("en-US");
  if (owner.length > 200) throw new Error("Submission warning scope is invalid; no submission was sent.");
  return { owner, scope: value.scope, problemCode: value.problemCode };
}
function scopeKey(value: UnreceiptedSubmissionScope): string { return JSON.stringify([value.owner, value.scope, value.problemCode]); }
function ownerName(owner: string): string { return normalized({ owner, scope: "public", problemCode: "_" }).owner; }
async function nativeStoreName(owner: string): Promise<string> {
  // The native store restricts names to 64 ASCII characters. A domain-separated
  // full SHA-256 digest keeps arbitrary usernames out of paths and partitions
  // account capacity without retaining any replay payload.
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${LOCAL_KEY}:${owner}`)));
  return "submission-warning-" + btoa(String.fromCharCode(...digest)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/u, "");
}
function validAttempt(value: unknown): value is UnreceiptedSubmission {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const x = value as UnreceiptedSubmission;
  try {
    const scope = normalized(x);
    return Object.keys(x).length === 5 && ["id", "owner", "scope", "problemCode", "createdAt"].every(key => Object.prototype.hasOwnProperty.call(x, key))
      && scope.owner === x.owner && typeof x.id === "string" && UUID.test(x.id) && x.id === x.id.toLowerCase()
      && Number.isSafeInteger(x.createdAt) && x.createdAt > 0;
  } catch { return false; }
}
function serialized<T>(work: () => Promise<T>): Promise<T> {
  const result = chain.then(work);
  chain = result.then(() => {}, () => {});
  return result;
}
async function readStore(owner: string): Promise<Store> {
  const invoke = await storeInvoke();
  let raw: unknown;
  if (invoke) raw = await invoke("submission_warning_get", { name: await nativeStoreName(owner) });
  else {
    try { raw = localStorage.getItem(`${LOCAL_KEY}:${encodeURIComponent(owner)}`); }
    catch { throw new Error("Submission warning storage is unavailable; no new submission can be sent."); }
  }
  if (raw === null) return { version: 1, attempts: [] };
  if (typeof raw !== "string" || new TextEncoder().encode(raw).byteLength > MAX_STORE_BYTES) throw new Error("Submission warning data exceeds its safety limit; no record was changed.");
  let parsed: Partial<Store>;
  try { parsed = JSON.parse(raw) as Partial<Store>; }
  catch { throw new Error("Submission warning data is corrupt; no record was changed."); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) || Object.keys(parsed).length !== 2
    || !Object.prototype.hasOwnProperty.call(parsed, "version") || !Object.prototype.hasOwnProperty.call(parsed, "attempts")
    || parsed.version !== 1 || !Array.isArray(parsed.attempts) || parsed.attempts.length > MAX_ATTEMPTS || !parsed.attempts.every(x => validAttempt(x) && x.owner === owner)) {
    throw new Error("Submission warning data is invalid; no record was changed.");
  }
  if (new Set(parsed.attempts.map(scopeKey)).size !== parsed.attempts.length || new Set(parsed.attempts.map(x => x.id)).size !== parsed.attempts.length) {
    throw new Error("Submission warning data contains duplicate attempts; no record was changed.");
  }
  return { version: 1, attempts: parsed.attempts.map(x => ({ ...x })) };
}
async function persist(owner: string, store: Store): Promise<void> {
  const plaintext = JSON.stringify(store);
  if (new TextEncoder().encode(plaintext).byteLength > MAX_STORE_BYTES) throw new Error("Submission warning storage is full; no new submission was sent.");
  const invoke = await storeInvoke();
  if (invoke) await invoke("submission_warning_put", { name: await nativeStoreName(owner), plaintext });
  else {
    try { localStorage.setItem(`${LOCAL_KEY}:${encodeURIComponent(owner)}`, plaintext); }
    catch { throw new Error("Submission warning could not be saved; no new submission was sent."); }
  }
}
function notify(key: string): void {
  for (const listener of listeners.get(key) ?? []) { try { listener(); } catch { /* a detached UI cannot invalidate durable state */ } }
}
export function onUnreceiptedSubmissionChange(value: UnreceiptedSubmissionScope, listener: () => void): () => void {
  const key = scopeKey(normalized(value));
  let group = listeners.get(key);
  if (!group) { group = new Set(); listeners.set(key, group); }
  group.add(listener);
  return () => { group.delete(listener); if (!group.size && listeners.get(key) === group) listeners.delete(key); };
}
export function readUnreceiptedSubmission(value: UnreceiptedSubmissionScope): Promise<UnreceiptedSubmissionState> {
  const scope = normalized(value), key = scopeKey(scope);
  return serialized(async () => {
    const store = await readStore(scope.owner);
    const attempt = store.attempts.find(x => scopeKey(x) === key);
    return { attempt: attempt ? { ...attempt } : null, inFlight: active.has(key) };
  });
}
export function listUnreceiptedSubmissions(owner: string): Promise<UnreceiptedSubmissionState[]> {
  const wanted = ownerName(owner);
  return serialized(async () => (await readStore(wanted)).attempts.map(attempt => ({ attempt: { ...attempt }, inFlight: active.has(scopeKey(attempt)) })));
}
export function beginUnreceiptedSubmission(value: UnreceiptedSubmissionScope, id: string, acknowledgedId?: string): Promise<UnreceiptedSubmission> {
  const scope = normalized(value), key = scopeKey(scope);
  if (!UUID.test(id)) return Promise.reject(new Error("Submission attempt ID is invalid; no submission was sent."));
  const attemptId = id.toLowerCase();
  return serialized(async () => {
    if (active.has(key)) throw new Error("A submission for this problem is still in flight; no new submission was sent.");
    const store = await readStore(scope.owner);
    const previous = store.attempts.find(x => scopeKey(x) === key);
    if (previous && previous.id !== acknowledgedId?.toLowerCase()) throw new Error("Check submission history and acknowledge the previous attempt before sending again.");
    if (store.attempts.some(x => x.id === attemptId)) throw new Error("Submission attempt ID was already used; no new submission was sent.");
    const attempts = store.attempts.filter(x => scopeKey(x) !== key);
    if (attempts.length >= MAX_ATTEMPTS) throw new Error("There are too many unresolved submission warnings. Check history and acknowledge an existing warning before sending a new submission.");
    const attempt = { ...scope, id: attemptId, createdAt: Date.now() };
    await persist(scope.owner, { version: 1, attempts: [...attempts, attempt] });
    active.set(key, attemptId); notify(key);
    return { ...attempt };
  });
}
export function finishUnreceiptedSubmission(value: UnreceiptedSubmissionScope, id: string, outcome: UnreceiptedSubmissionOutcome): Promise<void> {
  const scope = normalized(value), key = scopeKey(scope), attemptId = id.toLowerCase();
  return serialized(async () => {
    try {
      if (outcome !== "uncertain") {
        const store = await readStore(scope.owner);
        const attempts = store.attempts.filter(x => scopeKey(x) !== key || x.id !== attemptId);
        if (attempts.length !== store.attempts.length) await persist(scope.owner, { version: 1, attempts });
      }
    } finally { if (active.get(key) === attemptId) active.delete(key); notify(key); }
  });
}
export function acknowledgeUnreceiptedSubmission(value: UnreceiptedSubmissionScope, id: string): Promise<void> {
  const scope = normalized(value), key = scopeKey(scope), attemptId = id.toLowerCase();
  return serialized(async () => {
    if (active.has(key)) throw new Error("This submission is still in flight; its warning cannot be acknowledged yet.");
    const store = await readStore(scope.owner);
    const current = store.attempts.find(x => scopeKey(x) === key);
    if (!current) return;
    if (current.id !== attemptId) throw new Error("The unresolved submission changed. Check its history before acknowledging it.");
    await persist(scope.owner, { version: 1, attempts: store.attempts.filter(x => x !== current) }); notify(key);
  });
}
