import { api, ApiError, newSubmissionIntentKey, SubmissionOutcomeUncertainError, type ProblemDetail, type ContestProblemDetail, type SubmitResponse } from "../lib/api";
import * as auth from "../lib/auth";
import * as cph from "../lib/cph";
import { LANG_DISPLAY } from "../lib/langmap";
import DOMPurify from "dompurify";
import { t } from "../i18n";
import type { Preferences } from "./preferences";
import { read, write } from "./preferences";
import { esc, text, button, loading, errorBox, copyText } from "./ui";
import { renderStatement, type StatementResult } from "./statement";
import { openToolsPanel } from "./tools";
import type { createEditor } from "./editor";
import "./solve.css";
import { logError } from "../lib/applog";
import { acknowledgePendingSubmissionIntent, listPendingSubmissionIntents, savePendingSubmissionIntent, type PendingSubmissionIntent } from "../lib/submission-intents";
import { acknowledgeUnreceiptedSubmission, beginUnreceiptedSubmission, finishUnreceiptedSubmission, onUnreceiptedSubmissionChange, readUnreceiptedSubmission, type UnreceiptedSubmission, type UnreceiptedSubmissionOutcome, type UnreceiptedSubmissionScope } from "../lib/submission-uncertainty";

export interface SolveArgs {
  code: string;
  contestKey: string | null;
  participationId: number | null;
  beforeDeadline?: () => boolean;
  username: string;
  preferences: Preferences;
  onSubmissions: () => void;
  // pass #181: the homework lane rides the same solve view with a different data
  // provider. No default = the contest/public behavior verbatim.
  loadDetail?: () => Promise<ProblemDetail | ContestProblemDetail>;
  submit?: (language: string, source: string) => Promise<SubmitResponse>;
  // isolate drafts between a contest problem and a homework problem with the same code.
  draftScope?: string;
}

const MAX_CASES = 40;
const MAX_CASE_TEXT = 100_000;
type Editor = ReturnType<typeof createEditor>;

// pass #52: the local compile follows the SELECTED judge language's C++ standard instead
// of a forced -std=c++17 (He's audit) — CPP20 sources finally compile as C++20. Anything
// outside this map (C, C11, Python, …) compiles with the toolchain's own default.
const CPP_STD: Record<string, string> = { CPP03: "c++03", CPP11: "c++11", CPP14: "c++14", CPP17: "c++17", CPP20: "c++20" };
const stdFor = (language: string): string => CPP_STD[String(language ?? "").toUpperCase()] ?? "";

// Preserve unsaved work across navigation. The recovery keys follow each store:
// drafts use account/scope/problem, and shared local cases use the problem code.
const unsavedDrafts = new Map<string, string>();
const draftVersions = new Map<string, number>();
const MAX_DRAFT_SOURCE = 262_144;
const MAX_DRAFT_STORE = 16 * 1024 * 1024;
const warnUnsaved = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
function keepUnsaved(key: string, value: string | null): void {
  if (value === null) unsavedDrafts.delete(key); else unsavedDrafts.set(key,value);
  window.removeEventListener("beforeunload",warnUnsaved);
  if (unsavedDrafts.size) window.addEventListener("beforeunload",warnUnsaved);
}

export function mountSolve(host: HTMLElement, args: SolveArgs): () => void {
  let disposed = false, language = "", statement: StatementResult | null = null;
  const solveSession = auth.sessionVersion();
  const ownsSession = () => solveSession === auth.sessionVersion();
  let editor: Editor | null = null, fallback: HTMLTextAreaElement | null = null;
  let submitting = false, running = false;
  let uncertainWithoutReceipt = false;
  // pass #106: the step-by-step session (Shift+Run). debugging = a gdb session is live;
  // debugBusy = a start/step call is in flight. Both block runs and submits — the Job
  // slot is held Rust-side too, so the two layers agree.
  let debugging = false, debugBusy = false, debugExited = false;
  let debugRequestId: string | null = null;
  let editorLoading = false, switchingLanguage = false, dirty = false, revision = 0;
  let switchingSource: string | null = null;
  let stopping: Promise<boolean> | null = null, submittedHere = 0;
  let detectDone = false, draftTimer: ReturnType<typeof setTimeout> | null = null;
  let problem: ProblemDetail | ContestProblemDetail;
  // limit seeds from the problem payload itself: TL seconds -> ms, ML KB -> MB
  // (ContestProblemDetail carries both as required fields; public detail too)
  const problemTlMs = (): number => Math.max(100, Math.min(10000, Math.round(Number((problem as {time_limit?: unknown})?.time_limit) * 1000) || 2000));
  // pass #181: the homework detail carries `can_run`; the judge's gate is authoritative
  // (a closed homework window can submit-block and run-block independently).
  const canRunHere = (): boolean => (problem as { can_run?: unknown })?.can_run !== false;
  const problemMemMb = (): number => {
    const kb = Number((problem as {memory_limit?: unknown})?.memory_limit);
    return Number.isFinite(kb) && kb > 0 ? Math.max(16, Math.min(4096, Math.round(kb / 1024))) : 256;
  };
  // The judge names the files; only the case text supplies their data. Keep
  // this off the saved/imported case pool and out of the submission payload.
  let fileIo: cph.CphFileIo | undefined;
  const caseStorageKey = `cph-tc:${args.code}`;
  let cases: cph.CphCase[] = [];
  let activeCaseId = "";
  let caseTab: "input" | "output" | "options" = "input";
  // per-TC tab memory (audit #32): jumping to a case reopens its last tab, Input first
  const caseTabMemory = new Map<string, "input" | "output" | "options">();
  // visit order (audit #33): removing a TC lands on the most recently visited survivor
  const caseHistory: string[] = [];
  const runMarks = new Map<string, string>();
  // audit #36: per-case actuals live in each case's Output tab, not the console;
  // lastScore feeds the Test-case count pill ("2/3 · 4/40")
  const lastResults = new Map<string, { stdout: string; stderr: string; time_ms: number; exit_code?: number | null }>();
  let lastScore: { passed: number; total: number } | null = null;
  let rawMath = read("delcc-math-mode") === "raw";
  const listeners = new AbortController();
  const storagePrefix = `delcc-tmath-draft:${encodeURIComponent(args.username)}:${encodeURIComponent(args.draftScope ?? args.contestKey ?? "public")}:${encodeURIComponent(args.code)}:`;
  const langKey = `${storagePrefix}language`;
  const $ = <T extends HTMLElement = HTMLElement>(selector: string) => host.querySelector<T>(selector)!;
  // pass #58: the ONE inline status line (He: the old verdict/status box is not in
  // Official — on submit Official jumps to the Submissions tab instead). Hidden when
  // empty; an all-clear run/compile leaves nothing here, errors carry the .tm-error tone.
  const note = (msg: string, tone: "muted" | "error" = "muted"): void => {
    const el = $("[data-solve-status]"); if (!el || disposed || !ownsSession()) return;
    el.hidden = !msg; el.textContent = msg; el.classList.toggle("tm-error", tone === "error");
  };
  let pendingBusy = false;
  const contestMode = !!args.contestKey && !args.submit;
  const contestEligible = () => !contestMode || ((args.participationId ?? 0) > 0
    && Number.isSafeInteger(args.participationId) && args.beforeDeadline?.() !== false);
  let pendingLoading = !!args.username?.trim();
  let unresolved = false;
  let forbidden: string[] = [];
  let blocked = false;
  const violates = (code: string) => forbidden.some(word => code.includes(word));
  const pendingOwner = String(args.username ?? "").trim();
  const noReceiptScope: UnreceiptedSubmissionScope | null = contestMode ? null : {
    owner: pendingOwner, scope: args.submit ? args.draftScope ?? "" : "public", problemCode: args.code,
  };
  let noReceiptAttempt: UnreceiptedSubmission | null = null;
  let noReceiptInFlight = false, noReceiptBlocked = false, noReceiptPaintVersion = 0;
  const pendingHost = (): HTMLElement | null => host.querySelector<HTMLElement>("[data-pending-intents]");
  const paintNoReceiptPending = async (): Promise<void> => {
    const pane = pendingHost();
    if (!pane || !noReceiptScope || disposed || !ownsSession()) return;
    const generation = ++noReceiptPaintVersion;
    const alive = () => !disposed && ownsSession() && pane.isConnected && generation === noReceiptPaintVersion;
    pendingLoading = true; controls();
    try {
      const state = await readUnreceiptedSubmission(noReceiptScope);
      if (!alive()) return;
      noReceiptAttempt = state.attempt; noReceiptInFlight = state.inFlight; noReceiptBlocked = false;
      uncertainWithoutReceipt = !!state.attempt;
      pane.replaceChildren(); pane.hidden = !state.attempt && !state.inFlight;
      if (state.attempt || state.inFlight) {
        const warning = document.createElement("p"); warning.className = "tm-error"; warning.setAttribute("role", "status");
        warning.textContent = t(state.inFlight ? "problem.submissionInFlight" : "problem.submitUncertainNoReceipt"); pane.append(warning);
        const history = document.createElement("button"); history.type = "button"; history.className = "tm-button"; history.textContent = t("subs.title");
        history.onclick = () => { if (alive()) { saved(); args.onSubmissions(); } }; pane.append(history);
        if (state.attempt) {
          const attemptId = state.attempt.id;
          const acknowledge = document.createElement("button"); acknowledge.type = "button"; acknowledge.className = "tm-button";
          acknowledge.dataset.acknowledgeHistory = ""; acknowledge.textContent = t("problem.acknowledgeHistory"); acknowledge.disabled = state.inFlight || submitting || pendingBusy;
          acknowledge.onclick = () => {
            if (!alive() || noReceiptInFlight || submitting || pendingBusy || !window.confirm(t("problem.acknowledgeHistoryConfirm"))) return;
            pendingBusy = true; acknowledge.disabled = true; controls();
            void acknowledgeUnreceiptedSubmission(noReceiptScope, attemptId).catch(error => { if (alive()) note(error instanceof Error ? error.message : String(error), "error"); }).finally(() => {
              pendingBusy = false; if (!disposed && ownsSession()) { controls(); void paintNoReceiptPending(); }
            });
          };
          pane.append(acknowledge);
        }
      }
    } catch (error) {
      if (!alive()) return;
      noReceiptBlocked = true; pane.replaceChildren(); pane.hidden = false;
      const warning = document.createElement("p"); warning.className = "tm-error"; warning.setAttribute("role", "alert");
      warning.textContent = t("problem.submissionRecoveryUnavailable") + " " + (error instanceof Error ? error.message : String(error)); pane.append(warning);
      const retry = document.createElement("button"); retry.type = "button"; retry.className = "tm-button"; retry.textContent = t("common.retry");
      retry.onclick = () => { if (alive()) void paintNoReceiptPending(); }; pane.append(retry);
    } finally { if (alive()) { pendingLoading = false; controls(); } }
  };
  // Official only enables resend while the same participation is still active and
  // the problem remains submit-eligible. Receipt lookup stays available after the
  // deadline because it is read-only.
  const canRetryPending = (row: PendingSubmissionIntent): boolean => {
    const currentParticipation = args.participationId;
    const canSubmit = !!problem && (!("can_submit" in problem) || problem.can_submit !== false)
      && (!("statement_hidden" in problem) || !problem.statement_hidden);
    return contestEligible() && currentParticipation === row.participationId && canSubmit
      && Array.isArray(problem.allowed_languages) && problem.allowed_languages.includes(row.languageKey)
      && !violates(row.source);
  };
  const paintPending = async (): Promise<void> => {
    if (noReceiptScope) { await paintNoReceiptPending(); return; }
    const pane = pendingHost();
    if (!pane || !pendingOwner || !args.contestKey || !contestMode) return;
    const alive = () => !disposed && ownsSession() && pane.isConnected;
    if (!alive()) return;
    pendingLoading = true;
    controls();
    let rows: PendingSubmissionIntent[];
    try { rows = (await listPendingSubmissionIntents(pendingOwner)).filter(x => x.contestKey === args.contestKey && x.problemCode === args.code); }
    catch (error) {
      if (!alive()) return;
      unresolved = true; // A failed lookup cannot rule out a duplicate.
      pendingLoading = false;
      controls();
      pane.hidden = false; pane.textContent = t("problem.pendingNotConfirmed") + " " + (error instanceof Error ? error.message : String(error));
      return;
    }
    if (!alive()) return;
    unresolved = rows.length > 0;
    pendingLoading = false;
    controls();
    pane.replaceChildren(); pane.hidden = rows.length === 0;
    if (!rows.length) return;
    const title = document.createElement("strong"); title.textContent = t("problem.pendingTitle"); pane.append(title);
    for (const row of rows) {
      const item = document.createElement("div"); item.className = "tm-pending-intent-row";
      const label = document.createElement("span"); label.textContent = row.languageKey + " · " + new Date(row.createdAt).toLocaleString();
      const lookup = document.createElement("button"); lookup.type = "button"; lookup.className = "tm-button"; lookup.textContent = t("problem.pendingLookup");
      const retry = document.createElement("button"); retry.type = "button"; retry.className = "tm-button"; retry.textContent = t("problem.pendingRetry");
      retry.disabled = !canRetryPending(row);
      const act = async (resend: boolean): Promise<void> => {
        if (pendingBusy || submitting || pendingLoading || (resend && !canRetryPending(row)) || !alive()) return;
        if (resend && !window.confirm(t("problem.pendingRetryConfirm"))) return;
        pendingBusy = true; lookup.disabled = true; retry.disabled = true; controls();
        try {
          const result = resend
            ? await api.retryContestSubmissionIntent(token(), row.contestKey, row.problemCode, row.languageKey, row.source, row.participationId, row.id)
            : await api.contestSubmissionIntent(token(), row.contestKey, row.problemCode, row.participationId, row.id);
          if (!Number.isSafeInteger(result?.submission_id) || result.submission_id <= 0) throw new Error(t("errors.invalid"));
          let removed = true;
          // Complete the captured owner's durable acknowledgement even if this UI expires.
          try { await acknowledgePendingSubmissionIntent(row.id, pendingOwner); } catch { removed = false; }
          if (!alive()) return;
          note(t("problem.pendingConfirmed") + " #" + result.submission_id + (removed ? "" : " " + t("problem.pendingNotRemoved")));
          if (removed) args.onSubmissions(); else await paintPending();
        } catch (error) {
          if (!alive()) return;
          if (error instanceof SubmissionOutcomeUncertainError) note(t("problem.submitUncertain"), "error");
          else note(t("problem.pendingNotConfirmed") + " " + (error instanceof Error ? error.message : String(error)), "error");
        } finally {
          pendingBusy = false;
          if (alive()) { controls(); if (lookup.isConnected) { lookup.disabled = false; retry.disabled = !canRetryPending(row); } }
        }
      };
      lookup.onclick = () => void act(false); retry.onclick = () => void act(true);
      item.append(label, lookup, retry); pane.append(item);
    }
  };
  // Monaco emits synchronous callbacks while replacing source/language. Disposal
  // during those callbacks must save the outgoing draft, never a half-switched model.
  const source = () => switchingSource ?? editor?.getValue() ?? fallback?.value ?? "";
  const draftKey = (key: string) => `${storagePrefix}${encodeURIComponent(key)}`;
  // pass #103 (He's outdo): multi-drafts with NO cap — Official 1.1.0 ships one main
  // plus up to four named extras; delcc does not cap. Draft-centric like Official:
  // each draft holds its own source + language, and the language switch re-keys the
  // OPEN draft (the source is yours). The store is validated on load (untrusted local
  // data); the legacy per-language draft migrates into the main draft once and the
  // old keys keep being mirrored best-effort for downgrade safety.
  type Draft = { id: string; name: string; language: string; source: string };
  const draftsStoreKey = `delcc-tmath-drafts:${encodeURIComponent(args.username)}:${encodeURIComponent(args.draftScope ?? args.contestKey ?? "public")}:${encodeURIComponent(args.code)}`;
  let draftsStore: { active: string; drafts: Draft[] } | null = null;
  let draftVersion = draftVersions.get(draftsStoreKey) ?? 0;
  let blockedDraftStore = false;
  const sanitizeDraft = (d: unknown): Draft | null => {
    if (!d || typeof d !== "object") return null;
    const o = d as Record<string, unknown>;
    if (typeof o.id !== "string" || !o.id || o.id.length > 64) return null;
    if (typeof o.name !== "string" || !o.name.trim() || o.name.length > 60) return null;
    if (typeof o.language !== "string" || o.language.length > 16) return null;
    // Existing oversized drafts remain recoverable/editable; saving enforces the cap.
    if (typeof o.source !== "string") return null;
    return { id: o.id, name: o.name.trim(), language: o.language, source: o.source };
  };
  const loadDraftsStore = (): { existed: boolean } => {
    let raw = "";
    try { raw = unsavedDrafts.get(draftsStoreKey) ?? read(draftsStoreKey, ""); } catch { raw = ""; }
    draftVersion = draftVersions.get(draftsStoreKey) ?? 0;
    blockedDraftStore = !unsavedDrafts.has(draftsStoreKey) && raw.length > MAX_DRAFT_STORE;
    let parsed: { active?: unknown; drafts?: unknown } | null = null;
    try { const v: unknown = blockedDraftStore ? null : JSON.parse(raw); if (v && typeof v === "object") parsed = v as { active?: unknown; drafts?: unknown }; } catch { parsed = null; }
    const seen = new Set<string>();
    const list = (Array.isArray(parsed?.drafts) ? parsed!.drafts : []).map(sanitizeDraft).filter((d): d is Draft => { if (!d || seen.has(d.id)) return false; seen.add(d.id); return true; });
    if (list.length) {
      const active = typeof parsed?.active === "string" && seen.has(parsed.active) ? parsed.active : list[0]!.id;
      draftsStore = { active, drafts: list };
      if (unsavedDrafts.has(draftsStoreKey) || list.some(d => d.source.length > MAX_DRAFT_SOURCE)) {
        dirty = true;
        keepUnsaved(draftsStoreKey, raw);
      }
      return { existed: true };
    }
    // migration: the legacy per-language draft becomes the main draft; old keys stay
    const legacyLang = read(langKey) || "CPP20";
    const legacy = read(draftKey(legacyLang));
    draftsStore = { active: "main", drafts: [{ id: "main", name: t("drafts.main"), language: legacyLang, source: typeof legacy === "string" && legacy.length <= MAX_DRAFT_STORE ? legacy : "" }] };
    if (blockedDraftStore || (typeof legacy === "string" && legacy.length > MAX_DRAFT_SOURCE)) dirty = true;
    return { existed: false };
  };
  const activeDraft = (): Draft => draftsStore!.drafts.find(d => d.id === draftsStore!.active) ?? draftsStore!.drafts[0]!;
  const paintDrafts = (): void => {
    const sel = $<HTMLSelectElement>("[data-drafts-select]");
    if (!sel || !draftsStore) return;
    sel.innerHTML = draftsStore.drafts.map(d => `<option value="${esc(d.id)}"${d.id === draftsStore!.active ? " selected" : ""}>${esc(d.name)}</option>`).join("");
    const count = $("[data-drafts-count]"); if (count) count.textContent = t("drafts.count", { n: String(draftsStore.drafts.length) });
    const busy = submitting || running || debugging || debugBusy;
    sel.disabled = busy;
    const sa = $<HTMLButtonElement>('[data-action="draft-save-as"]'); if (sa) sa.disabled = busy;
    const rn = $<HTMLButtonElement>('[data-action="draft-rename"]'); if (rn) rn.disabled = busy;
    const del = $<HTMLButtonElement>('[data-action="draft-delete"]'); if (del) del.disabled = busy || draftsStore.drafts.length < 2;
  };
  const persistDraftsStore = (): boolean => {
    if (!draftsStore) return false;
    // An older pane cannot overwrite a recovery snapshot published by a newer pane.
    if (draftVersion < (draftVersions.get(draftsStoreKey) ?? 0) || blockedDraftStore) return false;
    // pass #141 (wave-8 W8-02): write() reports honestly now. The old shape —
    // `try { write(...); ok = true; } catch { ok = false; }` — was DEAD code: write()
    // never threw, so ok was always true, the in-memory recovery copy was discarded on
    // every path, and the status line painted "saved" over a storage failure. A failed
    // persist now retains the recovery copy (the unsavedDrafts map + the beforeunload
    // warning) and reports the retry state.
    const raw = JSON.stringify(draftsStore);
    draftVersion++;
    draftVersions.set(draftsStoreKey, draftVersion);
    const withinLimits = raw.length <= MAX_DRAFT_STORE && draftsStore.drafts.every(d => d.source.length <= MAX_DRAFT_SOURCE);
    const ok = withinLimits && write(draftsStoreKey, raw);
    if (draftVersion === draftVersions.get(draftsStoreKey)) keepUnsaved(draftsStoreKey, ok ? null : raw);
    // Named-draft create/rename/delete also call this directly, after an outgoing
    // saved() may already have painted success. Every failed replacement is unsaved.
    if (!ok) {
      dirty = true;
      if (!disposed) {
        const status = $("[data-draft]");
        if (status) { status.textContent = t("problem.unsaved"); status.className = "tm-error"; }
        const retry = $('[data-action="save-now"]');
        if (retry) retry.textContent = t("problem.retrySave");
      }
    }
    return ok;
  };
  const saved = () => {
    if (draftTimer) { clearTimeout(draftTimer); draftTimer = null; }
    if (!fallback || !draftsStore) return;
    // A problem with no allowed languages can still have an editable draft.
    // Preserve its last language until the user can select a replacement.
    const value = source();
    const d = activeDraft(); d.source = value;
    if (language) d.language = language;
    const ok = persistDraftsStore();
    try { if (ok && language) { localStorage.setItem(draftKey(language),value); localStorage.setItem(langKey,language); } } catch { /* the legacy mirror is best-effort */ }
    // pass #141 (W8-02): dirty clears only on a CONFIRMED persist — after a failed
    // save the beforeunload path (line ~1012) still re-saves, still sees dirty, and
    // still warns instead of waving the source out of the window.
    if (ok) dirty = false;
    if (!disposed) { const status = $("[data-draft]"); if (status) { status.textContent = ok ? t("problem.draftSaved") : t("problem.unsaved"); status.className = ok ? "tm-muted" : "tm-error"; } const sb = $('[data-action="save-now"]'); if (sb) sb.textContent = ok ? t("problem.saveNow") : t("problem.retrySave"); }
  };
  function validateWords(): void {
    if (!forbidden.length) return;
    const next = violates(source());
    editor?.markForbidden(forbidden, t("problem.forbidden"));
    $("[data-forbidden-error]").hidden = !next;
    if (blocked !== next) { blocked = next; controls(); }
  }
  const changed = () => {
    if (disposed || switchingLanguage) return;
    dirty = true; revision++;
    validateWords();
    const status = $("[data-draft]"); if (status) status.textContent = "";
    if (draftTimer) clearTimeout(draftTimer);
    draftTimer = setTimeout(saved,200);
    note(t("cph.stale"));
  };
  const token = () => { const value = auth.accessToken(); if (!value) throw new Error(t("errors.unauthorized")); return value; };

  function controls(): void {
    if (disposed || !ownsSession() || !fallback) return;
    const canSubmit = !("can_submit" in problem) || problem.can_submit !== false;
    $("[data-submit]").toggleAttribute("disabled", submitting || pendingLoading || pendingBusy || noReceiptInFlight || noReceiptBlocked || blocked || debugging || debugBusy || !language || !canSubmit || !contestEligible() || ("statement_hidden" in problem && !!problem.statement_hidden));
    $("[data-submit]").textContent = t(submitting ? "problem.submitting" : unresolved || uncertainWithoutReceipt ? "problem.newSubmit" : "problem.submit");
    paintDrafts(); // pass #103: the drafts bar follows the busy states
    // pass #58: the language pill can't take the disabled attribute — a lock class drives
    // the styling and switchLanguage() re-checks the same conditions
    const langMenu = $("[data-language-menu]");
    if (langMenu) langMenu.classList.toggle("tm-locked", submitting || running || debugging || debugBusy || !language);
    const available = !!language && cph.cphSupported(cph.cphLangKey(language)) && !!cph.toolchainFor(cph.cphLangKey(language));
    host.querySelectorAll<HTMLButtonElement>("[data-run], .tm-sample-run").forEach(b => b.disabled = running || debugging || debugBusy || !available || !canRunHere());
    const compileBtn = host.querySelector<HTMLButtonElement>('[data-action="compile"]');
    if (compileBtn) compileBtn.disabled = running || debugging || debugBusy || !available;
    const compileLabel = host.querySelector<HTMLElement>("[data-compile-label]");
    if (compileLabel) compileLabel.textContent = t(language === "PY3" ? "cph.syntaxCheck" : "cph.compile"); // official: PY3 has no compile step
    const stopBtn = host.querySelector<HTMLButtonElement>('[data-action="stop"]');
    // pass #144 (wave-8 W8-L16): Stop stays LIVE while a debug step is in flight —
    // debugBusy used to disable it, so an infinite Continue could not be interrupted
    // until the 30 s engine timeout expired. The Rust side unwinds the wait on the
    // Stop interrupt (#144's INTERRUPT flag) and the step errors honestly.
    if (stopBtn) stopBtn.disabled = debugRequestId ? stopInFlight : (!running || !!stopping);
    host.dataset.debugShortcuts = debugRequestId && !debugExited ? "true" : "false";
    // pass #106: the debug panel's own buttons follow the session state
    host.querySelectorAll<HTMLButtonElement>("[data-debug-step]").forEach(b => b.disabled = !debugging || debugBusy || debugExited);
    const debugStopBtn = host.querySelector<HTMLButtonElement>('[data-action="debug-stop"]');
    // pass #156: the panel Stop follows the main button — live during a busy step
    if (debugStopBtn) debugStopBtn.disabled = !debugRequestId || stopInFlight;
    paintSubmissionsLeft();
    const editorPresent = !!editor && !$("[data-monaco]").hidden;
    (["editor-undo","editor-redo","editor-find"] as const).forEach(a => { const b = host.querySelector<HTMLButtonElement>(`[data-action="${a}"]`); if (b) b.disabled = !editorPresent; });
    host.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLTextAreaElement>("[data-cases] input,[data-cases] textarea,[data-cases] button,[data-add-case],[data-remove-case],[data-import-samples],[data-action=export-cases],[data-action=import-cases]").forEach(b => b.disabled = running);
    // A general busy-state refresh must not opt an unscored case into scoring.
    const expected = host.querySelector<HTMLTextAreaElement>("[data-expected]");
    if (expected) expected.disabled = running || !host.querySelector<HTMLInputElement>("[data-score]")?.checked;
    $("[data-add-case]").toggleAttribute("disabled", running || cases.length >= MAX_CASES);
    const removeCase = host.querySelector<HTMLButtonElement>("[data-remove-case]");
    if (removeCase) removeCase.toggleAttribute("disabled", running || !cases.length);
    $("[data-import-samples]").toggleAttribute("disabled", running || !statement?.samples.length || cases.length >= MAX_CASES);
    // official barebone surfaces the no-toolchain hint inline under the run strip
    const runHint = host.querySelector<HTMLElement>("[data-run-hint]");
    if (runHint) {
      const langKey = cph.cphLangKey(language);
      const tc = available ? cph.toolchainFor(langKey) : null;
      const major = tc ? Number((tc.version.match(/(\d+)\.\d+/) ?? [])[1] ?? 99) : 99;
      // GCC 8.x MinGW ships a broken <filesystem> — bits/stdc++.h (the CP reflex)
      // cannot compile at all; the judge is unaffected. Tell the runner up front.
      const legacyGcc = detectDone && !!tc && langKey === "cpp" && major <= 8;
      const missing = detectDone && !available;
      runHint.hidden = !(missing || legacyGcc);
      if (missing) runHint.textContent = t("problem.runUnavailable");
      else if (legacyGcc) runHint.textContent = t("problem.legacyGcc", { v: tc!.version });
    }
  }

  function loadCasePool(): cph.CphCase[] {
    const recovery = unsavedDrafts.get(caseStorageKey);
    return recovery === undefined ? cph.loadCases(args.code) : cph.sanitizeCases(JSON.parse(recovery));
  }

  function saveCasePool(): boolean {
    if (disposed || !ownsSession()) return false;
    const ok = cph.saveCases(args.code, cases);
    keepUnsaved(caseStorageKey, ok ? null : JSON.stringify(cases));
    $("[data-case-recovery]").hidden = ok;
    return ok;
  }

  function exportCurrentCases(): string {
    if (!unsavedDrafts.has(caseStorageKey)) return cph.exportCasePool(args.code);
    // The durable pool can be stale or unreadable. Keep the shared v1 envelope
    // and export the same portable fields from the current editor instead.
    const pool = JSON.parse(cph.exportCasePool(args.code));
    pool.cases = cases.map(c => ({input:c.input, expected:c.expected ?? null}));
    return JSON.stringify(pool);
  }

  function persistCases(): void {
    saveCasePool(); revision++;
    const summary = $("[data-solve-status]");
    if (summary && !summary.hidden) note(t("cph.stale"));
  }

  function paintCases(): void {
    if (!cases.some(c => c.id === activeCaseId)) activeCaseId = cases[0]?.id ?? "";
    const hi = caseHistory.indexOf(activeCaseId);
    if (hi >= 0) caseHistory.splice(hi, 1);
    if (activeCaseId) caseHistory.unshift(activeCaseId);
    const mark = (id: string): string => runMarks.has(id) ? ` · ${runMarks.get(id)}` : "";
    // seeds straight from the problem payload (audit #31): TL seconds -> ms, ML KB -> MB;
    // panel and per-case placeholders share them, so limits always mirror the statement
    const defaultTl = problemTlMs(), defaultMl = problemMemMb();
    // verdict + time ride the dropdown option names (audit #32 killed the strip as
    // duplicate) — "Test case 3 · AC · 12 ms" says everything in one place
    $("[data-cases]").innerHTML = `<div class="tm-case-picker"><label class="tm-field"><span class="tm-field-head"><span>${text("cph.casePick")}</span><span class="tm-count-pill" data-case-count title="${text("cph.caseLimit",{n:MAX_CASES})}"></span></span><select data-case-select aria-label="${text("cph.casePick")}">${cases.map((c,i) => `<option value="${esc(c.id)}"${c.id === activeCaseId ? " selected" : ""}>${text("subs.testcase")} ${i+1}${mark(c.id)}</option>`).join("")}</select></label></div>${cases.length ? (() => {
      const c = cases.find(c=>c.id===activeCaseId)!;
      return `<div class="tm-case-tabs" role="tablist"><button type="button" role="tab" aria-selected="${caseTab === "input"}" data-case-tab="input">Input</button><button type="button" role="tab" aria-selected="${caseTab === "output"}" data-case-tab="output">${text("cph.tabOutput")}</button><button type="button" role="tab" aria-selected="${caseTab === "options"}" data-case-tab="options">${text("problem.options")}</button></div><div data-case-pane="input"${caseTab === "input" ? "" : " hidden"}><label class="tm-field">Input<textarea data-input spellcheck="false" maxlength="${MAX_CASE_TEXT}">${esc(c.input)}</textarea></label></div><div data-case-pane="output"${caseTab === "output" ? "" : " hidden"}><label class="tm-field"><span class="tm-field-head"><span>${text("problem.expected")}</span><label class="tm-check"><input type="checkbox" data-score${c.expected != null ? " checked" : ""}>${text("cph.check")}</label></span><textarea data-expected spellcheck="false" maxlength="${MAX_CASE_TEXT}"${c.expected == null ? " disabled" : ""}>${esc(c.expected ?? "")}</textarea></label>${(() => {
        const last = lastResults.get(c.id);
        return last ? `<div class="tm-case-actual"><b>${text("problem.actual")}</b> <span class="tm-muted">${[`${last.time_ms} ms`, exitLine(last.exit_code)].filter(Boolean).join(" · ")}</span><pre class="tm-output-box">${markedOutput(last.stdout, c.expected)}</pre>${last.stderr ? `<pre class="tm-output-box">${esc(last.stderr)}</pre>` : ""}</div>` : "";
      })()}</div><div data-case-pane="options"${caseTab === "options" ? "" : " hidden"}><div class="tm-case-opts"><label class="tm-field">${text("cph.limit")}<input type="number" data-case-tl min="100" max="10000" step="100" value="${c.timeLimitMs ?? ""}" placeholder="${defaultTl}"></label><label class="tm-field">${text("cph.memLimit")}<input type="number" data-case-ml min="16" max="4096" step="16" value="${c.memoryLimitMb ?? ""}" placeholder="${defaultMl}"></label></div></div>`;
    })() : `<p class="tm-muted">${text("cph.noCases")}</p>`}<p class="tm-muted">${text("cph.blankExpected")}</p>`;
    $("[data-case-count]").textContent = `${lastScore ? `${lastScore.passed}/${lastScore.total} · ` : ""}${cases.length} / ${MAX_CASES}`;
    $("[data-case-count]").classList.toggle("accepted", !!lastScore && lastScore.passed === lastScore.total);
    $<HTMLSelectElement>("[data-case-select]").onchange = e => {
      activeCaseId = (e.currentTarget as HTMLSelectElement).value;
      caseTab = caseTabMemory.get(activeCaseId) ?? "input"; // last-visited tab, Input first
      paintCases();
    };
    host.querySelectorAll<HTMLButtonElement>("[data-case-tab]").forEach(b => b.onclick = () => {
      caseTab = b.dataset.caseTab === "options" ? "options" : b.dataset.caseTab === "output" ? "output" : "input";
      caseTabMemory.set(activeCaseId, caseTab);
      host.querySelectorAll<HTMLButtonElement>("[data-case-tab]").forEach(x => x.setAttribute("aria-selected",String(x.dataset.caseTab === caseTab)));
      host.querySelectorAll<HTMLElement>("[data-case-pane]").forEach(p => { p.hidden = p.dataset.casePane !== caseTab; });
    });
    if (!cases.length) { controls(); return; }
    const c = cases.find(c=>c.id===activeCaseId)!;
    $("[data-input]").oninput = e => { c.input = (e.currentTarget as HTMLTextAreaElement).value; persistCases(); };
    $("[data-expected]").oninput = e => { c.expected = (e.currentTarget as HTMLTextAreaElement).value; persistCases(); };
    $("[data-score]").onchange = e => {
      const check = (e.currentTarget as HTMLInputElement).checked;
      const output = $<HTMLTextAreaElement>("[data-expected]")!;
      c.expected = check ? output.value : null; output.disabled = !check; persistCases();
    };
    // per-case overrides (audit #30): blank = inherit the panel limits
    $<HTMLInputElement>("[data-case-tl]").oninput = e => {
      const el = e.currentTarget as HTMLInputElement;
      if (!el.value.trim()) delete c.timeLimitMs;
      else c.timeLimitMs = Math.max(100, Math.min(10000, Number(el.value) || defaultTl));
      persistCases();
    };
    $<HTMLInputElement>("[data-case-ml]").oninput = e => {
      const el = e.currentTarget as HTMLInputElement;
      if (!el.value.trim()) delete c.memoryLimitMb;
      else c.memoryLimitMb = Math.max(16, Math.min(4096, Number(el.value) || defaultMl));
      persistCases();
    };
    controls();
  }

  function addSamples(): void {
    let added = 0;
    for (const s of statement?.samples ?? []) {
      if (cases.length >= MAX_CASES) break;
      if (s.input.length > MAX_CASE_TEXT || s.output.length > MAX_CASE_TEXT) continue;
      if (cases.some(c=>c.input===s.input && c.expected===s.output)) continue;
      cases.push({...cph.newCase(), input:s.input, expected:s.output, enabled:true}); added++;
    }
    persistCases(); paintCases(); note(t("cph.sampleImported",{n:added}));
  }

  // ---- pass #11: Compile / Stop / submit confirm / submissions-left (official oE parity) ----
  // pass #29: run output lives in the first layer's Output tab (official barebone
  // anatomy, carve @q_/Z_: Input tab = stdin, Output tab = the run log pre)
  const setIoTab = (tab: "input" | "output"): void => {
    host.querySelectorAll<HTMLButtonElement>("[data-io-tab]").forEach(b => b.setAttribute("aria-selected", String(b.dataset.ioTab === tab)));
    host.querySelectorAll<HTMLElement>("[data-io-pane]").forEach(p => { p.hidden = p.dataset.ioPane !== tab; });
  };
  const showOutput = () => setIoTab("output");
  const exitLine = (code: number | null | undefined) => code == null ? "" : t("cph.exitCode", { n: code });
  // pass #197 (Official 1.1.2 parity): the first line that differs from the expected
  // output is marked in red. Same judge-style normalization as the native runner
  // (cph.rs normalize: CRLF -> LF, trailing whitespace per line, trailing blank lines),
  // so the mark agrees with the verdict instead of flagging a difference the judge
  // would ignore.
  const normLine = (s: string): string[] => s.replace(/\r\n/g, "\n").split("\n").map(l => l.trimEnd());
  const firstDiffLine = (actual: string, expected: string): number => {
    const a = normLine(actual), e = normLine(expected);
    while (a.length && a[a.length - 1] === "") a.pop();
    while (e.length && e[e.length - 1] === "") e.pop();
    const n = Math.min(a.length, e.length);
    for (let i = 0; i < n; i++) if (a[i] !== e[i]) return i;
    return a.length === e.length ? -1 : n;
  };
  const markedOutput = (stdout: string, expected: string | null | undefined): string => {
    const lines = stdout.split("\n");
    const diff = expected == null ? -1 : firstDiffLine(stdout, expected);
    return lines.map((line, i) => {
      const rendered = i === diff
        ? `<span class="tm-diff-line" role="mark">${esc(line)}</span>`
        : esc(line);
      return rendered + (i < lines.length - 1 ? "\n" : "");
    }).join("");
  };
  // audit #35: the Output tab is the ONE run console — every mode (Compile, Run,
  // Run current/all TCs) writes stdout/stderr + a single "N ms · Exit code: X" tail
  const fmtResult = (r: { verdict: string; stdout: string; stderr: string; time_ms: number; exit_code?: number | null }): string =>
    `${r.stdout}${r.stderr ? `\n\nstderr:\n${r.stderr}` : ""}${r.verdict === "TLE" ? `\n\n${t("cph.stoppedTimeout")}` : ""}${r.verdict === "CANCELLED" ? `\n\n${t("cph.cancelled")}` : ""}\n\n${[`${r.time_ms} ms`, exitLine(r.exit_code)].filter(Boolean).join(" · ")}`;

  function paintSubmissionsLeft(): void {
    const el = host.querySelector<HTMLElement>("[data-submissions-left]"); if (!el) return;
    const p = problem as { remaining_submissions?: unknown; max_submissions?: unknown };
    if (typeof p.remaining_submissions !== "number") { el.hidden = true; return; }
    const left = Math.max(0, p.remaining_submissions - submittedHere);
    el.hidden = false;
    el.textContent = left === 0 ? t("problem.submissionsNone") : t("problem.submissionsLeft", { left, max: typeof p.max_submissions === "number" ? p.max_submissions : "—" });
  }

  async function compileSource(): Promise<void> {
    if (running || debugging || debugBusy || disposed || !ownsSession() || switchingLanguage) return;
    if (!source().trim()) { note(t("problem.emptySource"), "error"); return; }
    const lang = cph.cphLangKey(language);
    if (!cph.cphSupported(lang) || !cph.toolchainFor(lang)) { note(t("problem.runUnavailable"), "error"); return; }
    // pass #55: no busy write here — the Output tab carries the running state (run dot)
    // and a "running locally" box flashing over long jobs is exactly the leftover He flagged
    const startRevision = revision;
    running = true; controls();
    paintSandboxTag();
    showOutput();
    const out = $("[data-manual-stdout]"); out.innerHTML = `<span class="tm-run-dot"></span>${esc(t("cph.busy"))}`;
    try {
      const r = await cph.compileOnly(lang, source(), stdFor(language));
      if (disposed || !ownsSession()) return;
      $("[data-compile]").textContent = r.compile_log;
      out.textContent = [r.compile_log.trim(), r.cancelled ? t("cph.cancelled") : [exitLine(r.exit_code), `${r.time_ms} ms`].filter(Boolean).join(" · ")].filter(Boolean).join("\n\n");
      // pass #58: the Output tab already carries exit/time — the status line stays empty on success
      note(r.cancelled ? t("cph.cancelled") : startRevision !== revision ? t("cph.stale") : "");
    } catch(e) {
      if (!disposed && ownsSession()) { const m = e instanceof Error ? e.message : String(e); logError(`cph compile: ${m}`); note(`${t("cph.failed")} · ${m}`, "error"); out.textContent = m; }
    }
    finally { await finishLocal(); }
  }

  async function stopLocal(): Promise<void> {
    if (!running || stopping || disposed || !ownsSession()) return;
    const request = cph.stopRun().catch(() => false);
    stopping = request; controls();
    // The bridge returns false when a run is still preparing or IPC failed.
    // Keep Stop available for a retry in that case.
    if (!await request && stopping === request) {
      stopping = null;
      controls();
    }
  }

  async function finishLocal(): Promise<void> {
    // Stop is global on the native side. Do not admit another job in this pane
    // while cancellation of the preceding one is still crossing the bridge.
    if (stopping) await stopping;
    running = false; stopping = null;
    controls();
  }

  // ---------- pass #172 (He's call): the sandbox posture telemetry ----------
  // The Run sandbox's honest flag (Rust sets it false when the LOW-integrity launcher
  // could not arm — fail-open, disclosed since #159). One muted line in the IO strip;
  // telemetry, never a gate. The debug lane is ALWAYS unsandboxed (the #166 disclosure)
  // — the debug panel says so once, in the same honest voice.
  function paintSandboxTag(sandboxed?: boolean): void {
    // SW-G1 (the wave-16 adjudication): the completed-run posture owns its OWN
    // element — the old target ([data-run-hint]) is controls()' toolchain
    // warning, and any controls() call hid the sandbox disclosure immediately for
    // modern toolchains. The toolchain warning is untouched; the posture tag lives
    // beside it and survives every controls() pass.
    const tag = $<HTMLParagraphElement>("[data-sandbox-tag]");
    if (!tag) return;
    if (sandboxed === undefined) { tag.hidden = true; return; }
    tag.textContent = sandboxed ? t("cph.sandboxed") : t("cph.unsandboxed");
    tag.hidden = false;
  }

  // ---------- pass #106: step-by-step (Shift+Run) ----------
  // The session debugs the COMPILED COPY of the draft at Shift+Run time; edits apply on
  // the next Shift+Run (the panel says so). Locals come from gdb --all-values with
  // print elements capped Rust-side; output is whatever the program has flushed.
  function paintDebug(snap: cph.DebugSnapshot): void {
    const status = $("[data-debug-status]");
    const locals = $<HTMLPreElement>("[data-debug-locals]");
    const output = $<HTMLPreElement>("[data-debug-output]");
    if (!status || !locals || !output) return;
    if (snap.exited) {
      debugExited = true;
      editor?.debugLine(null);
      // pass #164 (W11-L06): the output watcher killed the tree on the 32 MiB cap —
      // an exit_code of None here used to paint as "code 0" (overflow = success).
      status.textContent = snap.overflow ? t("debug.overflowed") : t("debug.exited", { n: snap.exit_code ?? "—" });
    } else {
      status.textContent = `${t("debug.line", { n: snap.line ?? 0 })}${snap.function ? ` · ${snap.function}` : ""}`;
      editor?.debugLine(snap.line);
    }
    const rows = snap.locals.map(l => `${l.name}: ${l.kind} = ${l.value}`);
    if (snap.locals_truncated) rows.push("…");
    locals.textContent = rows.length ? rows.join("\n") : t("debug.noLocals");
    let out = snap.output;
    if (snap.output_truncated) out += "\n…";
    output.textContent = out.length ? out : t("debug.noOutput");
    controls();
  }

  function cancelStaleDebug(requestId: string): boolean {
    if (ownsSession()) return false;
    if (debugRequestId === requestId) {
      debugRequestId = null;
      debugging = false; debugBusy = false; debugExited = true;
    }
    void cph.debugStop(requestId).catch(() => {});
    return true;
  }

  async function startDebug(): Promise<void> {
    if (running || debugging || debugBusy || submitting || disposed || !ownsSession() || switchingLanguage || !canRunHere()) return;
    const lang = cph.cphLangKey(language);
    // pass #124: the lane list lives Rust-side — cpp/rust/go/pascal (gdb) and python
    // (pdb) run; java/javascript return an honest queued error from the shell, which
    // surfaces right here through the catch below. No duplicated language table here.
    if (!cph.cphSupported(lang) || !cph.toolchainFor(lang)) { note(t("problem.runUnavailable"), "error"); return; }
    const src = source();
    if (!src.trim()) { note(t("problem.emptySource"), "error"); return; }
    const requestId = crypto.randomUUID();
    debugRequestId = requestId;
    debugBusy = true; debugExited = false; controls();
    const panel = host.querySelector<HTMLElement>("[data-debug-panel]");
    if (panel) panel.hidden = false;
    const status = host.querySelector<HTMLElement>("[data-debug-status]");
    if (status) status.textContent = t("common.loading");
    try {
      const snap = await cph.debugStart(lang, src, $<HTMLTextAreaElement>("[data-manual-stdin]")?.value ?? "", stdFor(language), requestId);
      if (cancelStaleDebug(requestId)) return;
      // SW-N2 (the wave-16 adjudication): the session EXISTS the moment the start
      // returns — mark it tracked BEFORE the disposed check, so a disposal during
      // the await stops it instead of leaking the native resources until the shell
      // exits. stopDebug\'s guard no longer refuses a disposed host.
      if (disposed || debugRequestId !== requestId || stopInFlight || debugExited) { void cph.debugStop(requestId).catch(() => {}); return; }
      debugging = true;
      paintDebug(snap);
    } catch (e) {
      if (cancelStaleDebug(requestId)) return;
      if (!disposed && debugRequestId === requestId && !stopInFlight && !debugExited) {
        debugRequestId = null;
        debugging = false;
        const m = e instanceof Error ? e.message : String(e);
        logError(`debug start: ${m}`);
        note(`${t("cph.failed")} · ${m}`, "error");
        $("[data-compile]").textContent = m; // compile failures ride the compile log, like runs
        if (panel) panel.hidden = true;
      }
    } finally {
      if (debugRequestId === requestId || debugRequestId === null) {
        if (!stopInFlight) debugBusy = false;
        if (!disposed && ownsSession()) controls();
      }
    }
  }

  // pass #130 (He: "Slider to choose steps on [Step-by-step]"): how many engine steps
  // one click (or F10/F11/Shift+F11) advances. Feature-local persistence like the plot
  // state (tools.ts PLOT_LS) — tolerant read, default 1 = the exact pre-#130 behavior.
  const DEBUG_STEPS_LS = "delcc-debug-steps";
  const stepCount = (): number => {
    const el = host.querySelector<HTMLInputElement>("[data-debug-steps]");
    const v = el ? parseInt(el.value, 10) : NaN;
    if (Number.isFinite(v)) return Math.max(1, Math.min(20, v));
    try { return Math.max(1, Math.min(20, parseInt(localStorage.getItem(DEBUG_STEPS_LS) || "1", 10) || 1)); } catch { return 1; }
  };

  async function debugStep(kind: "over" | "into" | "out" | "continue"): Promise<void> {
    if (!debugging || debugBusy || disposed) return;
    const requestId = debugRequestId;
    if (!requestId || cancelStaleDebug(requestId)) return;
    debugBusy = true; controls();
    try {
      const snap = await cph.debugStep(kind, stepCount(), requestId);
      if (cancelStaleDebug(requestId)) return;
      // pass #163 (wave-12 W12-23): a Stop may have intervened while this step awaited the
      // engine. Discard the late result — painting it would re-highlight the editor line
      // stopDebug just cleared (the W11-03 comment promised this discard; the guard was
      // missing). An intentional cancel is not a failure, so its error note is dropped too.
      if (disposed || stopInFlight || !debugging || debugExited || debugRequestId !== requestId) return;
      paintDebug(snap);
    } catch (e) {
      if (cancelStaleDebug(requestId)) return;
      if (!disposed && !stopInFlight && debugging && !debugExited && debugRequestId === requestId) note(e instanceof Error ? e.message : String(e), "error");
    } finally {
      // pass #163 (wave-12 W12-23): do NOT clear debugBusy while a stop is in flight —
      // stopDebug owns the flag until it settles (450). Clearing it here re-enabled the
      // Step button mid-stop (controls 198), letting a new step issue against a session
      // being torn down. stopInFlight keeps Step disabled until stopDebug finishes.
      if (debugRequestId === requestId) {
        if (!stopInFlight) debugBusy = false;
        if (!disposed && ownsSession()) controls();
      }
    }
  }

  let stopInFlight = false;
  async function stopDebug(): Promise<void> {
    // pass #156 (wave-11 W11-03): debugBusy no longer blocks Stop — the busy flag is
    // exactly the in-flight-step case #144's backend interrupt exists for (the sliced
    // recv unwinds the wait and the step errors honestly), but stopDebug itself
    // returned early on it, so neither Stop button ever sent the interrupt. A
    // re-entrant click while the stop is in flight is ignored (stopInFlight); the
    // step's late result lands on debugging=false and is discarded.
    // SW-N2: the disposed host still releases the session — the DOM updates are
    // no-ops on a disconnected host, the backend stop is the point.
    if (!debugRequestId || stopInFlight) return;
    const requestId = debugRequestId;
    stopInFlight = true;
    debugBusy = true; controls();
    debugRequestId = null;
    try { await cph.debugStop(requestId); } catch (e) {
      // Failed IPC is not evidence of teardown. Keep this owner stoppable, with
      // steps/runs blocked, until an explicit retry confirms cancellation.
      debugRequestId = requestId; debugging = true; debugExited = true; debugBusy = false;
      stopInFlight = false;
      if (!disposed && ownsSession()) { controls(); note(`${t("cph.failed")} · ${e instanceof Error ? e.message : String(e)}`, "error"); }
      return;
    }
    debugging = false; debugExited = false; debugBusy = false;
    if (!disposed && ownsSession()) {
      editor?.debugLine(null);
      const panel = host.querySelector<HTMLElement>("[data-debug-panel]");
      if (panel) panel.hidden = true;
    }
    stopInFlight = false; if (!disposed && ownsSession()) controls();
  }

  // official iE: submit goes through a confirm dialog (Radix Dialog; Esc / outside click = back)
  function confirmSubmit(): void {
    if (submitting || debugging || debugBusy || disposed || !ownsSession() || switchingLanguage || !language) return;
    if (pendingLoading || pendingBusy || noReceiptInFlight || noReceiptBlocked || violates(source()) || !contestEligible()) return;
    if (host.querySelector("dialog[data-confirm-submit]")) return;
    // pass #99 (1.1.0 parity): file-I/O problems require the source to reference the
    // judge's input/output file names before submit — official blocks the submit; so
    // do we, naming the missing files (case-insensitive contains, like official).
    const ioMeta = problem.io_method as { method?: unknown; input?: unknown; output?: unknown } | null | undefined;
    if (ioMeta?.method === "file") {
      const srcLower = source().toLowerCase();
      const missing = (["input", "output"] as const)
        .map(side => (typeof ioMeta[side] === "string" ? (ioMeta[side] as string).trim() : ""))
        .filter(name => !!name && !srcLower.includes(name.toLowerCase()));
      if (missing.length) { note(t("problem.ioFilesMissing", { names: missing.join(", ") }), "error"); return; }
    }
    const dlg = document.createElement("dialog");
    dlg.className = "tm-confirm"; dlg.setAttribute("data-confirm-submit", ""); dlg.setAttribute("aria-labelledby", "tm-confirm-title");
    dlg.innerHTML = `<h2 id="tm-confirm-title">${text(unresolved ? "problem.newConfirm" : "problem.confirmTitle")}</h2>${unresolved ? `<p class="tm-error">${text("problem.newWarning")}</p>` : ""}${uncertainWithoutReceipt ? `<p class="tm-error">${text("problem.submitUncertainNoReceipt")}</p><label class="tm-check"><input type="checkbox" data-history-checked>${text("problem.checkedHistory")}</label>` : ""}<p>${text("problem.confirmBody", { name: String(problem.name ?? args.code) })}</p><div class="tm-confirm-actions"><button type="button" class="tm-button" data-confirm="back">${text("common.back")}</button><button type="button" class="tm-button primary" data-confirm="yes"${uncertainWithoutReceipt ? " disabled" : ""}>${text(unresolved ? "problem.newSubmit" : "problem.confirmYes")}</button></div>`;
    host.appendChild(dlg);
    dlg.addEventListener("close", () => dlg.remove());
    dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });
    dlg.querySelector<HTMLButtonElement>('[data-confirm="back"]')!.onclick = () => dlg.close();
    const yes = dlg.querySelector<HTMLButtonElement>('[data-confirm="yes"]')!;
    const checkedHistory = dlg.querySelector<HTMLInputElement>("[data-history-checked]");
    const acknowledgedAttemptId = noReceiptAttempt?.id;
    if (checkedHistory) checkedHistory.onchange = () => { yes.disabled = !checkedHistory.checked; };
    yes.onclick = () => { if (checkedHistory && !checkedHistory.checked) return; dlg.close(); void submit(checkedHistory?.checked ? acknowledgedAttemptId : undefined); };
    dlg.showModal();
  }

  async function run(mode: "all" | "case" | "stdin"): Promise<void> {
    if (running || debugging || debugBusy || disposed || !ownsSession() || switchingLanguage || !canRunHere()) return;
    // A null expectation is unscored; an explicit empty string is scored.
    const manual = mode === "stdin";
    const active = cases.find(c => c.id === activeCaseId);
    const selected = manual
      ? [{ ...cph.newCase(), id: "tm-manual-stdin", input: $<HTMLTextAreaElement>("[data-manual-stdin]")?.value ?? "", expected: null, enabled: true }]
      : mode === "case" ? (active ? [active] : [])
      : cases; // Run all TCs means ALL cases (audit #31 — the Include checkbox is gone)
    if (!selected.length) { note(t("cph.noCases"), "error"); return; }
    if (!source().trim()) { note(t("problem.emptySource"), "error"); return; }
    const lang = cph.cphLangKey(language);
    if (!cph.cphSupported(lang) || !cph.toolchainFor(lang)) { note(t("problem.runUnavailable"), "error"); return; }
    const limit = problemTlMs(); // panel fields are gone (audit #32) — problem payload is the base
    const memLimit = problemMemMb();
    const startRevision = revision;
    running = true; controls(); paintSandboxTag(); // pass #55: busy lives in the Output tab, not a flashing status box
    // single-run modes (stdin / current TC) own the console; Run-all never clots it
    const single = manual || mode === "case";
    const manualOut = $("[data-manual-stdout]");
    if (single) {
      showOutput();
      manualOut.textContent = t("cph.busy");
      manualOut.scrollTop = 0;
    }
    $("[data-compile]").textContent = "";
    runMarks.clear(); lastResults.clear(); lastScore = null;
    paintCases();
    controls();
    try {
      const result = await cph.runAll(lang,source(),selected.map(c=>({...c})),limit,memLimit,stdFor(language),fileIo);
      if (disposed || !ownsSession()) return;
      paintSandboxTag(result.sandboxed);
      $("[data-compile]").textContent = result.compile_log;
      const scored = selected.filter(c => typeof c.expected === "string");
      const passed = result.results.filter(r=>r.verdict === "AC").length;
      const complete = result.compile_ok && !result.cancelled && selected.every(c => result.results.some(r => r.id === c.id));
      if (complete && scored.length) lastScore = { passed, total: scored.length };
      // pass #58: the status line carries only anomalies — score rides the count pill,
      // per-case actuals live in each Output tab, so an all-clear run notes NOTHING
      const bits: string[] = [];
      if (result.cancelled) bits.push(t("cph.cancelled"));
      else if (!result.compile_ok) bits.push("CE");
      else if (!complete) bits.push(t("cph.failed"));
      if (startRevision !== revision) bits.push(t("cph.stale"));
      note(bits.join(" · "), "error");
      runMarks.clear();
      // RAN is noise (audit #34): unscored cases carry only their time in the title
      for (const r of result.results) if (!manual) {
        runMarks.set(r.id, r.verdict === "RAN" ? `${r.time_ms} ms` : `${r.verdict} · ${r.time_ms} ms`);
        lastResults.set(r.id, { stdout: r.stdout, stderr: r.stderr, time_ms: r.time_ms, exit_code: r.exit_code });
      }
      if (single) {
        const row = result.results.find(r => r.id === selected[0].id);
        manualOut.textContent = result.cancelled ? t("cph.cancelled")
          : !result.compile_ok ? result.compile_log.trim() || "CE"
          : row ? fmtResult(row) : t("cph.failed");
      }
      paintCases();
      if (disposed) return;
    } catch(e) { if (!disposed && ownsSession()) { const m = e instanceof Error ? e.message : String(e); logError(`cph run: ${m}`); note(`${t("cph.failed")} · ${m}`, "error"); if (single) $("[data-manual-stdout]").textContent = m; } }
    finally { await finishLocal(); }
  }

  // pass #197 (Official 1.1.2 parity): one-click run of a statement sample. It is a
  // one-off case (never added to the pool), scored against the sample's own expected
  // output, and its console shows the first differing line marked.
  async function runSample(sample: { input: string; output: string }): Promise<void> {
    if (running || debugging || debugBusy || disposed || !ownsSession() || switchingLanguage || !canRunHere()) return;
    if (!source().trim()) { note(t("problem.emptySource"), "error"); return; }
    const lang = cph.cphLangKey(language);
    if (!cph.cphSupported(lang) || !cph.toolchainFor(lang)) { note(t("problem.runUnavailable"), "error"); return; }
    const startRevision = revision;
    const one = { ...cph.newCase(), id: "tm-sample-run", input: sample.input, expected: sample.output, enabled: true };
    running = true; controls(); paintSandboxTag();
    showOutput(); note("");
    $("[data-compile]").textContent = "";
    const out = $("[data-manual-stdout]");
    out.scrollTop = 0;
    out.innerHTML = `<span class="tm-run-dot"></span>${esc(t("cph.busy"))}`;
    try {
      const result = await cph.runAll(lang, source(), [one], problemTlMs(), problemMemMb(), stdFor(language), fileIo);
      if (disposed || !ownsSession()) return;
      paintSandboxTag(result.sandboxed);
      $("[data-compile]").textContent = result.compile_log;
      if (startRevision !== revision) note(t("cph.stale"));
      const r = result.results.find(x => x.id === "tm-sample-run");
      if (result.cancelled) out.textContent = t("cph.cancelled");
      else if (!result.compile_ok) out.textContent = result.compile_log.trim() || "CE";
      else if (!r) out.textContent = t("cph.failed");
      else {
        // This is already a scrollable <pre>. Nested output boxes reserved
        // an empty viewport for stdout and hid runtime errors below the fold.
        const pill = '<span class="tm-result-pill ' + (r.verdict === "AC" ? "ok" : r.verdict === "RAN" ? "" : "bad") + '">' + esc(r.verdict) + '</span>';
        const expected = r.verdict === "WA" ? t("problem.expected") + ":\n" + sample.output : "";
        out.innerHTML = [
          pill,
          r.stdout && markedOutput(r.stdout, r.verdict === "WA" ? sample.output : null),
          r.stderr && "stderr:\n" + esc(r.stderr),
          esc(expected),
          esc([r.time_ms + " ms", exitLine(r.exit_code)].filter(Boolean).join(" · ")),
        ].filter(Boolean).join("\n");
      }
      out.scrollTop = 0;
    } catch (e) {
      if (!disposed && ownsSession()) { const m = e instanceof Error ? e.message : String(e); logError(`cph sample run: ${m}`); out.textContent = m; }
    } finally { await finishLocal(); }
  }

  async function submit(acknowledgedAttemptId?: string): Promise<void> {
    if (submitting || debugging || debugBusy || disposed || !ownsSession() || switchingLanguage || !language) return;
    const code = source(), submitLanguage = language, submitProvider = args.submit;
    const contestKey = args.contestKey, problemCode = args.code;
    if (pendingLoading || pendingBusy || noReceiptInFlight || noReceiptBlocked || violates(code) || !contestEligible()) return;
    if (!code.trim()) { note(t("problem.emptySource"), "error"); return; }
    if (("can_submit" in problem && !problem.can_submit) || ("statement_hidden" in problem && problem.statement_hidden)) return;
    submitting = true; saved(); controls();
    note(t("problem.submitting"));
    let savedIntentId: string | undefined;
    let noReceiptAttemptId: string | undefined, dispatched = false, noReceiptFinished = false;
    const finishNoReceipt = async (outcome: UnreceiptedSubmissionOutcome): Promise<boolean> => {
      if (!noReceiptScope || !noReceiptAttemptId || noReceiptFinished) return true;
      noReceiptFinished = true;
      try { await finishUnreceiptedSubmission(noReceiptScope, noReceiptAttemptId, outcome); return true; }
      catch { return false; } // Keep the durable warning when local cleanup fails.
    };
    try {
      let result: SubmitResponse;
      // The workspace can rotate this getter during the durable write. Never
      // post a different participation than the one saved for recovery.
      const participationId = args.participationId;
      const intentKey = contestMode && Number.isSafeInteger(participationId) && (participationId ?? 0) > 0
        ? newSubmissionIntentKey() : undefined;
      // Read credentials before publishing a recovery record. A logged-out or
      // expired session must not leave a pending item for a request that never ran.
      const submitToken = token();
      if (noReceiptScope) {
        const attempt = await beginUnreceiptedSubmission(noReceiptScope, newSubmissionIntentKey(), acknowledgedAttemptId);
        noReceiptAttemptId = attempt.id;
        // The homework provider reads the current token synchronously. Fence it
        // immediately after the durable write so an old pane cannot submit as a
        // replacement account, even though that provider owns its endpoint.
        if (disposed || !ownsSession() || !contestEligible() || violates(code) || ("can_submit" in problem && !problem.can_submit) || ("statement_hidden" in problem && problem.statement_hidden)) {
          throw new Error(t("problem.submitDenied"));
        }
      }
      // Persist the exact retry payload before sending. If durable storage is
      // unavailable or capped, fail closed rather than risk an unrecoverable POST.
      if (intentKey && contestKey && participationId) {
        await savePendingSubmissionIntent({
          id: intentKey, owner: pendingOwner, contestKey,
          problemCode, languageKey: submitLanguage, participationId,
          source: code, createdAt: Date.now(),
        });
        savedIntentId = intentKey;
        if (disposed || !ownsSession() || !contestEligible() || args.participationId !== participationId) {
          await acknowledgePendingSubmissionIntent(intentKey, pendingOwner);
          throw new Error(t("problem.submitDenied"));
        }
      }
      dispatched = true;
      result = submitProvider
        ? await submitProvider(submitLanguage, code)
        : contestKey && intentKey && participationId
          ? await api.submitContestRecovering(submitToken,contestKey,problemCode,submitLanguage,code,participationId,intentKey)
          : contestKey
            ? await api.submitContest(submitToken,contestKey,problemCode,submitLanguage,code,participationId)
            : await api.submitPublic(submitToken,problemCode,submitLanguage,code);
      if (!Number.isSafeInteger(result?.submission_id) || result.submission_id <= 0) throw new SubmissionOutcomeUncertainError();
      const warningRemoved = await finishNoReceipt("accepted");
      if (disposed || !ownsSession()) return;
      if (!warningRemoved) note(t("problem.pendingNotRemoved"));
      if (savedIntentId) {
        // A receipt was returned; local acknowledgement is safe only now. If cleanup
        // fails, keep the record visible for another receipt read instead of masking success.
        try { await acknowledgePendingSubmissionIntent(savedIntentId, pendingOwner); }
        catch { note(t("problem.pendingNotRemoved")); }
        if (disposed || !ownsSession()) return;
      }
      submittedHere++; // official decrements the counter on an accepted submission
      // pass #92: remember the language for the next problem's default (the user's own
      // submission language beats the first-allowed fallback)
      write("delcc-tmath-last-lang", submitLanguage);
      // pass #58 (He: Official jumps to the Submissions tab upon submit) — no local
      // verdict box, no watch loop; the Submissions view is the judging surface
      args.onSubmissions();
    } catch(e) {
      if (e instanceof SubmissionOutcomeUncertainError) {
        await finishNoReceipt(dispatched ? "uncertain" : "not-sent");
        if (!disposed && ownsSession()) {
          uncertainWithoutReceipt = !!noReceiptAttemptId;
          await paintPending();
          note(t(uncertainWithoutReceipt ? "problem.submitUncertainNoReceipt" : "problem.submitUncertain"), "error");
        }
      } else {
        // Only a definite documented client rejection can discard the snapshot.
        // Session changes, malformed success payloads and transport failures keep
        // it available because the judge may already have accepted the POST.
        const definiteFailure = e instanceof ApiError && e.status !== 408 && e.status < 500;
        const warningRemoved = await finishNoReceipt(!dispatched ? "not-sent" : definiteFailure ? "rejected" : "uncertain");
        if (definiteFailure && savedIntentId) {
          try { await acknowledgePendingSubmissionIntent(savedIntentId, pendingOwner); } catch { /* retain */ }
        }
        if (!disposed && ownsSession()) { const el = $("[data-solve-status]"); el.hidden = false; el.classList.add("tm-error"); el.innerHTML = errorBox(e) + (warningRemoved ? "" : `<p>${text("problem.pendingNotRemoved")}</p>`); await paintPending(); }
      }
    }
    finally {
      // Disposal and session replacement cannot strand the runtime claim or
      // clear a newer attempt. A dispatched stale completion stays uncertain.
      await finishNoReceipt(dispatched ? "uncertain" : "not-sent");
      submitting = false; if (!disposed && ownsSession()) { controls(); if (noReceiptScope) void paintPending(); }
    }
  }

  async function mountEditor(): Promise<void> {
    if (editor || editorLoading || disposed) return;
    editorLoading = true;
    try {
      const { createEditor } = await import("./editor");
      if (disposed || !ownsSession()) return;
      const value = fallback!.value;
      $("[data-monaco]").hidden = false;
      const created = createEditor($("[data-monaco]"),value,language,args.preferences,changed);
      if (disposed) { created.dispose(); return; }
      editor = created;
      validateWords();
      fallback!.hidden = true; $("[data-editor-message]").replaceChildren();
    } catch {
      if (!disposed && ownsSession()) {
        $("[data-monaco]").hidden = true; fallback!.hidden = false;
        $("[data-editor-message]").innerHTML = `<p class="tm-muted">${text("problem.editorFallback")}</p>${button("problem.retryEditor","retry-editor")}`;
        $<HTMLButtonElement>('[data-action="retry-editor"]').onclick = () => void mountEditor();
      }
    } finally { editorLoading = false; controls(); }
  }

  // pass #59 fix (He): the split mirrors Official — SIDE BY SIDE when wide, top/bottom
  // once squished (≤1023px). The divider drags along whichever orientation is live and
  // each mode persists its own fraction (delcc-tmath-split horizontal, -v stacked).
  function splitter(): void {
    const split = $("[data-split]"), grip = $("[data-splitter]");
    const stacked = (): boolean => matchMedia("(max-width: 1023px)").matches;
    let hv = Math.max(25, Math.min(75, Number(read("delcc-tmath-split","42.5")) || 42.5));
    let vv = Math.max(25, Math.min(75, Number(read("delcc-tmath-split-v","42.5")) || 42.5));
    const applyH = (): void => { split.style.setProperty("--tm-statement-width",`${hv}fr`); split.style.setProperty("--tm-editor-width",`${100-hv}fr`); };
    const applyV = (): void => { split.style.setProperty("--tm-statement-height",`${vv}fr`); split.style.setProperty("--tm-editor-height",`${100-vv}fr`); };
    const setOrientation = (): void => grip.setAttribute("aria-orientation", stacked() ? "horizontal" : "vertical");
    applyH(); applyV(); setOrientation();
    grip.setAttribute("aria-valuenow", String(Math.round(stacked() ? vv : hv)));
    grip.onpointerdown = e => { grip.setPointerCapture(e.pointerId); split.dataset.dragging = ""; grip.dataset.mode = stacked() ? "v" : "h"; setOrientation(); };
    grip.onpointermove = e => {
      if (!grip.hasPointerCapture(e.pointerId)) return;
      const rect = split.getBoundingClientRect();
      const vertical = grip.dataset.mode === "v";
      const raw = vertical ? (e.clientY-rect.top)/rect.height*100 : (e.clientX-rect.left)/rect.width*100;
      const value = Math.max(25, Math.min(75, Number.isFinite(raw) ? raw : 42.5));
      if (vertical) { vv = value; applyV(); } else { hv = value; applyH(); }
      grip.setAttribute("aria-valuenow", String(Math.round(value)));
    };
    grip.onpointerup = e => {
      if (grip.hasPointerCapture(e.pointerId)) grip.releasePointerCapture(e.pointerId);
      delete split.dataset.dragging;
      write(grip.dataset.mode === "v" ? "delcc-tmath-split-v" : "delcc-tmath-split", String(grip.dataset.mode === "v" ? vv : hv));
    };
    grip.onlostpointercapture = () => { delete split.dataset.dragging; };
    // pass #99 (1.1.0 parity): double-click the splitter to reset to the official 1:1
    // default for the current orientation; persisted like a drag so the reset sticks
    grip.ondblclick = () => {
      if (stacked()) { vv = 50; applyV(); grip.setAttribute("aria-valuenow", "50"); write("delcc-tmath-split-v", "50"); }
      else { hv = 50; applyH(); grip.setAttribute("aria-valuenow", "50"); write("delcc-tmath-split", "50"); }
    };
      grip.onkeydown = e => {
        const vertical = stacked();
        if (vertical && e.key === "ArrowUp") vv = Math.max(25, vv-2);
        else if (vertical && e.key === "ArrowDown") vv = Math.min(75, vv+2);
        else if (!vertical && e.key === "ArrowLeft") hv = Math.max(25, hv-2);
        else if (!vertical && e.key === "ArrowRight") hv = Math.min(75, hv+2);
        else return;
        e.preventDefault(); setOrientation();
        if (vertical) { applyV(); write("delcc-tmath-split-v",String(vv)); } else { applyH(); write("delcc-tmath-split",String(hv)); }
        grip.setAttribute("aria-valuenow", String(Math.round(vertical ? vv : hv)));
      };
  }

  // pass #60 — Official's "horizontal augmenting" handle (He): the Monaco pane's own
  // HEIGHT is draggable, independent of the statement/editor split. The container height
  // is inline-driven in px and persisted (delcc-tmath-mono-h); Monaco's automaticLayout
  // tracks the box. Dragging DOWN grows the code area; the io strip follows below.
  function monoGrip(): void {
    const grip = $("[data-mono-grip]"), box = $(".tm-editor-container");
    if (!grip || !box) return;
    let h = Math.max(140, Math.min(900, Number(read("delcc-tmath-mono-h","440")) || 440));
    const apply = (): void => { box.style.height = `${Math.round(h)}px`; grip.setAttribute("aria-valuenow", String(Math.round(h))); };
    apply();
    let startH = 0, startY = 0;
    grip.onpointerdown = e => { grip.setPointerCapture(e.pointerId); startH = h; startY = e.clientY; grip.dataset.dragging = ""; };
    grip.onpointermove = e => {
      if (!grip.hasPointerCapture(e.pointerId)) return;
      const raw = startH + (e.clientY - startY);
      h = Math.max(140, Math.min(900, Number.isFinite(raw) ? raw : 440));
      apply();
    };
    grip.onpointerup = e => {
      if (grip.hasPointerCapture(e.pointerId)) grip.releasePointerCapture(e.pointerId);
      delete grip.dataset.dragging;
      write("delcc-tmath-mono-h", String(Math.round(h)));
    };
    grip.onlostpointercapture = () => { delete grip.dataset.dragging; };
    grip.onkeydown = e => {
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      e.preventDefault();
      h = Math.max(140, Math.min(900, h + (e.key === "ArrowUp" ? -16 : 16)));
      apply(); write("delcc-tmath-mono-h", String(Math.round(h)));
    };
  }

  async function load(): Promise<void> {
    host.innerHTML = loading();
    try {
      problem = args.loadDetail
        ? await args.loadDetail()
        : args.contestKey ? await api.contestProblem(token(),args.contestKey,args.code,true) : await api.problem(token(),args.code,true);
      if (disposed || !ownsSession()) return;
      const allowed = Array.isArray(problem.allowed_languages) ? problem.allowed_languages.filter((l): l is string=>typeof l === "string" && !!l) : [];
      const { existed } = loadDraftsStore();
      const ad0 = activeDraft();
      // the draft carries its own language — a pre-existing store wins over the legacy
      // langKey ("no language stored in the draft" is what unlocks the defaults below)
      const storedLang = existed && allowed.includes(ad0.language) ? ad0.language : read(langKey);
      language = allowed.includes(storedLang) ? storedLang : allowed[0] ?? "";
      // pass #103 (Official parity, He's Settings screenshot): the Settings-level
      // DEFAULT language applies when this problem has no language stored in the draft
      // and the problem allows it — the explicit user choice outranks the automatic
      // follow below.
      const defaultLang = read("delcc-tmath-default-lang");
      const defaultApplied = !storedLang && allowed.includes(defaultLang);
      if (defaultApplied) language = defaultLang;
      // pass #92 (He's outdo): with no per-problem choice AND no Settings default,
      // default to the USER's own submission language — remembered from the last
      // accepted submit here, else the latest public-practice submission the judge
      // holds for this account (fetched async; a switch already made by the user
      // always wins).
      const lastLocal = read("delcc-tmath-last-lang");
      if (!storedLang && !defaultApplied && allowed.includes(lastLocal) && language !== lastLocal) language = lastLocal;
      if (!storedLang && !defaultApplied && !allowed.includes(lastLocal) && language && args.username) {
        const initial = language, initialRevision = revision, initialDraftVersion = draftVersion;
        void api.submissions(auth.accessToken()!, { page: 1, page_size: 1, scope: "public_practice", user: args.username }).then(rows => {
          const latest = Array.isArray(rows) ? String(rows[0]?.language ?? "") : "";
          if (!disposed && ownsSession() && initial === language && initialRevision === revision &&
              initialDraftVersion === draftVersion && allowed.includes(latest) && latest !== language) switchLanguage(latest);
        }).catch(() => { /* no history — the first allowed language stands */ });
      }
      const hidden = "statement_hidden" in problem && problem.statement_hidden;
      const statementSource = hidden ? t("problem.hidden") : problem.statement || t("problem.noStatement");
      const canSubmit = !("can_submit" in problem) || problem.can_submit !== false;
      // official statement anatomy (byte-traced from the 1.0.9 bundle): limits
      // live in one tinted 2-column grid of four cells, then the article.
      const ioCell = (side: "input" | "output"): string => {
        const m = problem.io_method as { method?: unknown; input?: unknown; output?: unknown } | null | undefined;
        if (m?.method === "standard") return side === "input" ? "stdin" : "stdout";
        const v = (typeof m?.[side] === "string" ? (m[side] as string) : "").trim();
        if (m?.method === "file") return v ? `File: ${esc(v)}` : text("problem.notProvided");
        return !m?.method && v ? esc(v) : text("problem.notProvided");
      };
      const limitCell = (v: unknown, unit: string): string =>
        typeof v === "number" && Number.isFinite(v) && v > 0 ? `${v} ${unit}` : text("problem.notProvided");
      // pass #98 (He's LOW batch): Copy/Save used to ship problem.statement ALONE — the
      // [TL | ML | I/O] card above never made it into the payload, so a statement pasted
      // into an LLM carried no constraints (sneaky TLEs/MLEs). The transfer payload
      // prepends the same limits the card renders. Probe 2026-10-30 (auth'd, a01a000001):
      // problem.statement ships HTML (<h3>/<p>/<code>, zero markdown), so the header is
      // an HTML paragraph; the statement render below stays statementSource untouched.
      const transferSource = `<p><b>${text("problem.timeLimit")}:</b> ${limitCell(problem.time_limit, text("problem.seconds"))} | <b>${text("problem.memoryLimit")}:</b> ${limitCell(problem.memory_limit, "KB")} | <b>${text("problem.ioInput")}:</b> ${ioCell("input")} | <b>${text("problem.ioOutput")}:</b> ${ioCell("output")}</p>\n${statementSource}`;
      const modeLabel = text(args.contestKey ? "problem.modeContest" : "problem.modePractice");
      const io = problem.io_method as { method?: unknown; input?: unknown; output?: unknown } | null;
      if (io?.method === "file") {
        const input = typeof io.input === "string" ? io.input.trim() : "";
        const output = typeof io.output === "string" ? io.output.trim() : "";
        fileIo = { input: input || undefined, output: output || undefined };
      }
      const fileMethodHint = fileIo ? `<small class="tm-muted" data-file-io>${text("cph.fileSimulated")}</small>` : "";
      const fileName = (key: string): string => { const k = (key || "").toUpperCase(); return /^PY|^PYPY/.test(k) ? "main.py" : /^JAVA/.test(k) ? "Main.java" : /^(PAS|FPC)/.test(k) ? "main.pas" : "main.cpp"; };
      // official c_ display-name map (carve langName): menu shows "C++17", value stays the key.
      const langLabel = (l: string) => LANG_DISPLAY[l] ?? l;
      // pass #58 — Official's custom language pill (He's screenshot): a dropdown beside
      // the filename listing ONLY the problem's allowed languages, check on the active
      // one. The old native <select> forced every known language into the DOM.
      const checkSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`;
      const chevronSvg = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;
      const langMenu = !allowed.length ? "" : `<details class="tm-lang-select" data-language-menu><summary aria-label="${text("problem.language")}" title="${text("problem.language")}"><span data-language-label>${esc(langLabel(language))}</span>${chevronSvg}</summary><div class="tm-lang-menu" role="listbox" aria-label="${text("problem.language")}">${allowed.map(l => `<button type="button" role="option" class="tm-lang-option" data-lang="${esc(l)}" aria-selected="${l === language}"><span>${esc(langLabel(l))}</span>${l === language ? checkSvg : ""}</button>`).join("")}</div></details>`;
      // pass #127 (He): the contest workspace OMITS the problem-title heading — the
      // title rides as a tooltip on the [Problem #] tabs instead (with the identifier
      // code), so the statement pane starts at the statement, not a repeated header.
      // The practice-solve page title stays (it carries the back-list actions).
      const titleBlock = args.contestKey
        ? ""
        : `<div class="tm-page-title"><div><div class="tm-eyebrow">${text("problem.solveEyebrow")}</div><h1>${esc(problem.name ?? args.code)}</h1><p class="tm-muted">${esc(args.code.toUpperCase())} · ${esc(typeof problem.points === "number" ? String(problem.points) : "—")} ${text("problem.pointsSuffix")}</p></div><div class="tm-page-title-actions"><button type="button" class="tm-button" data-action="problems-list">${text("problems.backToList")}</button><button type="button" class="tm-button" data-action="my-subs">${text("problems.mySubs")}</button></div></div>`;
      // pass #130 (He): the step slider's persisted start value (tolerant read, 1..20).
      const dbgStepsInit = (() => { try { return Math.max(1, Math.min(20, parseInt(localStorage.getItem("delcc-debug-steps") || "1", 10) || 1)); } catch { return 1; } })();
      const words = problem.forbidden_words;
      forbidden = [...new Set((typeof words === "string" ? words.split(/\s+/) : Array.isArray(words) ? words : [])
        .filter((word): word is string => typeof word === "string" && word.length > 0))];
      const restriction = forbidden.length ? `<div class="tm-forbidden"><strong>${text("problem.forbidden")}:</strong> ${forbidden.map(word => `<code>${esc(word)}</code>`).join(" ")}
        <p data-forbidden-error role="alert" hidden>${text("problem.removeForbidden")}</p></div>` : "";
      const actions = `${contestMode ? langMenu : ""}<button type="button" class="tm-button" data-action="compile"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 16 4-4-4-4"/><path d="m6 8-4 4 4 4"/><path d="m14.5 4-5 16"/></svg> <span data-compile-label>${text("cph.compile")}</span></button><button type="button" class="tm-button primary" data-run="stdin" title="${text("debug.hintRun")}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="6 3 20 12 6 21 6 3"/></svg> ${text("cph.runStdin")}</button><button type="button" class="tm-button" data-action="stop" disabled><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/></svg> ${text("cph.stop")}</button><button type="button" class="tm-button primary" data-submit disabled>${text("problem.submit")}</button>`;
      const toolbar = contestMode ? `<div class="tm-io-strip tm-contest-editor-actions" role="group" aria-label="${text("problem.actions")}">${actions}</div>` : "";
      host.innerHTML = `<section class="tm-solve-view">${titleBlock}${restriction}${toolbar}<div class="tm-solve" data-split><section class="tm-pane"><header class="tm-pane-header"><span>${text("problem.statement")}</span><details class="tm-menu"><summary aria-label="${text("problem.options")}">${text("problem.options")}<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary><div class="tm-menu-body"><button class="tm-button ghost" type="button" data-math aria-pressed="${!rawMath}">${text(rawMath ? "problem.mathRaw" : "problem.mathRendered")}</button>${button("problem.copy","copy-statement")}${button("problem.saveStatement","save-statement")}${button("subs.title","submissions")}</div></details></header><div class="tm-pane-body"><dl class="tm-problem-limits" aria-label="${text("problem.limitsIo")}"><div class="tm-limit-cell"><dt>${text("problem.timeLimit")}</dt><dd>${limitCell(problem.time_limit, text("problem.seconds"))}</dd></div><div class="tm-limit-cell"><dt>${text("problem.memoryLimit")}</dt><dd>${limitCell(problem.memory_limit, "KB")}</dd></div><div class="tm-limit-cell"><dt>${text("problem.ioInput")}</dt><dd>${ioCell("input")}</dd></div><div class="tm-limit-cell"><dt>${text("problem.ioOutput")}</dt><dd>${ioCell("output")}</dd></div></dl><div class="tm-statement" data-statement></div></div></section><div class="tm-splitter" data-splitter role="separator" tabindex="0" aria-label="${text("problem.resize")}" aria-orientation="vertical" aria-valuemin="25" aria-valuemax="75" aria-controls="tm-solve-editor"></div><section class="tm-pane" id="tm-solve-editor"><div class="tm-drafts-bar"><select class="tm-drafts-select" data-drafts-select aria-label="${text("drafts.title")}"></select><span class="tm-muted" data-drafts-count></span><button type="button" class="tm-button ghost" data-action="draft-save-as">${text("drafts.saveAs")}</button><button type="button" class="tm-button ghost" data-action="draft-rename">${text("drafts.rename")}</button><button type="button" class="tm-button ghost" data-action="draft-delete">${text("drafts.delete")}</button><span data-draft class="tm-muted" role="status" aria-live="polite"></span></div><header class="tm-pane-header tm-editor-header"><div class="tm-editor-title"><span class="tm-editor-icon" aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 16 4-4-4-4"/><path d="m6 8-4 4 4 4"/><path d="m14.5 4-5 16"/></svg></span><span class="tm-editor-filename" data-filename>${esc(fileName(language))}</span>${contestMode ? "" : langMenu}</div><div class="tm-editor-actions"><button type="button" class="tm-button" data-action="open-tools">${text("tools.open")}</button><button type="button" class="tm-icon-button" data-action="editor-undo" aria-label="${text("problem.undo")}" title="${text("problem.undo")}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg></button><button type="button" class="tm-icon-button" data-action="editor-redo" aria-label="${text("problem.redo")}" title="${text("problem.redo")}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg></button><button type="button" class="tm-icon-button" data-action="editor-find" aria-label="${text("problem.findReplace")}" title="${text("problem.findReplace")}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21 21-4.34-4.34"/><circle cx="11" cy="11" r="8"/></svg></button><button type="button" class="tm-icon-button" data-action="editor-save" aria-label="${text("problem.saveSource")}" title="${text("problem.saveSource")}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7"/><path d="M7 3v4a1 1 0 0 0 1 1h7"/></svg></button></div></header><div class="tm-editor-container"><div class="tm-editor" data-monaco aria-label="${text("problem.source")}" hidden></div><textarea class="tm-source-fallback" data-source aria-label="${text("problem.source")}" spellcheck="false"></textarea></div><div class="tm-mono-grip" data-mono-grip role="separator" aria-orientation="horizontal" tabindex="0" aria-label="${text("problem.resize")}" aria-valuemin="140" aria-valuemax="900"></div><div data-editor-message></div><div class="tm-mode-strip"><span class="tm-tag tm-mode-label">${modeLabel}</span><span data-draft class="tm-muted" role="status" aria-live="polite"></span><button type="button" class="tm-button ghost" data-action="save-now">${text("problem.saveNow")}</button></div><section class="tm-io-first"><div class="tm-io-head"><div class="tm-case-tabs tm-io-tabs" role="tablist" aria-label="${text("cph.stdinLabel")}"><button type="button" role="tab" aria-selected="true" data-io-tab="input">${contestMode ? text("problem.runInput") : "Input"}</button><button type="button" role="tab" aria-selected="false" data-io-tab="output">${contestMode ? text("problem.localOutput") : "Output"}</button></div><button type="button" class="tm-button" data-action="toggle-cph-options" aria-expanded="false" aria-controls="tm-cph-options">${text("problem.options")}</button></div>${fileMethodHint}<div data-io-pane="input"><textarea data-manual-stdin spellcheck="false" maxlength="65536" aria-label="${text("cph.stdinLabel")}" placeholder="${text(contestMode ? "problem.runPlaceholder" : "cph.stdinPlaceholder")}"></textarea></div><div data-io-pane="output" hidden><pre data-manual-stdout class="tm-output-box" role="log" tabindex="0">${text("cph.notRun")}</pre></div>${contestMode ? "" : `<div class="tm-io-strip">${actions}</div>`}<div class="tm-debug" data-debug-panel hidden><div class="tm-debug-head"><span class="tm-tag">${text("debug.title")}</span><span class="tm-muted" data-debug-status role="status" aria-live="polite"></span><label class="tm-debug-steps" title="${esc(t("debug.stepCountHint"))}">${text("debug.stepCount")} <input type="range" min="1" max="20" step="1" data-debug-steps value="${dbgStepsInit}" aria-label="${esc(t("debug.stepCount"))}"><b data-debug-steps-val>×${dbgStepsInit}</b></label></div><div class="tm-io-strip"><button type="button" class="tm-button" data-debug-step="over">${text("debug.stepOver")}</button><button type="button" class="tm-button" data-debug-step="into">${text("debug.stepInto")}</button><button type="button" class="tm-button" data-debug-step="out">${text("debug.stepOut")}</button><button type="button" class="tm-button primary" data-debug-step="continue">${text("debug.continue")}</button><button type="button" class="tm-button" data-action="debug-stop">${text("cph.stop")}</button></div><div class="tm-debug-grid"><div><div class="tm-debug-label">${text("debug.locals")}</div><pre data-debug-locals class="tm-output-box" role="log" tabindex="0"></pre></div><div><div class="tm-debug-label">${text("debug.output")}</div><pre data-debug-output class="tm-output-box" role="log" tabindex="0"></pre></div></div><p class="tm-muted">${text("debug.sessionNote")} ${text("debug.unsandboxed")}</p></div><p class="tm-muted" data-run-hint role="status" hidden></p><p class="tm-muted" data-sandbox-tag role="status" hidden></p><p class="tm-muted" data-solve-status role="status" aria-live="polite" hidden></p><p class="tm-muted" data-submissions-left role="status" hidden></p></section><details class="tm-runner" id="tm-cph-options"><summary><b>${text("cph.title")}</b></summary><div class="tm-toolbar"><button type="button" class="tm-button" data-run="case"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="6 3 20 12 6 21 6 3"/></svg> ${text("cph.runCase")}</button><button type="button" class="tm-button primary" data-run="all"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="6 3 20 12 6 21 6 3"/></svg> ${text("cph.runAll")}</button></div><div class="tm-toolbar"><button type="button" class="tm-button" data-import-samples>${text("cph.importSamples")}</button><button type="button" class="tm-button" data-add-case>${text("problem.addTest")}</button><button type="button" class="tm-button" data-remove-case>${text("problem.removeTest")}</button><button type="button" class="tm-button" data-action="export-cases">${text("cph.exportCases")}</button><button type="button" class="tm-button" data-action="import-cases">${text("cph.importCases")}</button><input type="file" accept=".json,application/json" hidden data-pool-file aria-hidden="true" tabindex="-1"></div><div data-cases></div><details class="tm-compile"><summary>${text("cph.compileLog")}</summary><pre data-compile></pre></details></details></section></div></section>`;
      const pendingPane = document.createElement("div"); pendingPane.dataset.pendingIntents = ""; pendingPane.className = "tm-pending-intents"; pendingPane.hidden = true;
      host.querySelector(".tm-io-first")?.prepend(pendingPane);
      fallback = $<HTMLTextAreaElement>("[data-source]"); fallback.value = activeDraft().source; fallback.oninput = changed;
      validateWords();
      // pass #58: the initial submit-denied / no-languages message lives on the status line
      note(!allowed.length ? text("problem.noLanguages") : !canSubmit ? text("problem.submitDenied") : "", !allowed.length || !canSubmit ? "error" : "muted");
      const render = () => { statement?.dispose(); statement = renderStatement($("[data-statement]"), statementSource, {rawMath, onRunSample: sample => void runSample(sample)}); controls(); };
      render();
      const menu = $<HTMLDetailsElement>("details.tm-menu");
      menu.querySelectorAll("button").forEach(b => b.addEventListener("click", () => { menu.open = false; }));
      $<HTMLButtonElement>("[data-math]").onclick = () => { rawMath = !rawMath; write("delcc-math-mode",rawMath ? "raw" : "rendered"); render(); const b = $("[data-math]"); b.textContent = t(rawMath ? "problem.mathRaw" : "problem.mathRendered"); b.setAttribute("aria-pressed",String(!rawMath)); };
      $<HTMLButtonElement>('[data-action="copy-statement"]').onclick = e => { void copyText(transferSource,e.currentTarget as HTMLElement); };
      $<HTMLButtonElement>('[data-action="save-statement"]').onclick = () => {
        // pass #98: MIME/extension follow what the judge actually ships (HTML today),
        // not the old hardcoded text/markdown the "(Markdown)" label implied.
        // pass #101 (wave-3 N7, audit-confirmed): the judge's HTML is hostile-input —
        // a planted <script> in a statement ran the moment the saved file was opened
        // in a browser, OUTSIDE delcc's CSP and DOMPurify. The export now runs the
        // SAME content boundary as the in-app renderer (statement.ts's allowlist), so
        // the file shows exactly what delcc showed — nothing more.
        const isHtml = /<\/?[a-z][^>]*>/i.test(statementSource);
        const exportSource = isHtml ? DOMPurify.sanitize(transferSource, {
          ALLOWED_TAGS: ["p", "br", "h1", "h2", "h3", "h4", "h5", "h6", "strong", "em", "b", "i", "s", "del", "hr", "ul", "ol", "li", "pre", "code", "table", "thead", "tbody", "tr", "td", "th", "blockquote", "sub", "sup", "span", "div"],
          ALLOWED_ATTR: ["class", "data-tmath-component", "data-tmath-version", "data-sample-index"],
          ALLOW_DATA_ATTR: false,
          ALLOW_ARIA_ATTR: false,
        }) : transferSource;
        const url = URL.createObjectURL(new Blob([exportSource],{type:`${isHtml ? "text/html" : "text/markdown"};charset=utf-8`}));
        const a = document.createElement("a"); a.href = url; a.download = `${args.code.replace(/[^a-zA-Z0-9_-]/g,"_")}.${isHtml ? "html" : "md"}`; a.click(); setTimeout(()=>URL.revokeObjectURL(url),1000);
      };
      $<HTMLButtonElement>('[data-action="submissions"]').onclick = () => { saved(); args.onSubmissions(); };
      const listBtn = $('[data-action="problems-list"]');
      if (listBtn) listBtn.onclick = () => { saved(); location.hash = "#/problems"; };
      const mySubsBtn = $('[data-action="my-subs"]');
      if (mySubsBtn) mySubsBtn.onclick = () => { saved(); args.onSubmissions(); };
      $<HTMLButtonElement>("[data-submit]").onclick = () => confirmSubmit();
      const compileBtn0 = host.querySelector<HTMLButtonElement>('[data-action="compile"]'); if (compileBtn0) compileBtn0.onclick = () => void compileSource();
      const stopBtn0 = host.querySelector<HTMLButtonElement>('[data-action="stop"]'); if (stopBtn0) stopBtn0.onclick = () => { if (debugRequestId) void stopDebug(); else void stopLocal(); };
      // pass #58: the Official-style pill menu — one switch routine shared by every option
      const paintLangMenu = (): void => {
        const label = $("[data-language-label]"); if (label) label.textContent = langLabel(language);
        host.querySelectorAll<HTMLButtonElement>(".tm-lang-option").forEach(b => {
          const on = b.dataset.lang === language;
          b.setAttribute("aria-selected", String(on));
          b.innerHTML = `<span>${esc(langLabel(b.dataset.lang ?? ""))}</span>${on ? checkSvg : ""}`;
        });
        const fn = $("[data-filename]"); if (fn) fn.textContent = fileName(language);
      };
      // extracted from the old native-select onchange. Commit rules unchanged: only after
      // BOTH Monaco operations succeed; a failed switch recovers through the editor fallback.
      const switchLanguage = (next: string): void => {
        if (disposed || !ownsSession() || switchingLanguage || submitting || running || debugging || debugBusy || !next || next === language) return;
        if (!allowed.includes(next)) return;
        // pass #103: draft-centric — the SOURCE STAYS (it is the open draft's one
        // document); the language switch re-keys the draft, matching the official
        // 1.1.0 draft model (each draft holds one source + one languageKey).
        const previousLanguage = language, previousSource = source();
        saved(); switchingSource = previousSource; switchingLanguage = true;
        try {
          editor?.setLanguage(next);
          if (disposed) return;
          language = next; fallback!.value = previousSource;
        } catch {
          if (disposed) return;
          editor?.dispose(); editor = null;
          language = previousLanguage;
          fallback!.value = previousSource; fallback!.hidden = false;
          $("[data-monaco]").hidden = true;
          $("[data-editor-message]").innerHTML = `<p class="tm-muted">${text("problem.editorFallback")}</p>${button("problem.retryEditor","retry-editor")}`;
          $<HTMLButtonElement>('[data-action="retry-editor"]').onclick = () => void mountEditor();
        } finally { switchingLanguage = false; switchingSource = null; }
        if (disposed) return;
        revision++; validateWords(); saved(); controls(); paintLangMenu();
        const st = $("[data-solve-status]"); if (st && !st.hidden) note(t("cph.stale"));
      };
      host.querySelectorAll<HTMLButtonElement>(".tm-lang-option").forEach(b => b.onclick = () => {
        const menu = $<HTMLDetailsElement>("[data-language-menu]");
        if (menu) menu.open = false;
        switchLanguage(b.dataset.lang ?? "");
      });
      host.querySelectorAll<HTMLDetailsElement>("[data-language-menu]").forEach(menu => {
        menu.addEventListener("toggle", () => { if (menu.open) paintLangMenu(); });
      });
      // pass #103: the multi-draft bar — selector + count + save-as / rename / delete.
      // Switching waits for the outgoing draft's save (official rule), loads the target
      // into the editor, and the busy states disable the whole bar via controls().
      const loadDraftIntoEditor = (target: Draft, removeId?: string): void => {
        // Keep the outgoing draft active through synchronous Monaco callbacks.
        // A reentrant disposal saves its source and must never overwrite target.
        const next = allowed.includes(target.language) ? target.language : allowed[0] ?? "";
        const previousSource = source();
        switchingSource = previousSource; switchingLanguage = true;
        try {
          editor?.setLanguage(next, target.source);
          if (disposed) return;
        } catch {
          if (disposed) return;
          editor?.dispose(); editor = null;
          fallback!.hidden = false;
          $("[data-monaco]").hidden = true;
          $("[data-editor-message]").innerHTML = `<p class="tm-muted">${text("problem.editorFallback")}</p>${button("problem.retryEditor","retry-editor")}`;
          $<HTMLButtonElement>('[data-action="retry-editor"]').onclick = () => void mountEditor();
        } finally { switchingLanguage = false; switchingSource = null; }
        if (disposed || !draftsStore) return;
        language = next; fallback!.value = target.source;
        if (removeId) draftsStore.drafts = draftsStore.drafts.filter(d => d.id !== removeId);
        draftsStore.active = target.id;
        revision++; validateWords(); saved(); controls(); paintLangMenu();
        if (lastResults.size || lastScore || $("[data-manual-stdout]")?.textContent) note(t("cph.stale"));
      };
      const switchDraft = (id: string): void => {
        if (disposed || !ownsSession() || switchingLanguage || submitting || running || debugging || debugBusy || !draftsStore) return;
        if (id === draftsStore.active) return;
        const target = draftsStore.drafts.find(d => d.id === id);
        if (!target) return;
        saved(); // official rule: the outgoing draft's save lands BEFORE the switch
        loadDraftIntoEditor(target);
      };
      const saveAsDraft = (): void => {
        if (disposed || !draftsStore) return;
        saved();
        const d: Draft = { id: `d${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`, name: t("drafts.new", { n: String(draftsStore.drafts.length) }), language, source: source() };
        draftsStore.drafts.push(d); draftsStore.active = d.id; persistDraftsStore();
        paintDrafts();
      };
      const draftDialog = (body: string): HTMLDialogElement => {
        const dlg = document.createElement("dialog");
        dlg.className = "tm-confirm";
        dlg.innerHTML = body;
        host.appendChild(dlg);
        dlg.addEventListener("close", () => dlg.remove());
        dlg.addEventListener("click", e => { if (e.target === dlg) dlg.close(); });
        dlg.querySelector<HTMLButtonElement>('[data-d-back]')!.onclick = () => dlg.close();
        return dlg;
      };
      const renameDraftDialog = (): void => {
        if (disposed || !draftsStore) return;
        const d = activeDraft();
        const dlg = draftDialog(`<h2>${text("drafts.rename")}</h2><div class="tm-field"><label for="tm-draft-name">${text("drafts.nameLabel")}</label><input id="tm-draft-name" maxlength="60" value="${esc(d.name)}"></div><div class="tm-confirm-actions"><button type="button" class="tm-button" data-d-back>${text("common.back")}</button><button type="button" class="tm-button primary" data-d-ok>${text("common.save")}</button></div>`);
        dlg.querySelector<HTMLButtonElement>('[data-d-ok]')!.onclick = () => {
          const v = dlg.querySelector<HTMLInputElement>("#tm-draft-name")!.value.trim().slice(0, 60);
          if (v) { d.name = v; persistDraftsStore(); paintDrafts(); }
          dlg.close();
        };
        dlg.showModal();
      };
      const deleteDraftDialog = (): void => {
        if (disposed || !draftsStore || draftsStore.drafts.length < 2) return;
        const d = activeDraft();
        const dlg = draftDialog(`<h2>${text("drafts.delete")}</h2><p>${text("drafts.deleteConfirm", { name: d.name })}</p><div class="tm-confirm-actions"><button type="button" class="tm-button" data-d-back>${text("common.back")}</button><button type="button" class="tm-button destructive" data-d-ok>${text("drafts.delete")}</button></div>`);
        dlg.querySelector<HTMLButtonElement>('[data-d-ok]')!.onclick = () => {
          if (disposed || !ownsSession() || !draftsStore || activeDraft() !== d) return;
          const survivor = draftsStore.drafts.find(x => x.id !== d.id);
          if (survivor) loadDraftIntoEditor(survivor, d.id);
          dlg.close();
        };
        dlg.showModal();
      };
      $<HTMLSelectElement>("[data-drafts-select]").onchange = e => switchDraft((e.currentTarget as HTMLSelectElement).value);
      $<HTMLButtonElement>('[data-action="draft-save-as"]').onclick = saveAsDraft;
      $<HTMLButtonElement>('[data-action="draft-rename"]').onclick = renameDraftDialog;
      $<HTMLButtonElement>('[data-action="draft-delete"]').onclick = deleteDraftDialog;
      paintDrafts();
      if (dirty) { const status = $("[data-draft]"); if (status) { status.textContent = t("problem.unsaved"); status.className = "tm-error"; } }
      // Persisted local data is untrusted. Cap work and normalize IDs before rendering.
      const ids = new Set<string>();
      cases = loadCasePool().filter(c => c && typeof c.input === "string" && c.input.length <= MAX_CASE_TEXT && (c.expected == null || (typeof c.expected === "string" && c.expected.length <= MAX_CASE_TEXT))).slice(0,MAX_CASES).map(c => {
        const id = typeof c.id === "string" && c.id && !ids.has(c.id) ? c.id : cph.newCase().id; ids.add(id);
        return {id,input:c.input,expected:c.expected ?? null,enabled:c.enabled !== false,
          ...(typeof c.timeLimitMs === "number" && Number.isFinite(c.timeLimitMs) ? {timeLimitMs:Math.max(100,Math.min(10_000,c.timeLimitMs))} : {}),
          ...(typeof c.memoryLimitMb === "number" && Number.isFinite(c.memoryLimitMb) ? {memoryLimitMb:Math.max(16,Math.min(4096,c.memoryLimitMb))} : {})};
      });
      $("[data-cases]").insertAdjacentHTML("beforebegin", `<div data-case-recovery class="tm-error" role="status" hidden>${text("cph.casesUnsaved")} ${button("problem.retrySave", "retry-cases")}</div>`);
      $("[data-case-recovery]").hidden = !unsavedDrafts.has(caseStorageKey);
      $('[data-action="retry-cases"]').onclick = () => { saveCasePool(); };
      paintCases();
      void paintPending();
      $<HTMLButtonElement>("[data-import-samples]").onclick = addSamples;
      // case-pool round-trip (lane 2 backend by Claude pass #10; UI by Nyx): export writes the
      // canonical {delcc-cases v1} JSON; import validates/dedupes/caps through cph.importCasePool.
      // (local on() helper: wire() is declared further down in this block — TDZ, not reusable here)
      const onPool = (sel: string, fn: () => void) => { const b = host.querySelector<HTMLButtonElement>(sel); if (b) b.onclick = fn; };
      onPool('[data-action="export-cases"]', () => {
        const blob = new Blob([exportCurrentCases()], { type: "application/json" });
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `delcc-cases-${args.code}.json`;
        document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4_000);
      });
      onPool('[data-action="import-cases"]', () => $("[data-pool-file]").click());
      const importCases = async (e: Event): Promise<void> => {
        // currentTarget is only valid during dispatch. Capture and reset the
        // input now so the same file can be selected after any outcome.
        const input = e.currentTarget as HTMLInputElement;
        const f = input.files?.[0];
        input.value = "";
        if (!f || disposed || !ownsSession() || running) return;
        // pass #144 (wave-8 W8-L12): preflight the FILE before reading it — the pool
        // caps at 40 cases x 100k chars, so anything past ~16 MB cannot produce a
        // single accepted case and would only spike memory being parsed.
        if (f.size > 16 * 1024 * 1024) {
          note(t("cph.importFailed"), "error");
          return;
        }
        try {
          const content = await f.text();
          if (disposed || !ownsSession()) return;
          if (running) { note(t("errors.conflict"), "error"); return; }
          // Import appends to durable storage. Never replace pending edits with
          // a merge based on an older copy of the pool.
          if (unsavedDrafts.has(caseStorageKey) && !saveCasePool()) return;
          const r = cph.importCasePool(args.code, content);
          cases = cph.loadCases(args.code);
          revision++;
          runMarks.clear(); lastResults.clear(); lastScore = null;
          paintCases();
          note(t("cph.importResult", { added: r.added, skipped: r.skipped }));
        } catch {
          if (!disposed && ownsSession()) note(t("cph.importFailed"), "error");
        }
      };
      $<HTMLInputElement>("[data-pool-file]").onchange = importCases;
      $<HTMLButtonElement>("[data-add-case]").onclick = () => {
        if (cases.length >= MAX_CASES) return;
        const added = { ...cph.newCase(), expected: null, enabled: true };
        cases.push(added); persistCases();
        activeCaseId = added.id; caseTab = "input"; paintCases(); // audit #32 QoL: land inside the new case
      };
      // pass #25: Remove lives beside Add (audit) and drops the ACTIVE case
      const removeCaseBtn = host.querySelector<HTMLButtonElement>("[data-remove-case]");
      if (removeCaseBtn) removeCaseBtn.onclick = () => {
        const active = cases.find(x => x.id === activeCaseId);
        if (!active) return;
        cases = cases.filter(x => x !== active);
        // land on the most recently visited survivor, not TC1 (audit #33)
        activeCaseId = caseHistory.find(id => id !== active.id && cases.some(c => c.id === id)) ?? cases[0]?.id ?? "";
        caseTab = activeCaseId ? (caseTabMemory.get(activeCaseId) ?? "input") : "input";
        persistCases(); paintCases();
      };
      const optsT = $<HTMLButtonElement>('[data-action="toggle-cph-options"]');
      const cphBox = $<HTMLDetailsElement>("#tm-cph-options");
      if (optsT && cphBox) optsT.onclick = () => { cphBox.open = !cphBox.open; optsT.setAttribute("aria-expanded", String(cphBox.open)); };
      host.querySelectorAll<HTMLButtonElement>("[data-io-tab]").forEach(b => b.onclick = () => setIoTab(b.dataset.ioTab === "output" ? "output" : "input"));
      const wire = (sel: string, fn: () => void) => { const b = host.querySelector<HTMLButtonElement>(sel); if (b) b.onclick = fn; };
      wire('[data-action="editor-undo"]', () => editor?.runAction("undo"));
      wire('[data-action="editor-redo"]', () => editor?.runAction("redo"));
      wire('[data-action="editor-find"]', () => editor?.runAction("findReplace"));
      wire('[data-action="editor-save"]', () => saved());
      wire('[data-action="save-now"]', () => saved());
      wire('[data-action="open-tools"]', () => openToolsPanel()); // pass #104: the offline tools panel
      host.querySelectorAll<HTMLButtonElement>("[data-run]").forEach(b=>b.onclick=(e)=>{
        // pass #106/#124: Shift+Run or Ctrl+Run is the step-by-step entry (the stdin Run
        // carries the tooltip; Ctrl live-mutates the label — see the listeners below)
        if ((e.shiftKey || e.ctrlKey) && b.dataset.run === "stdin") { void startDebug(); return; }
        void run(b.dataset.run as "all" | "case" | "stdin");
      });
      // pass #124 (He): holding Ctrl live-mutates Run to "Execute step-by-step" — the
      // step affordance becomes discoverable without reading a tooltip. The mutation
      // only lights for languages the debugger actually supports; keyup, blur and the
      // view's own disposal (listeners.abort) restore the original label.
      const dbgLangs = new Set(["cpp", "rust", "go", "pascal", "python"]);
      const runLabel = (on: boolean) => {
        const want = on && dbgLangs.has(cph.cphLangKey(language));
        for (const b of host.querySelectorAll<HTMLButtonElement>('[data-run="stdin"]')) {
          if (want) {
            if (b.dataset.origLabel == null) b.dataset.origLabel = b.innerHTML;
            b.innerHTML = `<span>${esc(t("debug.runStep"))}</span>`;
          } else if (b.dataset.origLabel != null) {
            b.innerHTML = b.dataset.origLabel;
            delete b.dataset.origLabel;
          }
        }
      };
      document.addEventListener("keydown", (e: KeyboardEvent) => { if (e.key === "Control" && !e.repeat) runLabel(true); }, { signal: listeners.signal });
      document.addEventListener("keyup", (e: KeyboardEvent) => { if (e.key === "Control") runLabel(false); }, { signal: listeners.signal });
      window.addEventListener("blur", () => runLabel(false), { signal: listeners.signal });
      host.querySelectorAll<HTMLButtonElement>("[data-debug-step]").forEach(b => b.onclick = () => void debugStep(b.dataset.debugStep as "over" | "into" | "out" | "continue"));
      // pass #130 (He): the slider governs how many engine steps a click (or F10/F11/
      // Shift+F11) advances; the ×N bubble mirrors it and the value persists. Continue
      // always runs to the NEXT stop regardless (forced Rust-side — N continues would
      // silently skip N breakpoints).
      const stepsInput = host.querySelector<HTMLInputElement>("[data-debug-steps]");
      const stepsVal = host.querySelector<HTMLElement>("[data-debug-steps-val]");
      if (stepsInput && stepsVal) {
        stepsInput.oninput = () => {
          const v = Math.max(1, Math.min(20, parseInt(stepsInput.value, 10) || 1));
          stepsVal.textContent = `×${v}`;
          try { localStorage.setItem("delcc-debug-steps", String(v)); } catch { /* private mode */ }
        };
      }
      // pass #125 (He, the stepping-experience pick): the universal debugger keys —
      // F10 over, F11 into, Shift+F11 out, F5 continue — routed to the same handler
      // as the panel buttons, live only while a session is open and not busy. F5's
      // preventDefault is the point: in a session F5 means continue, never reload.
      const stepKeys = (e: KeyboardEvent) => {
        if (!debugging || debugBusy || debugExited) return;
        const kind = e.key === "F10" ? "over" : e.key === "F11" && e.shiftKey ? "out" : e.key === "F11" ? "into" : e.key === "F5" ? "continue" : "";
        if (!kind) return;
        e.preventDefault();
        void debugStep(kind);
      };
      document.addEventListener("keydown", stepKeys, { signal: listeners.signal });
      const debugStopBtn = host.querySelector<HTMLButtonElement>('[data-action="debug-stop"]');
      if (debugStopBtn) debugStopBtn.onclick = () => void stopDebug();
      splitter(); monoGrip(); void mountEditor();
      void cph.detectOnce().catch(()=>[]).then(()=>{ if (!disposed && ownsSession()) { detectDone = true; controls(); } });
    } catch(e) {
      if (!disposed && ownsSession()) { host.innerHTML = errorBox(e) + button("common.retry","retry"); $<HTMLButtonElement>('[data-action="retry"]').onclick = () => void load(); }
    }
  }

  window.addEventListener("beforeunload",e=>{ if (dirty) { saved(); if (dirty) { e.preventDefault(); e.returnValue = ""; } } },{signal:listeners.signal});
  window.addEventListener("pagehide",saved,{signal:listeners.signal});
  let unsubscribeUncertainty = () => {};
  if (noReceiptScope) {
    try { unsubscribeUncertainty = onUnreceiptedSubmissionChange(noReceiptScope, () => { if (!disposed && ownsSession()) void paintPending(); }); }
    catch { /* Initial warning read displays invalid scope/storage failures. */ }
  }
  void load();
  return () => {
    if (disposed) return;
    disposed = true; saved(); unsubscribeUncertainty(); listeners.abort(); statement?.dispose(); editor?.dispose();
    if (debugRequestId) { const requestId = debugRequestId; debugRequestId = null; void cph.debugStop(requestId).catch(() => {}); }
    delete host.dataset.debugShortcuts;
    // F2 (the Gemini audit): a run in flight must be cancelled on disposal — the
    // JobGuard otherwise holds the slot for the full run timeout and every future
    // run/compile/debug errors with "a local run is already in progress".
    if (running && !stopping) void cph.stopRun().catch(() => {});
    // Existing HTTP and bounded native CPH bridges have no cancellation command.
    // Late continuations must not touch a replacement view.
  };
}
