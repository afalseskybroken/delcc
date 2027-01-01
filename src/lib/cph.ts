// delcc-app/src/lib/cph.ts
// CPH state: toolchain cache, per-problem test cases in localStorage (never sent
// anywhere — there's no server endpoint to source real judge data from). The actual
// compile/run call lives in lib/transport.ts (cph_detect/cph_run invoke wrappers);
// this is the bit main.ts drives the panel with.
import { cphDetect, cphSetOverride, cphRun, cphCompile, cphStop, debugStart as transportDebugStart, type CphToolchain, type CphCase, type CphFileIo, type CphCaseResult, type CphRunResponse, type CphCompileResponse, type DebugSnapshot, type DebugLocal } from "./transport";
import { monacoLang } from "./langmap";
import { logInfo } from "./applog";

export type { CphToolchain, CphCase, CphFileIo, CphCaseResult, CphRunResponse, CphCompileResponse };
export { monacoLang as cphLangKey };

// java/rust/go/pascal/python/javascript/cpp have a real runner in src-tauri/src/cph.rs.
// kotlin/csharp/plaintext fall through here on purpose — half a runner is worse than none.
const SUPPORTED = new Set(["cpp", "python", "java", "rust", "go", "pascal", "javascript"]);
export const cphSupported = (langKey: string) => SUPPORTED.has(langKey);

// manual toolchain overrides (audit: multiple GCC installs, or picking g++ over
// gcc) — key delcc-toolchain-override:<lang>; blank/absent = auto-detected binary.
// The override alone enables a language: the runner executes the path as-is.
const OVERRIDE_KEY = (langKey: string) => `delcc-toolchain-override:${langKey}`;
export const toolchainOverride = (langKey: string): string => {
  try { return localStorage.getItem(OVERRIDE_KEY(langKey)) ?? ""; } catch { return ""; }
};
export const setToolchainOverride = (langKey: string, binary: string): void => {
  try {
    const v = binary.trim();
    if (v) localStorage.setItem(OVERRIDE_KEY(langKey), v);
    else localStorage.removeItem(OVERRIDE_KEY(langKey));
  } catch { /* private mode */ }
};
export const CPH_LANGS: { key: string; label: string }[] = [
  { key: "cpp", label: "C++" }, { key: "python", label: "Python" }, { key: "java", label: "Java" },
  { key: "rust", label: "Rust" }, { key: "go", label: "Go" }, { key: "pascal", label: "Pascal" },
  { key: "javascript", label: "JavaScript" },
];

let toolchains: CphToolchain[] | null = null;
let detectInFlight: { force: boolean; result: Promise<CphToolchain[]> } | null = null;
// shared post-detection bookkeeping: log the answered binaries + mirror overrides
const absorb = async (tcs: CphToolchain[]): Promise<CphToolchain[]> => {
  toolchains = tcs;
  // QoL (pass #52): auto-detection prints the exact binary each language will run —
  // surfaces in Settings → Diagnostics, so "why is Run disabled" is answerable
  // without pressing Detect tools manually.
  for (const tc of tcs) logInfo(`toolchain ${tc.lang_key}: ${tc.binary} (${tc.version})`);
  if (!tcs.length) logInfo("toolchain detect: none found");
  // pass #78: mirror pre-existing Settings overrides into the shell's execution
  // allowlist (migration for overrides saved before the registry existed). A path
  // that no longer exists is surfaced by the awaited mirror in runAll/compileOnly.
  await Promise.allSettled(CPH_LANGS.map(l => {
    const o = toolchainOverride(l.key);
    return o ? cphSetOverride(l.key, o) : null;
  }));
  return tcs;
};
// Join concurrent readers, including those arriving during a Settings rescan.
// Queue one explicit rescan behind an initial probe so the old result can never
// overwrite it. A rejected scan releases its slot and leaves the last good list.
function detect(force: boolean): Promise<CphToolchain[]> {
  const previous = detectInFlight;
  if (previous && (!force || previous.force)) return previous.result;
  if (!force && toolchains) return Promise.resolve(toolchains);
  const result = (async () => {
    if (previous) await previous.result.catch(() => {});
    return absorb(await cphDetect(force));
  })().finally(() => {
    if (detectInFlight?.result === result) detectInFlight = null;
  });
  detectInFlight = { force, result };
  return result;
}
export function detectOnce(): Promise<CphToolchain[]> { return detect(false); }
export function forceRedetect(): Promise<CphToolchain[]> { return detect(true); }
export const toolchainFor = (langKey: string): CphToolchain | undefined => {
  const override = toolchainOverride(langKey);
  if (override) {
    const detected = toolchains?.find((t) => t.lang_key === langKey);
    return { lang_key: langKey, label: `${detected?.label ?? langKey} (manual)`, binary: override, version: detected?.version ?? "manual path" };
  }
  return toolchains?.find((t) => t.lang_key === langKey);
};

const tcKey = (problemCode: string) => `cph-tc:${problemCode}`;
// A single schema serves the editor, export and import; loading never rewrites a
// corrupt store, so the original remains recoverable until an explicit save.
let caseSequence = 0;
const freshCaseId = () => `tc-${Math.random().toString(36).slice(2, 10)}-${++caseSequence}`;
export function sanitizeCases(value: unknown): CphCase[] {
  if (!Array.isArray(value)) return [];
  const out: CphCase[] = [], ids = new Set<string>();
  for (const item of value) {
    if (out.length >= MAX_CASES) break;
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    if (typeof r.input !== "string" || r.input.length > MAX_FIELD_LEN) continue;
    if (r.expected != null && (typeof r.expected !== "string" || r.expected.length > MAX_FIELD_LEN)) continue;
    let id = typeof r.id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(r.id) ? r.id : freshCaseId();
    while (ids.has(id)) id = freshCaseId();
    ids.add(id);
    const c: CphCase = { id, input: r.input, expected: r.expected == null ? null : r.expected as string };
    if (typeof r.enabled === "boolean") c.enabled = r.enabled;
    if (typeof r.timeLimitMs === "number" && Number.isFinite(r.timeLimitMs)) c.timeLimitMs = Math.floor(Math.max(100, Math.min(10_000, r.timeLimitMs)));
    if (typeof r.memoryLimitMb === "number" && Number.isFinite(r.memoryLimitMb)) c.memoryLimitMb = Math.floor(Math.max(16, Math.min(4096, r.memoryLimitMb)));
    out.push(c);
  }
  return out;
}
function readCases(problemCode: string, forImport = false): CphCase[] {
  try {
    const raw = localStorage.getItem(tcKey(problemCode));
    if (raw === null) return [];
    if (raw.length > 50_000_000) throw new Error();
    const stored: unknown = JSON.parse(raw);
    const cases = sanitizeCases(stored);
    // Import appends to the existing pool. A partial recovery is safe for
    // display, but writing it back would discard the unrecovered rows.
    if (forImport && (!Array.isArray(stored) || cases.length !== stored.length)) throw new Error();
    return cases;
  } catch {
    if (forImport) throw new Error("existing case pool could not be read in full; previous data was preserved");
    return [];
  }
}
export function loadCases(problemCode: string): CphCase[] {
  return readCases(problemCode);
}
export function saveCases(problemCode: string, cases: CphCase[]): boolean {
  try { localStorage.setItem(tcKey(problemCode), JSON.stringify(sanitizeCases(cases))); return true; }
  catch { return false; /* leave the previous persisted pool intact */ }
}
export const newCase = (): CphCase => ({ id: freshCaseId(), input: "", expected: null });

// pass #78: the shell refuses to execute any binary it has not detected or that was not
// registered through cph_set_override — so a Settings override is mirrored (awaited, so
// the registration is ordered before the run) right before every compile/run that uses it.
async function mirrorOverride(langKey: string): Promise<void> {
  const override = toolchainOverride(langKey);
  if (!override) return;
  try {
    await cphSetOverride(langKey, override);
  } catch (e) {
    throw new Error(`toolchain override rejected by the shell: ${e instanceof Error ? e.message : String(e)}`);
  }
}

export async function runAll(
  langKey: string, source: string, cases: CphCase[], timeLimitMs: number, memoryLimitMb?: number, std?: string, fileIo?: CphFileIo,
): Promise<CphRunResponse> {
  const tc = toolchainFor(langKey);
  if (!tc) throw new Error(`no ${langKey} toolchain detected`);
  await mirrorOverride(langKey);
  // enabled (mock-submit inclusion) is decided by the caller; Rust gets exactly what it's given.
  // memoryLimitMb is plumbing for lane 1 — no UI control yet (opt-in Rust feature, unverified).
  // std (pass #52): the selected judge language's C++ standard — c++03..c++20; absent =
  // compiler default (the old forced -std=c++17 restricted every compile).
  return cphRun(langKey, tc.binary, source, cases, timeLimitMs, memoryLimitMb, std, fileIo);
}
// ---------- lane 2 (pass #10): case-pool import/export ----------
// Append-only: every export above this line keeps its exact signature and behavior —
// tmath's solve view imports this file live. No UI wiring here; the merge pass decides
// where the buttons go for each persona.
const CASE_POOL_FORMAT = "delcc-cases";
const CASE_POOL_VERSION = 1;
const MAX_CASES = 40; // mirrors main.ts's MOCK_CAP — project-wide doctrine, not CPH-only
const MAX_FIELD_LEN = 100_000; // chars, same threshold main.ts's harvester already uses per field

export function exportCasePool(code: string): string {
  const cases = loadCases(code);
  return JSON.stringify({
    format: CASE_POOL_FORMAT,
    version: CASE_POOL_VERSION,
    source: code,
    exportedAt: new Date().toISOString(),
    // ids, enabled, per-case time/memory overrides are local UI state, not portable data —
    // only input/expected round-trip.
    cases: cases.map((c) => ({ input: c.input, expected: c.expected ?? null })),
  });
}

export function importCasePool(code: string, json: string): { added: number; skipped: number } {
  let parsed: unknown;
  if (json.length > 50_000_000) throw new Error("case pool exceeds the import size limit");
  try { parsed = JSON.parse(json); } catch { throw new Error("not valid JSON"); }
  const p = parsed as { format?: unknown; version?: unknown; cases?: unknown };
  if (!p || p.format !== CASE_POOL_FORMAT) throw new Error(`not a ${CASE_POOL_FORMAT} export`);
  if (p.version !== CASE_POOL_VERSION) throw new Error(`unsupported version ${String(p.version)} (expected ${CASE_POOL_VERSION})`);
  if (!Array.isArray(p.cases)) throw new Error("missing cases array");

  const existing = readCases(code, true);
  const dedupeKey = (input: string, expected: string | null) => JSON.stringify([input, expected]);
  const seen = new Set(existing.map((c) => dedupeKey(c.input, c.expected ?? null)));
  let added = 0, skipped = 0;
  for (const raw of p.cases as unknown[]) {
    const r = raw as { input?: unknown; expected?: unknown };
    if (existing.length >= MAX_CASES) { skipped++; continue; }
    if (typeof r?.input !== "string" || r.input.length > MAX_FIELD_LEN) { skipped++; continue; }
    let expected: string | null = null;
    if (r?.expected != null) {
      if (typeof r.expected !== "string" || r.expected.length > MAX_FIELD_LEN) { skipped++; continue; }
      expected = r.expected;
    }
    const key = dedupeKey(r.input, expected);
    if (seen.has(key)) { skipped++; continue; }
    seen.add(key);
    // imported ids are untrusted (could collide, could be absent, could be anything) — same
    // rule the paint path applies to any locally-loaded data: never trust a stored id, mint fresh.
    existing.push({ id: newCase().id, input: r.input, expected });
    added++;
  }
  if (added && !saveCases(code, existing)) throw new Error("case pool could not be saved; previous data was preserved");
  return { added, skipped };
}

// ---------- pass #11: compile-only + stop ----------
// Append-only, same contract as above. compileOnly builds (or, for python/node, syntax-checks) the
// current source and caches the build in Rust, so a following runAll on unchanged source skips
// the compiler. stopRun cancels whatever local job is running (compile or run).
export async function compileOnly(langKey: string, source: string, std?: string): Promise<CphCompileResponse> {
  const tc = toolchainFor(langKey);
  if (!tc) throw new Error(`no ${langKey} toolchain detected`);
  await mirrorOverride(langKey);
  return cphCompile(langKey, tc.binary, source, std);
}
export const stopRun = (): Promise<boolean> => cphStop();

// ---------- pass #106: step-by-step (Shift+Run, C/C++ via gdb) ----------
// Same contract: toolchain resolution + the #78 override mirror happen HERE, so callers
// pass only the judge-facing pieces. debugStep/debugStop need no toolchain.
export type { DebugSnapshot, DebugLocal };
export async function debugStart(langKey: string, source: string, stdinText: string, std?: string, requestId?: string): Promise<DebugSnapshot> {
  const tc = toolchainFor(langKey);
  if (!tc) throw new Error(`no ${langKey} toolchain detected`);
  await mirrorOverride(langKey);
  return transportDebugStart(langKey, tc.binary, source, stdinText, std, requestId);
}
export { debugStep, debugStop } from "./transport";
