import { api, raw, ApiError, clientVersion, syncClientVersion, type ContestListItem, type ContestProblem } from "../lib/api";
import { recordDownload } from "../lib/updater";
import { serverTimeNow } from "../lib/server-clock";
import * as auth from "../lib/auth";
import { activeId, initProfiles, loadProfiles, saveProfiles, setActiveId, upsertProfile } from "../lib/profiles";
import { googleLogin, GoogleAbort } from "../lib/google";
import { openExternal, updateCheck } from "../lib/transport";
import manifest from "../../package.json";
import { getLocale, t, type DictKey } from "../i18n";
import { applyPreferences, debugFieldsOn, hour12Opt, loadPreferences, read, write, applyIdentity, FOOTER_NOTE_KEY, type Preferences } from "./preferences";
import { button, date, empty, errorBox, errorText, esc, list, loading, text, textBr, sanitizeFooterNote } from "./ui";
import { mdInline as mdInlineRender } from "./md";
import { mountAbout } from "./profile-content";
import { manualMedia } from "./remote-media";
import { wireProfileLinks } from "./profile-links";
import { startAppUpdates } from "../lib/app-updates";
import { cachedAvatar, hydrateAvatars } from "./avatars";
import { logError, logInfo } from "../lib/applog";
import { phIcon, type PhName } from "./phosphor";
import { renderSettings } from "./settings";
import { regexMatchInWorker } from "../lib/regex-probe";
import { wireDebugHover, attachDebug, setDebugGate, releaseDebugPin } from "../lib/debug-tip";
import { openSubmissionStream, type StreamKind } from "../lib/substream";
import { acknowledgePendingSubmissionIntent, listPendingSubmissionIntents, type PendingSubmissionIntent } from "../lib/submission-intents";
import { acknowledgeUnreceiptedSubmission, listUnreceiptedSubmissions, onUnreceiptedSubmissionChange } from "../lib/submission-uncertainty";
import { mountSolve } from "./solve";
import { mountHomework } from "./homework";
import { mountCommunity } from "./community";
import "./tmath.css";

// pass #162 (He: "Truncated? maybe we can make our own tooltip implementation...
// DebugMode would allow me to see way more details"): the native title tooltip
// truncated the payload, so the Debug Mode runs its OWN panel — a floating,
// scrollable, monospace <pre> rendered via textContent (no injection: the JSON is
// data, never markup). The raw server objects ride a WeakMap keyed by element; a
// single delegated hover pair shows/hides/repositions the panel. The toggle gates
// the hover LIVE (no reload), and the payloads attach unconditionally so flipping
// the toggle works on already-rendered views. Sites: the contest rows, the
// workspace (the detail + the participation merged), the problem tabs, the
// scoreboard rows, the case rows, the submissions rows, the problems rows.
// pass #162: the Debug Mode's panel machinery lives in ../lib/debug-tip.ts (the
// WeakMap, the hover pair, the panel). The sites call attachDebug(el, obj);
// the gate is the live toggle (debugFieldsOn).
function zipDebug(scope: ParentNode, selector: string, objects: unknown[]): void {
  scope.querySelectorAll(selector).forEach((el, i) => {
    if (objects[i] !== undefined) attachDebug(el, objects[i]);
  });
}
// pass #157 (wave-11 W11-08): the SESSION-OWNER binding. A refresh save persists to
// the active profile only when the session's bound owner IS that profile; fresh
// logins detach ownership until finish() binds it again. The wave-10 hole: a
// refresh racing the binding (a 401-triggered rotation or the scheduled timer
// during /me) wrote account B's rotated tokens into the still-active profile A.
let boundOwner: string | null = null;
type Route = "contests" | "problems" | "workspace" | "submissions" | "rankings" | "homework" | "share" | "community" | "account" | "settings";
const titles: Record<Route, DictKey> = { contests:"contests.title", problems:"problems.title", workspace:"app.workspace", submissions:"subs.title", rankings:"rankings.title", homework:"homework.title", share:"share.title", community:"community.title", account:"account.title", settings:"settings.title" };
// Official icon mapping — the route→icon pairs are carve-observed from the 1.0.9 client
// (He's 2026-10-29 provenance ruling: the icons themselves are Phosphor, MIT; the mapping
// is carve-observed/RE'd, which nothing prohibits — the judge ships no ToS).
// pass #188 (He, the wave-17 screenshot): the nav limits itself to what Official actually does — Official’s homework entry is the BOOK-OPEN glyph (the carve) and Official has NO community/share sidebar entries; those routes stay wired (the direct hash) but carry no nav entry until Official exposes an entry point of its own (the RE continues).
const navIcons: Record<Route, PhName> = { contests:"squares-four", problems:"code", workspace:"code", submissions:"list-checks", rankings:"trophy", homework:"book-open", share:"share-network", community:"squares-four", account:"user-circle", settings:"gear" };
const routes = Object.keys(titles) as Route[];
const PAGE_SIZE = 20;
const SUBS_FILTERS_KEY = "delcc-subs-filters";
const SUBS_RESULTS = ["QU","W","P","G","J","AC","WA","TLE","MLE","OLE","RTE","CE","IR","IE","AB","PD","SC","D"];
interface SubsFilterPrefs { scope: string; mine: string; user: string; problem: string; result: string; pageSize: string; contestScopes?: Record<string, string>; feed?: string }
const brand = () => `<div class="tm-wordmark">TMATH<span>STUDENT</span></div>`;

// official rating tier table (carve Zg/Qg + carved css --color-*-500 values, pass #19):
// gray <1000, green <1300, blue <1600, purple <1900, orange <2400, red else
const ratingStyle = (r: unknown): string => {
  const n = Number(r);
  const c = Number.isFinite(n) ? n < 1000 ? "#6a7282" : n < 1300 ? "#00c758" : n < 1600 ? "#3080ff" : n < 1900 ? "#ac4bff" : n < 2400 ? "#fe6e00" : "#fb2c36" : "";
  return c ? ` style="color:${c}"` : "";
};
// CF-style Rate display shared by rankings + account (1.501 = 1501)
const fmtRateCol = (v: unknown): string => typeof v === "number" && Number.isFinite(v) ? (v / 1000).toFixed(3) : "—";
// pass #84: compact FUTURE duration for the "Joinable in …" contest tag ("2d 3h", "4h 12m",
// "12m", "45s") — the mirror of ago() for times that have not come yet
const inStr = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ${m % 60}m`;
  return `${Math.floor(h / 24)}d ${h % 24}h`;
};
// official KE avatar: gravatar image layed over the letter initial, hidden on error (carve @858797).
// Delivery rule (research/gravatar-investigation-2026-10-25.md, live-verified): the server
// ships gravatar_hash ONLY on the owner's own /me, and only when that account's email is
// Gravatar-registered — every other view returns null. OTHER users' avatars come from the
// public server-rendered site instead (avatars.ts): the same hashes any browser receives.
const avatarImg = (h: string, size: number): string => manualMedia() ? "" : `<img class="tm-avatar-img" src="https://www.gravatar.com/avatar/${h}?s=${size * 2}&d=404&r=g" alt="" width="${size}" height="${size}" referrerpolicy="no-referrer" decoding="async">`;
const avatarHtml = (name: string, hash: unknown, size: number): string => {
  const h = typeof hash === "string" && /^[a-f0-9]{32,64}$/i.test(hash.trim()) ? hash.trim().toLowerCase() : "";
  return `<span class="tm-avatar" aria-hidden="true">${esc(name.slice(0, 1).toLocaleUpperCase("vi-VN"))}${h ? avatarImg(h, size) : ""}</span>`;
};

const themeLabel = (v: string) => t(v === "dark" ? "settings.dark" : v === "light" ? "settings.light" : "settings.system");
const verdicts = new Map<string, DictKey>([
  ["AC", "subs.AC"], ["WA", "subs.WA"], ["TLE", "subs.TLE"], ["RE", "subs.RE"], ["RTE", "subs.RE"],
  ["MLE", "subs.MLE"], ["OLE", "subs.OLE"], ["IR", "subs.IR"], ["CE", "subs.CE"],
  ["IE", "subs.IE"], ["SC", "subs.SC"], ["AB", "subs.AB"],
]);
function verdictPill(code: unknown, terminal: boolean, testcase?: number): string {
  const raw = String(code ?? "");
  const label = terminal ? text(verdicts.get(raw) ?? "subs.graded")
    : testcase && Number.isSafeInteger(testcase) && testcase > 0 ? `Test #${testcase}` : text("subs.queued");
  return `<span class="tm-result-pill ${!terminal ? "pending" : raw === "AC" ? "ok" : "bad"}" title="${esc(raw)}">${label}</span>`;
}
const themeIconSvg = (v: string): string => v === "dark"
  ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`
  : v === "system"
    ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8"/><path d="M12 17v4"/></svg>`
    : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`;
const themeCheckSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>`;
const themeChevronSvg = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;
const themeTrigger = (v: string): string => `${themeIconSvg(v)}<span>${esc(themeLabel(v))}</span>${themeChevronSvg}`;

// pass #52 — official submission-row glyphs (carve S_: collapsed = eye, expanded = chevron-up, 18px)
const eyeSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.06 12.35a1 1 0 0 1 0-.7 10.5 10.5 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.5 10.5 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/></svg>`;
const chevronUpSvg = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>`;
const caseChevronSvg = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>`;

// official language display names (carve l_/U_: PY3 → "Python 3", CPPNN → "C++NN")
const langName = (value: unknown): string => {
  const k = String(value ?? "");
  if (!k) return "—";
  if (/^CPP/.test(k)) return `C++${k.slice(3)}`;
  return ({ PY3: "Python 3", PY2: "Python 2", PYPY3: "PyPy 3", JAVA8: "Java 8", MONOCS: "C#", PAS: "Pascal", TEXT: "Text" } as Record<string, string>)[k] ?? k;
};

// C++ source highlighting for the source page (carve h_: CPP* languages get tokens).
// esc-FIRST doctrine: every token's text passes esc() on emission; the only tags in the
// output are our own <span class="tok-*">. Deliberately small: comments, strings/chars,
// preprocessor lines, numbers, a keyword set — a wrong guess just colors plain text.
const CPP_KEYWORDS = new Set(["alignas","alignof","and","asm","auto","bool","break","case","catch","char","class","const","consteval","constexpr","constinit","const_cast","continue","decltype","default","delete","do","double","dynamic_cast","else","enum","explicit","export","extern","false","float","for","friend","goto","if","inline","int","long","mutable","namespace","new","noexcept","not","nullptr","operator","or","private","protected","public","register","reinterpret_cast","requires","return","short","signed","sizeof","static","static_assert","static_cast","struct","switch","template","this","thread_local","throw","true","try","typedef","typeid","typename","union","unsigned","using","virtual","void","volatile","wchar_t","while","std","cout","cin","cerr","endl","vector","string","pair","map","set"]);
const cppHighlight = (src: string): string => {
  let out = "";
  let i = 0;
  const push = (cls: string, text: string): void => { out += cls ? `<span class="tok-${cls}">${esc(text)}</span>` : esc(text); };
  while (i < src.length) {
    const ch = src[i]!;
    if (ch === "/" && src[i + 1] === "/") {
      const end = src.indexOf("\n", i); const at = end < 0 ? src.length : end;
      push("comment", src.slice(i, at)); i = at; continue;
    }
    if (ch === "/" && src[i + 1] === "*") {
      const j = src.indexOf("*/", i + 2); const at = j < 0 ? src.length : j + 2;
      push("comment", src.slice(i, at)); i = at; continue;
    }
    if (ch === '"' || ch === "'") {
      let j = i + 1;
      while (j < src.length && src[j] !== ch) { if (src[j] === "\\") j++; j++; }
      j = Math.min(j + 1, src.length);
      push("string", src.slice(i, j)); i = j; continue;
    }
    if (ch === "#" && (i === 0 || src[i - 1] === "\n")) {
      const end = src.indexOf("\n", i); const at = end < 0 ? src.length : end;
      push("pre", src.slice(i, at)); i = at; continue;
    }
    if (ch >= "0" && ch <= "9") {
      let j = i;
      while (j < src.length && /[0-9a-fA-FxX.uUlLeE+-]/.test(src[j]!) && !(src[j] === "+" && !/[eE]/.test(src[j - 1] ?? "")) && !(src[j] === "-" && !/[eE]/.test(src[j - 1] ?? ""))) j++;
      push("num", src.slice(i, j)); i = j; continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let j = i;
      while (j < src.length && /\w/.test(src[j]!)) j++;
      const word = src.slice(i, j);
      push(CPP_KEYWORDS.has(word) ? "kw" : "", word); i = j; continue;
    }
    out += esc(ch); i++;
  }
  return out;
};
// official Popover+RadioGroup anatomy ported to a native details popover; check rides the selected value
const themeMenuHtml = (current: string): string =>
  `<details class="tm-menu tm-theme-menu-root"><summary class="theme-select" aria-label="${text("app.theme")}: ${esc(themeLabel(current))}" title="${text("app.theme")}">${themeTrigger(current)}</summary><div class="theme-menu">${["light", "dark", "system"].map(v => `<button type="button" class="theme-option" data-theme-choice="${v}">${themeIconSvg(v)}<span>${esc(themeLabel(v))}</span><span class="theme-check"${v === current ? "" : " hidden"}>${themeCheckSvg}</span></button>`).join("")}</div></details>`;

/** Independent shell: existing baseplate/WIP DOM and event handlers are never mounted. */
// pass #57 — He's min(rate_limit, device) sweep budget as an AIMD controller shared by
// every sweep loop (problems index, own-submissions walk, rankings). One global budget,
// because the loops run concurrently: each clean stretch grows the in-flight cap by one,
// any 429 halves it, so the equilibrium is the highest rate the server actually serves —
// no wasted retries above it, and a strained device never grows past its own capacity
// (hardwareConcurrency floor), where its own throughput becomes the binding limit.
class SweepPacer {
  private static readonly MIN = 2;
  private static readonly MAX = Math.min(16, Math.max(4, (navigator.hardwareConcurrency || 4) * 2));
  private limit = Math.min(6, SweepPacer.MAX);
  private inFlight = 0;
  private clean = 0;
  private last429 = 0;
  private readonly waiters: (() => void)[] = [];
  get cap(): number { return SweepPacer.MAX; }
  async acquire(): Promise<void> {
    while (this.inFlight >= this.limit) await new Promise<void>(r => this.waiters.push(r));
    this.inFlight++;
  }
  release(hit429: boolean): void {
    this.inFlight = Math.max(0, this.inFlight - 1);
    if (hit429) {
      this.limit = Math.max(SweepPacer.MIN, Math.floor(this.limit / 2));
      this.clean = 0;
      this.last429 = Date.now();
    } else if (++this.clean >= this.limit && Date.now() - this.last429 > 3000 && this.limit < SweepPacer.MAX) {
      this.limit++;
      this.clean = 0;
    }
    while (this.inFlight < this.limit && this.waiters.length) this.waiters.shift()!();
  }
}

export class TmathApp {
  private prefs: Preferences = loadPreferences();
  private user: any = null;
  private route: Route = "contests";
  private generation = 0;
  private disposeView: (() => void) | null = null;
  private oauth: AbortController | null = null;
  private contest: ContestListItem | null = null;
  private historySelection: { session: number; contest: ContestListItem } | null = null;
  private examCollapsed = false;
  private part: number | null = null;
  // pass #58: one-shot notice painted on the contests view after an automatic
  // Contest-View exit (timer over / left via another process)
  private autoLeftNotice: "endedAuto" | "leftAuto" | null = null;
  private collapsed = read("delcc-tmath-sidebar") === "collapsed";
  private sessionReady = false;
  private stopped = false;
  private serverClockTicker: number | null = null;
  // pass #165 (wave-12 W12-L3): the case rows' raw objects, keyed by submission id —
  // the single shared field let two concurrently-expanded details race (the second
  // open poisoned the first's payloads on re-attach). Bounded, drop-oldest.
  private caseLeavesBySub = new Map<number, any[]>();
  private static readonly CASE_LEAVES_CAP = 32;
  // pass #162: the Debug Mode hover wiring + the live gate (the toggle flips without a reload)


  // informational update notice (honest-client: tells, never forces)
  private versionNotice: { client: string; required: string } | null = null;
  private bannerDismissed = false;
  private updateState: "unknown" | "ok" | "stale" = "unknown"; // pass #134: the footnote dot
  private updateChecked = false;
  private stopAppUpdates: (() => void) | null = null;
  // pass #141 (wave-8 W8-L09): the F11 handler is an instance field so destroy() can
  // remove it — the boot path used to add an anonymous capture listener that survived
  // destroy(), so every remount (bootTmath re-entry) stacked one more toggle per press.
  private f11Key = (e: KeyboardEvent): void => {
    if (e.key !== "F11") return;
    // The live solve debugger owns F11/Shift+F11, including while a step is busy.
    if (this.host.querySelector('[data-debug-shortcuts="true"]')) { e.preventDefault(); return; }
    e.preventDefault();
    void (async () => {
      try {
        const { shellInvoke } = await import("../lib/transport");
        const inv = await shellInvoke();
        if (inv) { await inv("toggle_fullscreen", {}); return; }
      } catch { /* fall through to the browser path */ }
      if (document.fullscreenElement) { void document.exitFullscreen().catch(() => {}); }
      else { void document.documentElement.requestFullscreen().catch(() => {}); }
    })();
  };
  private hashChange = () => void this.render();
  private themeChange = () => { if (this.prefs.theme === "system") applyPreferences(this.prefs); };
  private media = matchMedia("(prefers-color-scheme: dark)");
  constructor(private host: HTMLElement) {}

  async start(): Promise<void> {
    document.body.dataset.persona = "tmath";
    document.title = "delcc · TMATH";
    document.getElementById("sig")!.hidden = true;
    document.getElementById("updateBanner")!.hidden = true;
    applyPreferences(this.prefs);
    void applyIdentity(); // pass #106: the customized window title/icon ride every launch
    this.media.addEventListener("change", this.themeChange);
    window.addEventListener("hashchange", this.hashChange);
    // pass #78: idempotent — main.ts boot already ran these before bootTmath; kept here
    // so a direct start() can never read a store the probe hasn't settled.
    await auth.initAuthStore();
    await initProfiles();
    if (this.stopped) return;
    const profile = loadProfiles().find(p => p.id === activeId());
    // pass #63: boot trace — every resume decision lands in the Settings log, so a
    // failed auto-login is REPORTABLE instead of a mystery (He's regression reports).
    logInfo(`boot: active profile=${profile?.username ?? "none"} locked=${String(profile?.locked ?? false)} needsReauth=${String(profile?.needsReauth ?? false)}`);
    if (profile?.locked || profile?.needsReauth) auth.seed(null);
    // pass #127 (a friend's suggestion via He): F11 toggles the window fullscreen —
    // the shell answers Rust-side (the window API needs no capability grant), and
    // plain-browser dev falls back to the document fullscreen API. Capture phase so no
    // view can swallow it. #141: the handler is the instance field this.f11Key —
    // destroy() removes it, so remounts no longer stack anonymous listeners.
    document.addEventListener("keydown", this.f11Key, true);
    // pass #162: the Debug Mode hover + the live gate
    setDebugGate(() => debugFieldsOn());
    wireDebugHover();
    auth.onTokenChange(token => {
      // pass #60-#63: this listener REPLACED the baseplate one (onTokenChange is a
      // single slot). The tmath shell has no profile switcher — the active unlocked
      // slot IS whoever holds the live session, so every REFRESH landing persists to
      // it and clears needsReauth (a refresh landing IS the recovery; a logout lands
      // null and intentionally empties the slot's token).
      // pass #142 (wave-8 W8-05): FRESH saves are skipped — a fresh login's token
      // belongs to NO profile until finish() binds the identity (and never lands in a
      // locked profile at all). The old shape persisted every landing, so unlocking
      // profile A and then logging in as account B wrote B's token into A — and an
      // identify() failure left it there. Refresh rotations of an already-bound
      // session keep landing exactly as before.
      if (token && auth.currentSaveKind() === "fresh") { boundOwner = null; return; }
      // pass #157 (wave-11 W11-08): a REFRESH persists only for the session's BOUND
      // owner — ownership is absent during fresh authentication (the detach above)
      // until finish() binds it, so a refresh racing the binding can no longer write
      // account B's rotated tokens into the still-active profile A.
      if (token && auth.currentSaveKind() === "refresh" && boundOwner !== activeId()) return;
      const profiles = loadProfiles();
      const p = profiles.find(x => x.id === activeId());
      let persisted: Promise<boolean> | undefined;
      if (p && (!p.locked || !token)) { p.token = token; p.needsReauth = false; persisted = saveProfiles(profiles); }
      if (!token) boundOwner = null;
      if (!token && this.sessionReady && !this.stopped) {
        this.user = null; this.contest = null; this.part = null;
        this.historySelection = null; this.examCollapsed = false;
        // pass #120: the problems index belongs to the just-logged-out account — drop
        // it here (the render-time owner guard would catch it too; say it where it happens)
        this.dropProblemsIndex();
        void this.render();
      }
      return persisted;
    });
    const hadToken = !!auth.getToken();
    logInfo(`boot: stored session=${String(hadToken)}`);
    this.host.innerHTML = `<main class="tm-welcome">${brand()}<h1>${text("auth.prepare")}</h1><p role="status">${text("auth.restore")}</p></main>`;
    // Session restore is independent of the informational version lookup.
    void (async () => {
      try {
        const feed = await api.release("windows-x64");
        // pass #123 (attack-surface P3): the manifest is already in hand — one fetch
        // per boot, not two identical GETs back-to-back.
        await syncClientVersion("windows-x64", feed);
        if (this.stopped) return;
        // Only trips when the masqueraded X-Client-Version disagrees with what
        // the server requires — delcc's own package version is irrelevant here.
        const required = (feed as { required_version?: string } | null)?.required_version ?? "";
        const presented = clientVersion();
        this.versionNotice = required && presented !== required ? { client: presented, required } : null;
        if (this.versionNotice) void this.render();
      } catch { /* feed unreachable — no evidence, no banner */ }
    })();
    if (hadToken) {
      // transient refresh failures keep credentials (F10) — the stored access token
      // may still be live, so identify() gets the final say on this boot.
      try { await auth.silentRefresh(); logInfo("boot: session refresh ok"); }
      catch (e) { logError(`boot: session refresh failed — credentials retained (${e instanceof Error ? e.message : String(e)})`); }
      if (this.stopped) return;
      if (auth.accessToken()) { try { await this.identify(); logInfo(`boot: identity=${String(this.user?.username ?? "unknown")}`); } catch { /* Render a recoverable error on the first authenticated read. */ } }
    }
    if (this.stopped) return;
    // F12 reworked (pass #63): the tmath shell has no profile switcher — the active
    // unlocked slot IS the live session. A mismatched identity is a REBIND (canonical
    // username + token + flag cleared, slot made active), never a punishment: the old
    // punish path kept re-arming needsReauth and killing auto-login whenever the
    // slot's name lagged the account actually signed in (He's burner/main switching).
    // A fresh account with no profile at all gets one here.
    if (this.user) {
      const live = String(this.user.username ?? "").toLowerCase();
      if (live) {
        const profiles = loadProfiles();
        let p = profiles.find(x => x.id === activeId()) ?? profiles.find(x => (x.username || "").toLowerCase() === live && !x.locked);
        if (!p) p = { id: "p-" + Date.now().toString(36), username: String(this.user.username), locked: false, lockHash: null, savedPwEnc: null, needsReauth: false, token: null };
        if ((p.username || "").toLowerCase() !== live || !p.token) {
          p.username = String(this.user.username); p.token = auth.getToken(); p.needsReauth = false;
          saveProfiles(upsertProfile(profiles, p));
          setActiveId(p.id);
          logInfo(`boot: session bound to profile ${p.username}`);
        }
        // pass #163 (wave-12 W12-07): bind the session owner on EVERY resumed boot, not
        // just the mismatch rebind above. W11-08's guard (370) drops a refresh save unless
        // boundOwner === activeId(); finish() (704) binds it for fresh logins, but the
        // boot-resume path never did — so a relaunch left boundOwner null and every refresh
        // rotation was dropped from the profile store, accumulating stale DPAPI tokens.
        // p.id IS activeId() here (found by activeId, or setActiveId above), so subsequent
        // rotations persist again. identify() already confirmed the live identity, so this
        // binds the CORRECT owner — the W11-08 contamination hole stays closed.
        boundOwner = p.id;
      }
    }
    this.sessionReady = true;
    await this.render();
    if (this.stopped) return;
    // pass #63 (Official behavior, He): a live participation lands back in Contest View.
    void this.syncContestState();
    // pass #134 (He): the footnote update dot — one boot-time check, the shell is up.
    void this.checkUpdates();
    this.stopAppUpdates ??= startAppUpdates();
  }

  destroy(): void {
    this.stopAppUpdates?.();
    this.stopAppUpdates = null;
    this.stopped = true; this.generation++; this.disposeView?.(); this.oauth?.abort();
    if (this.serverClockTicker != null) window.clearInterval(this.serverClockTicker);
    this.serverClockTicker = null;
    window.removeEventListener("hashchange", this.hashChange);
    document.removeEventListener("keydown", this.f11Key, true); // pass #141 (W8-L09): remounts stop stacking
    this.media.removeEventListener("change", this.themeChange);
    auth.onTokenChange(() => {});
  }

  // pass #63 (Official behavior, He): on boot, a LIVE participation lands back in
  // Contest View. /current-contest returns null (200) when not in one; a joined
  // contest comes back as a FLAT contest object (live probe 2026-10-28: {key, name,
  // start_time, end_time, is_in_contest, …} — no participation_id, the workspace
  // fetch fills it). Only the default contests landing is redirected — an explicit
  // route at boot is never yanked.
  private async syncContestState(): Promise<void> {
    try {
      const token = auth.accessToken();
      if (!token) return;
      const session = auth.sessionVersion();
      const previous = this.contest;
      const cur = await api.currentContest(token);
      if (this.stopped || session !== auth.sessionVersion() || this.contest !== previous) return;
      const c = cur && typeof cur === "object" && !Array.isArray(cur) ? cur as { key?: unknown; participation_id?: unknown } : null;
      const key = typeof c?.key === "string" && c.key ? c.key : "";
      if (!key) { logInfo("boot: contest state → none"); return; }
      this.contest = { ...(cur as unknown as ContestListItem), key };
      const pid = Number(c?.participation_id ?? NaN);
      this.part = Number.isSafeInteger(pid) && pid > 0 ? pid : null;
      logInfo(`boot: contest state → ${key} (workspace)`);
      if (this.route === "contests") this.go("workspace", { contest: key });
    } catch { /* offline or not resolvable — the contests list stays */ }
  }

  private async identify(): Promise<void> {
    const session = auth.sessionVersion();
    const token = auth.accessToken();
    if (!token) return;
    // /bootstrap (contract-documented, JWT) carries an OPTIONAL user object — the cold-boot
    // session payload the official Rust almost certainly reads its gravatarHash from.
    const [meR, bsR] = await Promise.allSettled([api.me(token), raw("/bootstrap", { token })]);
    if (session !== auth.sessionVersion() || !auth.accessToken() || this.stopped) return;
    const me: any = meR.status === "fulfilled" ? meR.value : null;
    const bs: any = bsR.status === "fulfilled" ? bsR.value : null;
    // merge, don't replace: /me is UNTYPED in the contract — unwrap every wrapper the
    // official client's serde table implies (user/profile/data) and keep top-level
    // extras (a session gravatar must survive into this.user; carve: session gravatarHash).
    // TOP-LEVEL WINS (audit: @delete's avatar never rendered — the old spread let a
    // nested wrapper that lacks gravatar_hash override the flattened /me fields).
    const merged = me ? { ...(me.user ?? me.profile ?? me.data ?? {}), ...me } : {};
    const bsUser = bs?.user ?? bs?.profile ?? null;
    this.user = (me || bsUser) ? { ...merged, ...(bsUser ?? {}) } : null;
    // own-avatar fallback: when /me ships no hash, pull our own PUBLIC profile page
    // (same bytes the site shows everyone) so the topbar still gets an avatar
    const uname = String(this.user?.username ?? "");
    if (uname && !(this.user?.gravatarHash ?? this.user?.gravatar_hash)) {
      void hydrateAvatars([uname]).then(() => {
        if (session !== auth.sessionVersion() || this.user?.username !== uname || this.stopped) return;
        const h = cachedAvatar(uname);
        const av = document.querySelector(".tm-topbar-account .tm-avatar");
        if (!h || !av || av.querySelector("img")) return;
        av.insertAdjacentHTML("beforeend", avatarImg(h, 34));
        const img = av.querySelector("img");
        if (img) img.onerror = () => img.remove();
      }).catch(() => { /* letter stays */ });
    }
  }

  private go(route: Route, params: Record<string, string> = {}): void {
    if (route === "submissions") this.dropProblemsIndex();
    const q = new URLSearchParams(params).toString();
    const hash = `#/${route}${q ? `?${q}` : ""}`;
    if (location.hash === hash) void this.render(); else location.hash = hash;
  }

  private currentRoute(): URLSearchParams {
    const [page, query] = location.hash.replace(/^#\/?/, "").split("?");
    this.route = routes.includes(page as Route) ? page as Route : "contests";
    return new URLSearchParams(query);
  }

  private async render(): Promise<void> {
    if (this.stopped) return;
    if (this.problemsSweep && !this.problemsIndex?.complete) this.dropProblemsIndex();
    const gen = ++this.generation;
    this.disposeView?.(); this.disposeView = null; this.oauth?.abort(); this.oauth = null;
    const params = this.currentRoute();
    const route = this.route;
    if (!auth.accessToken() && route !== "settings") { this.login(); return; }
    this.shell();
    const content = this.host.querySelector<HTMLElement>("#tm-content")!;
    const alive = () => gen === this.generation && !this.stopped;
    if (route === "settings") {
      this.disposeView = renderSettings(content, this.prefs, (localeChanged: boolean) => { if (localeChanged) void this.render(); }); return;
    }
    content.innerHTML = loading("app.loadingPage");
    try {
      switch (route) {
        case "contests": await this.contests(content, params, alive); break;
        case "problems":
          if (params.get("code")) this.solve(content, params.get("code")!, null);
          else await this.problems(content, params, alive);
          break;
        case "workspace": await this.workspace(content, params, alive); break;
        case "submissions": await this.submissions(content, params, alive); break;
        case "rankings": await this.rankings(content, alive); break;
        case "homework": this.homework(content, params); break;
        case "share": case "community": this.community(content, params); break;
        case "account": await this.account(content, alive); break;
      }
      if (!alive()) return;
      // every page's hero Refresh button (audit: it rendered but was never wired)
      const refresh = content.querySelector<HTMLButtonElement>('[data-action="refresh"]');
      // pass #120: on Problems the hero Refresh must actually refresh — the index IS
      // the page's cache, so it is dropped and re-scanned, never re-rendered stale
      if (refresh) refresh.onclick = () => { if (alive()) { if (this.route === "problems") this.dropProblemsIndex(); void this.render(); } };
      // GitHub fast-travel (sidebar footer + settings)
      this.host.querySelectorAll<HTMLButtonElement>('[data-action="open-github"]').forEach(b => b.onclick = () => void openExternal("https://github.com/afalseskybroken/delcc"));
    } catch (error) {
      logError(`view ${this.route}: ${error instanceof Error ? error.message : String(error)}`);
      if (!alive()) return;
      content.innerHTML = errorBox(error) + button("common.retry", "retry");
      content.querySelector<HTMLButtonElement>("button")!.onclick = () => void this.render();
    }
  }

  private shell(): void {
    const loggedIn = !!auth.accessToken();
    const nav = (r: Route) => `<button type="button" data-route="${r}" class="${this.route === r ? "tm-current" : ""}" title="${text(titles[r])}" aria-label="${text(titles[r])}"${this.route === r ? ' aria-current="page"' : ""}>${phIcon(navIcons[r], 20)}<span>${text(titles[r])}</span></button>`;
    const displayName = this.user?.display_name ?? this.user?.username ?? "?";
    releaseDebugPin(); // SW-G2: the view replacement releases a pin whose owner left the DOM
    this.host.innerHTML = `<div class="tm-shell${this.collapsed ? " collapsed" : ""}">
      <a class="tm-skip" href="#tm-content">${text("app.skip")}</a>
      <aside class="tm-sidebar"><div class="tm-sidebar-header">${brand()}<button type="button" class="tm-sidebar-toggle" data-action="collapse" aria-controls="tm-navigation" aria-expanded="${!this.collapsed}" aria-label="${text(this.collapsed ? "app.expandSidebar" : "app.collapseSidebar")}">${phIcon("sidebar-simple", 22)}</button></div><div class="tm-nav-label">${text("app.navigation")}</div><nav class="tm-nav" id="tm-navigation">${loggedIn ? (this.contest ? nav("workspace") + nav("homework") : nav("contests") + nav("homework") + nav("problems")) + nav("submissions") + nav("rankings") + nav("account") : ""}${nav("settings")}</nav><div class="tm-sidebar-footer"><button type="button" class="tm-connection" data-update-dot data-state="unknown" aria-label="${text("app.updateUnknown")}" title="${text("app.updateUnknown")}"><span data-update-text>${text("app.updateUnknown")}</span></button><div class="tm-fine" data-footnote-fine>${sanitizeFooterNote(read(FOOTER_NOTE_KEY)) || `independent · ${esc(manifest.version)}`}</div>${loggedIn ? "" : button("auth.login","login")}</div></aside>
      <div class="tm-main"><header class="tm-topbar"><div class="tm-topbar-page"><span class="tm-topbar-page-icon" aria-hidden="true">${phIcon(navIcons[this.route] ?? "user-circle", 22)}</span><div class="tm-topbar-page-copy"><span class="tm-topbar-eyebrow">TMATH / STUDENT</span><strong class="tm-topbar-title">${text(titles[this.route])}</strong></div></div><div class="tm-topbar-actions"><div class="tm-server-clock" role="timer" aria-live="off" aria-label="${text("app.serverClock")}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg><time data-server-clock>—</time></div>${themeMenuHtml(this.prefs.theme)}${loggedIn ? `<button type="button" class="tm-topbar-account" aria-label="${esc(displayName)}" data-route="account">${avatarHtml(displayName, this.user?.gravatarHash ?? this.user?.gravatar_hash ?? cachedAvatar(String(this.user?.username ?? "")), 34)}<span class="tm-topbar-account-name"${ratingStyle(this.user?.rating)}>${esc(displayName)}</span></button><button type="button" class="tm-topbar-logout" data-action="logout" aria-label="${text("app.topbar.logout")}" title="${text("app.topbar.logout")}">${phIcon("sign-out", 18, "regular")}<span>${text("app.topbar.logout")}</span></button>` : button("auth.login","login")}</div></header>${loggedIn ? "" : `<p id="tm-logout-status" role="status" hidden></p>`}${this.versionNotice && !this.bannerDismissed ? this.bannerHtml() : ""}<main class="tm-content" id="tm-content" tabindex="-1"></main></div></div>`;
    this.host.querySelector<HTMLAnchorElement>(".tm-skip")!.onclick = event => {
      event.preventDefault();
      const main = this.host.querySelector<HTMLElement>("#tm-content")!;
      main.focus(); main.scrollIntoView({ block: "start" });
    };
    this.host.querySelectorAll<HTMLElement>("[data-route]").forEach(b => b.onclick = () => this.go(b.dataset.route as Route, b.dataset.route === "workspace" && this.contest ? {contest:this.contest.key} : {}));
    this.host.querySelector<HTMLButtonElement>('[data-action="collapse"]')!.onclick = () => {
      this.collapsed = !this.collapsed; write("delcc-tmath-sidebar", this.collapsed ? "collapsed" : "expanded");
      this.host.querySelector(".tm-shell")!.classList.toggle("collapsed", this.collapsed);
      const b = this.host.querySelector('[data-action="collapse"]')!;
      b.setAttribute("aria-expanded", String(!this.collapsed));
      b.setAttribute("aria-label", t(this.collapsed ? "app.expandSidebar" : "app.collapseSidebar"));
    };
    const logout = this.host.querySelector<HTMLButtonElement>('[data-action="logout"]');
    if (logout) logout.onclick = async () => {
      logout.disabled = true;
      let notice: DictKey = "auth.revocationUnknown";
      const clearing = auth.logout(state => {
        notice = state === "confirmed" ? "auth.revoked" : state === "offline" ? "auth.revocationOffline" : "auth.revocationUnknown";
      });
      const session = auth.sessionVersion();
      const cleared = await clearing.catch(() => false);
      if (this.stopped || session !== auth.sessionVersion() || auth.accessToken()) return;
      const message = this.host.querySelector<HTMLElement>("#tm-logout-status");
      if (message) {
        message.hidden = false;
        message.textContent = t(notice) + (cleared ? "" : " " + t("auth.clearFailed"));
      }
    };
    this.host.querySelectorAll<HTMLButtonElement>('[data-action="login"]').forEach(b => b.onclick = () => this.go("contests"));
    this.wireThemeMenus(this.host);
    this.host.querySelectorAll<HTMLImageElement>(".tm-avatar-img").forEach(img => img.onerror = () => img.remove());
    this.bindBanner();
    this.paintUpdateDot();
    this.paintServerClock();
    if (this.serverClockTicker == null && !this.stopped) {
      this.serverClockTicker = window.setInterval(() => this.paintServerClock(), 1000);
    }
  }

  private paintServerClock(): void {
    if (this.stopped) return;
    const clock = this.host.querySelector<HTMLTimeElement>("[data-server-clock]");
    if (!clock) return;
    const options = { timeZone: "Asia/Ho_Chi_Minh", ...hour12Opt(this.prefs.timeFormat) };
    const formatter = new Intl.DateTimeFormat(getLocale(), { ...options, hour: "2-digit", minute: "2-digit", second: "2-digit" });
    clock.classList.toggle("tm-server-clock-hour12", formatter.resolvedOptions().hour12 === true);
    const now = serverTimeNow();
    if (now == null) {
      clock.textContent = "—";
      clock.removeAttribute("datetime");
      clock.title = t("app.serverClockUnavailable");
      clock.setAttribute("aria-label", clock.title);
      return;
    }
    clock.textContent = formatter.format(now);
    clock.dateTime = new Date(now).toISOString();
    clock.title = t("app.serverClockTip", { date: new Intl.DateTimeFormat(getLocale(), { ...options, dateStyle: "medium", timeStyle: "medium" }).format(now) });
    clock.setAttribute("aria-label", clock.title);
  }

  private canViewEndedRankings(contest: ContestListItem): boolean {
    const end = typeof contest.end_time === "string" ? Date.parse(contest.end_time) : NaN;
    return Number.isFinite(end) && end < Date.now() && contest.can_view_ended_leaderboard === true;
  }

  private endedRankingsMessage(host: HTMLElement, back: Record<string, string>, error?: unknown): void {
    host.innerHTML = (error === undefined ? empty("rankings.endedUnavailable") : errorBox(error) + button("common.retry", "retry")) + button("rankings.backContests", "back-contests");
    host.querySelector<HTMLButtonElement>('[data-action="back-contests"]')!.onclick = () => this.go("contests", back);
    const retry = host.querySelector<HTMLButtonElement>('[data-action="retry"]');
    if (retry) retry.onclick = () => void this.render();
  }

  // pass #134 (He: the footnote update dot, visible even with the tools panel minimized):
  // ONE check per boot against delcc's own GitHub releases (the honest source — the
  // judge's client-releases feed is the version SHIM's input and can never say "a newer
  // delcc exists"). States: ok (green) / stale (red — the dot opens the releases page) /
  // unknown (neutral: offline, rate-limited, a malformed feed, or an unparseable tag —
  // no evidence, no claim; #141 made the shell send null for malformed metadata so a
  // broken feed can no longer read as "up to date"). Re-renders stamp the cached state;
  // the fetch itself never re-runs.
  private async checkUpdates(): Promise<void> {
    if (this.updateChecked) return;
    this.updateChecked = true;
    try {
      const raw = await updateCheck();
      if (!raw) { // browser-dev: no bridge, no evidence — neutral dot, no claim
        this.updateState = "unknown";
      } else {
        const parsed = JSON.parse(raw) as { update_available?: boolean | null };
        // pass #141 (wave-8 W8-L04): tri-state — the shell sends null when the release
        // metadata was missing/unparseable. That is NO EVIDENCE (the neutral dot), not
        // "up to date"; only an explicit false claims a current install.
        this.updateState = parsed.update_available === true ? "stale" : parsed.update_available === false ? "ok" : "unknown";
        logInfo(`update check: ${this.updateState === "stale" ? "a newer release exists" : this.updateState === "ok" ? "up to date" : "malformed metadata — no claim"}`);
      }
    } catch (e) {
      this.updateState = "unknown";
      logInfo(`update check unavailable: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (!this.stopped) this.paintUpdateDot();
  }
  private paintUpdateDot(): void {
    const dot = this.host.querySelector<HTMLButtonElement>("[data-update-dot]");
    if (!dot) return;
    dot.dataset.state = this.updateState;
    const key = this.updateState === "ok" ? "app.upToDate" : this.updateState === "stale" ? "app.updateAvailable" : "app.updateUnknown";
    const label = t(key);
    dot.title = label;
    dot.setAttribute("aria-label", label);
    const span = dot.querySelector<HTMLElement>("[data-update-text]");
    if (span) span.textContent = label;
    dot.onclick = this.updateState === "stale"
      ? () => void openExternal("https://github.com/afalseskybroken/delcc/releases")
      : null;
  }

  // informational server-version banner — internal to the persona, never the leaked baseplate strip
  private bannerHtml(): string {
    const n = this.versionNotice!;
    return `<div class="tm-banner-wrap"><section class="tm-update-banner" role="status"><div class="tm-update-copy"><b>${text("update.bannerTitle")}</b><p>${text("update.bannerDesc", { client: n.client, required: n.required })}</p></div><div class="tm-banner-actions"><button type="button" class="tm-button" data-action="open-installer">${text("update.open")}</button><button type="button" class="tm-button ghost" data-action="dismiss-banner">${text("update.dismiss")}</button></div></section></div>`;
  }

  private pageTitle(eyebrow: string, title: string, desc: string, refresh: string): string {
    return `<div class="tm-page-title"><div><div class="tm-eyebrow">${text(eyebrow as "contests.eyebrow")}</div><h1>${text(title as "contests.title")}</h1><p class="tm-muted">${text(desc as "contests.desc")}</p></div><button type="button" class="tm-button" data-action="refresh">${text(refresh as "contests.refresh")}</button></div>`;
  }

  private bindBanner(): void {
    const refresh = this.host.querySelector<HTMLButtonElement>('[data-action="refresh"]');
    if (refresh) refresh.onclick = () => void this.render();
    const installer = this.host.querySelector<HTMLButtonElement>('[data-action="open-installer"]');
    if (installer) installer.onclick = async () => {
      installer.disabled = true;
      try {
        const m = await api.release("windows-x64");
        if (m && "installer_url" in m && m.installer_url) { await openExternal(m.installer_url); void recordDownload(m.platform, m.release_id); }
      } catch { /* feed unreachable — the banner stays informational */ } finally { installer.disabled = false; }
    };
    const dismiss = this.host.querySelector<HTMLButtonElement>('[data-action="dismiss-banner"]');
    if (dismiss) dismiss.onclick = () => { this.bannerDismissed = true; void this.render(); };
  }

  private login(): void {
    this.host.innerHTML = `<main class="tm-login-page"><section class="tm-login-brand"><div class="tm-intro-copy">
      <div class="tm-intro-identity"><strong>delcc</strong><span>· ${text("app.independent")}</span></div>
      <h2>${text("auth.introTitle")}</h2><p>${textBr("auth.introSubtitle")}</p>
      <div class="tm-intro-editor" aria-hidden="true"><div>● ● ●　 main.cpp</div><pre><b>#include</b> &lt;iostream&gt;

<b>int</b> main() {
    std::cout &lt;&lt; <em>"Hello, TMATH!"</em>;
    <b>return</b> 0;
}</pre></div></div></section><section class="tm-login-panel"><div class="tm-login-card"><div class="tm-login-tools"><button type="button" class="tm-button" data-action="settings">${phIcon("gear", 16, "regular")}<span>${text("app.settings")}</span></button>${themeMenuHtml(this.prefs.theme)}</div><h1>${text("auth.login")}</h1><p class="tm-muted">${text("auth.subtitle")}</p><form id="tm-login" class="tm-login-form"><label>${text("auth.username")}<input id="tm-username" name="username" autocomplete="username" required maxlength="150" placeholder="${text("auth.usernamePlaceholder")}"></label><label>${text("auth.password")}<span class="tm-pw-wrap"><input id="tm-password" name="password" type="password" autocomplete="current-password" required maxlength="1024" placeholder="${text("auth.passwordPlaceholder")}"><button type="button" class="tm-reveal" data-reveal aria-pressed="false" aria-label="${text("auth.showPassword")}" title="${text("auth.showPassword")}"></button></span></label><button type="submit" class="tm-button primary full">${text("auth.login")} →</button></form><div class="tm-divider"><span>${text("auth.or")}</span></div><button type="button" class="tm-button full" data-action="google"><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2.1H12v4h5.4a4.6 4.6 0 0 1-2 3v2.5h3.3c1.9-1.8 2.9-4.3 2.9-7.4Z"/><path fill="#34A853" d="M12 22c2.7 0 5-.9 6.7-2.4L15.4 17c-.9.6-2 .9-3.4.9-2.6 0-4.8-1.8-5.6-4.1H3v2.6A10 10 0 0 0 12 22Z"/><path fill="#FBBC05" d="M6.4 13.8a6 6 0 0 1 0-3.6V7.6H3a10 10 0 0 0 0 8.8l3.4-2.6Z"/><path fill="#EA4335" d="M12 6.1c1.5 0 2.8.5 3.8 1.5l2.9-2.9A9.6 9.6 0 0 0 12 2a10 10 0 0 0-9 5.6l3.4 2.6C7.2 7.9 9.4 6.1 12 6.1Z"/></svg> ${text("auth.google")}</button><p id="tm-logout-status" role="status" hidden></p><div id="tm-auth-message" role="status" aria-live="polite"></div><button class="tm-button" data-action="cancel" hidden>${text("auth.cancel")}</button></div></section></main>`;
    const gen = this.generation;
    const alive = () => gen === this.generation;
    const form = this.host.querySelector<HTMLFormElement>("form")!;
    const pass = this.host.querySelector<HTMLInputElement>("#tm-password")!;
    const message = this.host.querySelector<HTMLElement>("#tm-auth-message")!;
    const reveal = this.host.querySelector<HTMLButtonElement>("[data-reveal]")!;
    const revealKey = () => pass.type === "text" ? "auth.hidePassword" : "auth.showPassword";
    reveal.onclick = () => {
      pass.type = pass.type === "password" ? "text" : "password";
      const key = revealKey();
      const shown = pass.type === "text";
      reveal.setAttribute("aria-pressed", String(shown));
      reveal.classList.toggle("on", shown);
      reveal.setAttribute("aria-label", t(key));
      reveal.title = t(key);
    };
    const google = this.host.querySelector<HTMLButtonElement>('[data-action="google"]')!;
    const cancel = this.host.querySelector<HTMLButtonElement>('[data-action="cancel"]')!;
    const busy = (yes: boolean) => { form.querySelectorAll<HTMLInputElement | HTMLButtonElement>("input,button").forEach(el => el.disabled = yes); google.disabled = yes; };
    // pass #63: the login form is the tmath shell's ONLY account surface — upsert the
    // signed-in account as a profile (matched by username, any casing), make it the
    // ACTIVE slot, and store the fresh token. Without this the last logged-in account
    // never existed as a profile, so every boot's resume flags pointed at a stale or
    // missing slot and auto-login kept dying (He's regression).
    const finish = async () => {
      const session = auth.sessionVersion();
      try { await this.identify(); } catch { /* next page has retry */ }
      if (!alive() || session !== auth.sessionVersion() || !auth.accessToken()) return;
      const sessionToken = auth.getToken();
      const name = String(this.user?.username ?? "").toLowerCase();
      if (name) {
        const profiles = loadProfiles();
        let p = profiles.find(x => (x.username || "").toLowerCase() === name);
        if (!p) p = { id: "p-" + Date.now().toString(36), username: String(this.user!.username), locked: false, lockHash: null, savedPwEnc: null, needsReauth: false, token: null };
        if (!p.locked) { p.username = String(this.user!.username); p.token = sessionToken; p.needsReauth = false; }
        saveProfiles(upsertProfile(profiles, p));
        setActiveId(p.id);
        // pass #157 (W11-08): the binding — refreshes may persist from here on
        boundOwner = p.id;
        logInfo(`login: profile bound → ${p.username}`);
      }
      // pass #66: a login made AFTER boot never ran start()'s contest-state hook —
      // land this session in Contest View too when a participation is live
      if (alive()) { this.go("contests"); void this.syncContestState(); }
    };
    this.host.querySelector<HTMLButtonElement>('[data-action="settings"]')!.onclick = () => this.go("settings");
    this.wireThemeMenus(this.host);
    form.onsubmit = async event => {
      event.preventDefault(); if (google.disabled) return;
      const username = this.host.querySelector<HTMLInputElement>("#tm-username")!.value.trim();
      if (!username || !pass.value) { message.textContent = t("auth.error.empty"); return; }
      busy(true); message.textContent = t("auth.loggingIn");
      try { await auth.login(username, pass.value); pass.value = ""; await finish(); }
      catch (error) { if (alive()) { message.innerHTML = errorBox(error); busy(false); } }
    };
    google.onclick = async () => {
      busy(true); cancel.hidden = false; message.textContent = t("auth.waiting");
      const controller = this.oauth = new AbortController();
      cancel.onclick = () => controller.abort();
      try {
        const token = await googleLogin({ signal: controller.signal,
          onUrl: url => { void openExternal(url).then(ok => { if (!ok && alive()) { controller.abort(); message.textContent = t("errors.unavailable"); } }); },
          onStatus: () => { if (alive()) message.textContent = t("auth.waiting"); },
        });
        if (controller.signal.aborted || !alive()) return;
        auth.seed(token); await finish();
      } catch (e) { if (alive() && !(e instanceof GoogleAbort)) message.innerHTML = errorBox(e); }
      finally { if (alive()) { busy(false); cancel.hidden = true; } }
    };
  }

  private pager(host: HTMLElement, page: number, count: number, params: URLSearchParams, pageSize = PAGE_SIZE, total?: number): void {
    const route = this.route;
    // idempotent (audit: the progressive rankings repaint appended one pager PER batch)
    host.querySelectorAll(".tm-pager").forEach(el => el.remove());
    host.insertAdjacentHTML("beforeend", `<div class="tm-pager">${button("common.previous", "prev")}<span>${text("subs.page", {n:page})}</span>${button("common.next", "next")}</div>`);
    const prev = host.querySelector<HTMLButtonElement>('[data-action="prev"]')!;
    const next = host.querySelector<HTMLButtonElement>('[data-action="next"]')!;
    prev.disabled = page === 1; next.disabled = total == null ? count < pageSize : page * pageSize >= total;
    const move = (n: number) => { if (host.isConnected === false) return; params.set("page", String(n)); this.go(route, Object.fromEntries(params)); };
    prev.onclick = () => move(page - 1); next.onclick = () => move(page + 1);
  }

  private async contests(host: HTMLElement, params: URLSearchParams, alive: () => boolean): Promise<void> {
    const requestedPage = Number(params.get("page") ?? "1");
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0
      && requestedPage <= Math.floor(Number.MAX_SAFE_INTEGER / PAGE_SIZE) ? requestedPage : 1;
    const search = (params.get("search") ?? "").slice(0, 200);
    const [joined, home] = await Promise.all([api.contests(auth.accessToken()!, {page,page_size:PAGE_SIZE,search}), api.home(auth.accessToken()!)]);
    if (!alive()) return;
    // a contest shown in an active group is not repeated in the logged/recent list
    const activeKeys = new Set([...list(home?.current_contests), ...list(home?.future_contests)].map(c => c.key));
    const deduped = list(joined).filter(c => !activeKeys.has(c.key));
    const now = Date.now();
    // pass #84 (He's outdo): an UPCOMING contest's tag said just "Can join" — useless when
    // the contest has not started ("Official did it too, which is also DIABOLICAL"). The
    // tag now states WHEN joining opens: "Joinable in 4h 12m" off start_time; ongoing
    // keeps "Can join", finished keeps "Practice", locked stays locked.
    const rowTag = (c: ContestListItem): string => {
      if (c.is_spectator) return text("contests.spectator");
      if (this.contest?.key === c.key) return text("contests.joined");
      const start = new Date(c.start_time).getTime();
      const end = new Date(c.end_time).getTime();
      if (end < now) return text(c.can_join ? "contests.practice" : "contests.locked");
      if (start > now) return c.can_join ? text("contests.startsIn", { t: inStr(start - now) }) : text("contests.locked");
      return text(c.can_join ? "contests.joinable" : "contests.locked");
    };
    const row = (c: ContestListItem) => {
      const history = !this.contest && this.canViewEndedHistory(c);
      const rated = c.is_rated
        ? `<span class="tm-rate-badge yes" title="${text("contests.ratedTip")}">${text("contests.rated")}</span>${c.rate_ceiling != null ? `<span class="tm-rate-badge yes" title="${text("contests.rateCapTip", { n: String(c.rate_ceiling) })}">&lt; ${esc(String(c.rate_ceiling))}</span>` : ""}`
        : `<span class="tm-rate-badge no" title="${text("contests.unratedTip")}">${text("contests.unrated")}</span>`;
      // pass #99 (1.1.0 parity): an upcoming contest blocks its JOIN button until
      // start_time; the data-starts-in timer flips it (and the "Joinable in X" tag)
      // open at the hour, like official's auto-enable
      const startMs = new Date(c.start_time).getTime();
      const joinWait = !c.is_in_contest && c.can_join && startMs > now;
      const disabled = (!c.can_join && !c.can_view_tasks && !c.is_in_contest) || joinWait;
      return `<div class="tm-contest-row" data-debug-contest="${esc(c.key)}"><div class="tm-contest-info"><span class="tm-contest-icon" aria-hidden="true">${phIcon("trophy", 24)}</span><div class="tm-contest-summary"><strong>${esc(c.name)}</strong>${rated}${c.topic ? `<small class="tm-contest-topic">${esc(c.topic)}</small>` : ""}<small>${date(c.start_time)} – ${date(c.end_time)}</small></div></div><div class="tm-contest-actions">${String((c as unknown as { is_exam_contest?: unknown }).is_exam_contest) === "true" || (c as unknown as { is_exam_contest?: unknown }).is_exam_contest === true ? `<span class="tm-tag tm-exam-tag">${text("contests.examBadge")}</span>` : ""}<span class="tm-tag"${joinWait ? ` data-starts-in="${startMs}"` : ""}>${rowTag(c)}</span><button class="tm-button primary tm-contest-join" aria-label="${text(c.can_join && !c.is_in_contest ? "contests.join" : "contests.open")} ${esc(c.name)}" data-contest="${esc(c.key)}" data-join="${!!c.can_join && !c.is_in_contest}"${disabled ? " disabled" : ""}>${text(c.can_join && !c.is_in_contest ? "contests.join" : "contests.open")}</button>${!this.contest && this.canViewEndedRankings(c) ? `<button type="button" class="tm-button" data-ended-rankings="${esc(c.key)}" aria-label="${text("contests.viewRankings")} ${esc(c.name)}">${text("contests.viewRankings")}</button>` : ""}${history ? `<button type="button" class="tm-button" data-ended-history="${esc(c.key)}">${text("subs.mine")}</button>` : ""}</div></div>`;
    };
    const groups: [DictKey, DictKey, "active" | "upcoming" | "ended", ContestListItem[]][] = [
      ["contests.current", "contests.currentDesc", "active", list(home?.current_contests)],
      ["contests.upcoming", "contests.upcomingDesc", "upcoming", list(home?.future_contests)],
      ["contests.recent", "contests.recentDesc", "ended", deduped],
    ];
    const all = groups.flatMap(g => g[3]);
    const joinedBanner = !this.contest ? "" : `<section class="tm-current-banner" aria-label="${text("contests.currentEyebrow")}"><div class="tm-current-info"><div class="tm-eyebrow">${text("contests.currentEyebrow")}</div><h2>${esc(this.contest.name)}</h2>${this.contest.topic ? `<p class="tm-contest-topic">${esc(this.contest.topic)}</p>` : ""}<div class="tm-current-details"><span class="tm-tag">${esc(this.contest.mode || "Contest")}</span><span>${text("contests.start")}: <time dateTime="${esc(this.contest.start_time)}">${date(this.contest.start_time)}</time></span><span>${text("contests.end")}: <time dateTime="${esc(this.contest.end_time)}">${date(this.contest.end_time)}</time></span></div></div><button class="tm-button primary" data-action="continue">${text("contests.continue")}</button></section>`;
    host.innerHTML = `<div class="tm-page-title tm-contests-title"><div><h1>${text("contests.title")}</h1><p>${text("contests.desc")}</p></div><button type="button" class="tm-button" data-action="refresh"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg> ${text("contests.refresh")}</button></div>` + joinedBanner + `<section class="tm-card"><div class="tm-card-head"><h2>${text("contests.list")}</h2><span class="tm-tag">${text("contests.onPage", {n: all.length})}</span></div><form class="tm-search-row" id="tm-search-form"><label for="tm-contest-search">${text("contests.searchField")}</label><div class="tm-search-controls"><input id="tm-contest-search" name="search" aria-label="${text("common.search")}" value="${esc(search)}" maxlength="200">${search ? `<button class="tm-button ghost" type="button" data-action="clear">${text("contests.clearFilter")}</button>` : ""}<button class="tm-button" type="submit">${text("common.search")}</button></div></form><div id="tm-contest-message" role="status"></div>` + groups.filter(([, , , cs]) => cs.length).map(([key, desc, tone, cs]) => `<section class="tm-contest-group tm-contest-group-${tone}"><div class="tm-contest-group-header"><h3>${text(key)} (${cs.length})</h3><p>${text(desc)}</p></div><div class="tm-contest-rows">${cs.map(row).join("")}</div></section>`).join("") + (groups.every(g => !g[3].length) ? empty() : "") + `</section>`;
    // pass #162: the Debug Mode payloads (the raw server objects)
    const byKey = new Map(groups.flatMap(([, , , cs]) => cs).map(c => [c.key, c] as [string, unknown]));
    host.querySelectorAll(".tm-contest-row[data-debug-contest]").forEach(el => {
      const obj = byKey.get(el.getAttribute("data-debug-contest") ?? "");
      if (obj !== undefined) attachDebug(el, obj);
    });
    // pass #58: the auto-left notice (timer over / removed elsewhere) is one-shot
    if (this.autoLeftNotice) {
      const kind = this.autoLeftNotice; this.autoLeftNotice = null;
      const msg = host.querySelector<HTMLElement>("#tm-contest-message");
      if (msg) msg.innerHTML = `<p class="tm-ac-banner" role="status">${text(kind as "contests.endedAuto")}</p>`;
    }
    const clear = host.querySelector<HTMLButtonElement>('[data-action="clear"]');
    if (clear) clear.onclick = () => this.go("contests", {search: ""});
    const cont = host.querySelector<HTMLButtonElement>('[data-action="continue"]');
    if (cont) cont.onclick = () => this.go("workspace", {contest: this.contest!.key});
    host.querySelector<HTMLFormElement>("form")!.onsubmit = event => { event.preventDefault(); this.go("contests", {search: new FormData(event.currentTarget as HTMLFormElement).get("search") as string}); };
    // pass #99 (1.1.0 parity): the join buttons blocked on start_time flip open at
    // the hour — one timer per waiting row (clamped to setTimeout's 32-bit range),
    // chained into the view's disposal so navigation cancels pending flips.
    // pass #141 (wave-8 W8-L08): a start more than ~24.85 days out used to hit the
    // clamp and fire EARLY — the fire then marked the row joinable unconditionally.
    // Each fire now rechecks the clock and reschedules the remainder; only a truly
    // reached start flips the row.
    const previous = this.disposeView;
    const joinTimers: number[] = [];
    host.querySelectorAll<HTMLElement>("[data-starts-in]").forEach(tag => {
      const flip = () => {
        tag.removeAttribute("data-starts-in");
        tag.textContent = t("contests.joinable");
        const btn = tag.parentElement?.querySelector<HTMLButtonElement>(".tm-contest-join");
        if (btn) btn.disabled = false;
      };
      const wait = Number(tag.dataset.startsIn) - Date.now();
      if (!(wait > 0)) return;
      const arm = () => {
        const remaining = Number(tag.dataset.startsIn) - Date.now();
        if (!(remaining > 0)) { flip(); return; }
        joinTimers.push(window.setTimeout(arm, Math.min(remaining, 2_147_000_000)));
      };
      arm();
    });
    this.disposeView = () => { joinTimers.forEach(id => window.clearTimeout(id)); previous?.(); };
    host.querySelectorAll<HTMLButtonElement>("button[data-contest]").forEach(b => b.onclick = async () => {
      b.disabled = true;
      const c = all.find(c => c.key === b.dataset.contest)!;
      try {
        if (b.dataset.join === "true") await api.join(auth.accessToken()!, c.key);
        if (!alive()) return;
        // pass #100 (He's stale-Open bug): the feed sometimes keeps listing a contest
        // the user has LEFT (or that closed server-side) — clicking Open then died
        // inside the workspace view. The Open path now probes the SAME fetch the
        // workspace would make: success navigates; failure means the row was stale —
        // honest message, button back, and the list refreshes itself clean.
        if (b.dataset.join !== "true") {
          try {
            await api.workspace(auth.accessToken()!, c.key);
            if (!alive()) return;
          } catch (staleErr) {
            if (!alive()) return;
            logInfo(`contest open: stale row (workspace fetch failed) key=${c.key}`);
            host.querySelector("#tm-contest-message")!.innerHTML = `<p class="tm-ac-banner" role="status">${text("contests.staleOpen")}</p>`;
            b.disabled = false;
            window.setTimeout(() => { if (alive()) this.go("contests", { search: params.get("search") ?? "" }); }, 1500);
            return;
          }
        }
        this.contest = c; this.part = null; this.go("workspace", {contest:c.key});
      } catch(e) { if (alive()) { host.querySelector("#tm-contest-message")!.innerHTML = errorBox(e); b.disabled = false; } }
    });
    host.querySelectorAll<HTMLButtonElement>("[data-ended-history]").forEach(b => b.onclick = () => {
      const c = all.find(c => c.key === b.dataset.endedHistory);
      if (!alive() || this.contest || !c || !this.canViewEndedHistory(c)) return;
      this.historySelection = { session: auth.sessionVersion(), contest: c };
      this.go("submissions", { scope: "contest:" + c.key, feed: "history", mine: "1", user: "", problem: "", result: "", pageSize: "20" });
    });
    host.querySelectorAll<HTMLButtonElement>("[data-ended-rankings]").forEach(b => b.onclick = () => {
      const c = all.find(c => c.key === b.dataset.endedRankings);
      if (!alive() || this.contest || !c || !this.canViewEndedRankings(c)) return;
      this.go("rankings", { contest: c.key, board: "final", sourcePage: String(page), sourceSearch: search });
    });
    this.pager(host,page,deduped.length,params);
  }

  private canViewEndedHistory(c: ContestListItem): boolean {
    return c.can_view_submission_history === true && Date.parse(c.end_time) < Date.now();
  }


  // pass #19 — hybrid progress filters. The API exposes no per-user solved state, so
  // the honest source is one background sweep: every public problem (/problems), own
  // solved list (/users/<me> → solved_problems) and own submissions (attempted). The
  // unfiltered view stays server-paged; once the sweep lands, filtering/sorting/paging
  // run client-side over the full set. Memory only — nothing is persisted.
  private problemsIndex: { complete: boolean; items: any[]; solved: Set<string>; attempted: Set<string> } | null = null;
  private problemsSweep: Promise<void> | null = null;
  private problemsScan: symbol | null = null;
  private problemsAttempts = 0;
  private problemsIndexTotal = 0;
  private problemsProgress: (() => void)[] = [];
  // pass #120 (He: "Stale — when the Problem scan finished, it will just save
  // indefinitely… due to stale list, it copy from my main (which doesn't have them
  // AC'd)"): the index is stamped with the account that produced it. Any identity
  // change — logout, profile switch, token swap — discards it, and the next Problems
  // visit re-scans as whoever is signed in NOW. He's alt was seeing main's
  // solved/attempted sets because the sweep ran once per LAUNCH and nothing ever
  // invalidated it; even the hero Refresh only re-rendered the stale set.
  private problemsIndexOwner: string | null = null;
  private problemsIndexAt = 0;

  // pass #120: one honest reset — the index, the sweep promise, the attempts cap and
  // the progress total all belong to the (account, launch) pair, so they go together.
  private dropProblemsIndex(): void {
    this.problemsIndex = null;
    this.problemsScan = null;
    this.problemsProgress = [];
    this.problemsSweep = null;
    this.problemsAttempts = 0;
    this.problemsIndexTotal = 0;
    this.problemsIndexOwner = null;
    this.problemsIndexAt = 0;
  }

  private readonly pacer = new SweepPacer();

  // pass #56, reworked in #57: every page fetch rides the shared pacer (acquire before
  // dispatch, release with the 429 verdict after), and 429/5xx retry with backoff so
  // the sweeps never silently skip pages — the rate limiter throttles instead.
  private async sweepPage(path: string, token: string, current: () => boolean, tries = 4): Promise<any> {
    let lastErr: unknown = null;
    for (let attempt = 0; attempt < tries; attempt++) {
      await this.pacer.acquire();
      if (!current()) { this.pacer.release(false); return []; }
      try {
        const res = await raw(path, { token });
        this.pacer.release(false);
        return res;
      } catch (e) {
        lastErr = e;
        const retryable = e instanceof ApiError && (e.status === 429 || e.status >= 500);
        this.pacer.release(retryable && e.status === 429);
        if (!retryable || attempt === tries - 1) throw e;
        await new Promise(r => setTimeout(r, 600 * (attempt + 1) + Math.floor(Math.random() * 300)));
      }
    }
    throw lastErr;
  }

  // pass #57: pacer-gated page walk — workers pull page numbers from a shared cursor,
  // so the pacer (not wave barriers) bounds concurrency: the slowest page of a batch no
  // longer stalls the next one, and short-page detection still ends the walk honestly.
  // A 404 on a page past the list end is an end marker, not a failure (DRF invalid page);
  // a 404 on page 1 is a real error and counts as a failure like any other.
  private async sweepWalk(cap: number, pathFor: (page: number) => string, token: string,
      onPage: (batch: any[]) => void, ps = 100, current = () => !this.stopped): Promise<{ failures: number; stopped: boolean }> {
    let next = 1, failures = 0, stopped = false;
    const worker = async (): Promise<void> => {
      while (!stopped && current()) {
        const page = next++;
        if (page > cap) return;
        try {
          const batch = list(await this.sweepPage(pathFor(page), token, current));
          if (!current()) return;
          onPage(batch);
          if (batch.length < ps) { stopped = true; return; }
        } catch (e) {
          if (page > 1 && e instanceof ApiError && e.status === 404) { stopped = true; return; }
          // Stop scheduling work after an unrecovered error. A gap already makes
          // the index unusable and an offline server can otherwise cost 500 calls.
          failures++;
          stopped = true;
        }
      }
    };
    await Promise.all(Array.from({ length: this.pacer.cap }, () => worker()));
    return { failures, stopped };
  }

  private warmProblemsIndex(): Promise<void> {
    const listGeneration = this.generation;
    const listHash = location.hash;
    const session = auth.sessionVersion();
    // pass #120: an index stamped by another account is stale by definition — drop it
    // here AND at render time (problems()) so no code path can ever serve it.
    if (this.problemsIndexOwner !== (this.user?.username ?? null)) this.dropProblemsIndex();
    if (this.problemsSweep) return this.problemsSweep;
    if (this.problemsAttempts >= 2) return Promise.resolve();
    const token = auth.accessToken();
    if (!token) return Promise.resolve();
    this.problemsAttempts++;
    const scan = this.problemsScan = Symbol();
    const current = () => this.problemsScan === scan && !this.stopped
      && this.generation === listGeneration && auth.sessionVersion() === session;
    this.problemsSweep = (async () => {
      // pass #120: the sample belongs to whoever is signed in when the sweep starts;
      // if the identity changes mid-flight the result is discarded, never attached.
      const owner = this.user?.username ?? null;
      this.problemsIndexOwner = owner;
      const PS = 100;
      const items: any[] = [];
      const seen = new Set<string>();
      let failures = 0;
      // pass #55/#57: pacer-gated walk (server caps page_size at 100 — verified live)
      const listWalk = await this.sweepWalk(300, p => `/problems?page=${p}&page_size=${PS}`, token, batch => {
        if (!current()) return;
        for (const p of batch) {
          if (!p || typeof p.code !== "string" || seen.has(p.code)) continue;
          seen.add(p.code);
          items.push({ code: p.code, name: String(p.name ?? p.title ?? ""), points: p.points ?? null, types: list(p.types), user_count: p.user_count ?? null, user_progress: p.user_progress });
        }
        this.problemsIndexTotal = items.length;
        for (const cb of [...this.problemsProgress]) cb();
      }, PS, current);
      if (!current()) return;
      failures += listWalk.failures;
      const listComplete = listWalk.stopped && listWalk.failures === 0;
      const solved = new Set<string>();
      const attempted = new Set<string>();
      const me = owner;
      let triedComplete = !me;
      if (me && listComplete) {
        try {
          const meRows = list<string>((await raw(`/users/${encodeURIComponent(me)}`, { token }))?.solved_problems);
          for (const code of meRows) solved.add(String(code));
        } catch { failures++; }
        if (!current()) return;
        const subsWalk = await this.sweepWalk(50, p => `/submissions?user=${encodeURIComponent(me)}&page=${p}&page_size=100`, token, batch => {
          for (const s of batch) {
            const code = String(s?.problem ?? "");
            if (code) attempted.add(code);
          }
        }, PS, current);
        failures += subsWalk.failures;
        triedComplete = subsWalk.stopped;
      }
      if (current() && this.problemsIndexOwner === owner) {
        this.problemsIndex = { complete: listComplete && triedComplete && failures === 0, items, solved, attempted };
        this.problemsIndexAt = Date.now();
        // a partial scan (some pages failed) must not wedge the sweep promise as
        // resolved forever — clear it so the next visit retries (attempts cap bounds us)
        if (!this.problemsIndex.complete) this.problemsSweep = null;
        for (const cb of this.problemsProgress.splice(0)) cb();
        if (this.problemsIndex.complete && this.generation === listGeneration
          && location.hash === listHash && this.route === "problems"
          && !new URLSearchParams(listHash.split("?")[1] ?? "").has("code")) void this.render();
      }
    })().catch(() => {
      if (!current()) return;
      this.problemsSweep = null;
      for (const cb of this.problemsProgress.splice(0)) cb();
    });
    return this.problemsSweep;
  }

  private async problems(host: HTMLElement, params: URLSearchParams, alive: () => boolean): Promise<void> {
    const page = Math.max(1, Number(params.get("page")) || 1);
    const search = params.get("search") ?? "", type = params.get("type") ?? "", group = params.get("group") ?? "";
    const chipValue = params.get("chip") ?? "";
    const chip: "all" | "todo" | "none" = chipValue === "todo" ? "todo" : chipValue === "none" ? "none" : "all";
    const token = auth.accessToken()!;
    // pass #120: render-time staleness guard — an index stamped by another account is
    // dropped here too, covering every path the explicit hooks could possibly miss
    if (this.problemsIndex && (this.problemsIndexOwner !== (this.user?.username ?? null)
      || Date.now() - this.problemsIndexAt >= 60_000 || !this.problemsIndexAt)) this.dropProblemsIndex();
    const idx = this.problemsIndex;
    const indexReady = Boolean(idx?.complete);
    // pass #121 (the recarve queued upgrade, His word: "Official have a better way to
    // sweep that's documented by another instance, merge it"): the chips no longer
    // depend on the client sweep — they run on the SERVER-side progress filter the
    // 2026-10-27 live OpenAPI documents (progress=attempted|unattempted, the server's
    // own legend semantics). The client index demotes to fallback + row dots + the
    // submissions problem-picker; the sweep still warms for those, pacer-gated.
    const globalSort = /^(code|name|topic|points|solvers):(asc|desc)$/.test(read("delcc-problems-sort", ""));
    let clientMode = indexReady && globalSort && !group && chip === "all";
    // Ordinary pages use fresh server pagination; scan only for a global sort.
    if (globalSort && !indexReady && !this.problemsSweep) void this.warmProblemsIndex();
    const topicsP = api.topics(token).catch(() => [] as string[]);
    let rows: any[] | null = null;
    if (!clientMode) {
      const progress: "attempted" | "unattempted" | undefined = chip === "todo" ? "attempted" : chip === "none" ? "unattempted" : undefined;
      try {
        rows = await api.problems(token, { page, page_size: PAGE_SIZE, search, type, group, progress });
      } catch (e) {
        // fallback: a backend without the progress param must not brick the chips —
        // a complete client index filters exactly as #120 did
        if (!idx?.complete || group || !progress) throw e;
        clientMode = true;
      }
      if (!alive()) return;
    }
    let items: any[] = [], serverCount = 0;
    if (clientMode) {
      const q = search.trim().toLowerCase();
      items = idx!.items.filter(p =>
        (!q || String(p.code).toLowerCase().includes(q) || String(p.name).toLowerCase().includes(q)) &&
        (!type || p.types.includes(type)) &&
        (chip === "all" || (chip === "todo" ? idx!.attempted.has(p.code) && !idx!.solved.has(p.code) : !idx!.attempted.has(p.code) && !idx!.solved.has(p.code))));
    } else {
      items = list(rows ?? []); serverCount = items.length;
    }
    const topics = await topicsP;
    if (!alive()) return;
    const COLS: Record<string, (p: any) => string | number> = {
      code: p => String(p.code ?? ""), name: p => String(p.name ?? p.title ?? "").toLowerCase(),
      topic: p => list(p.types).join(", "), points: p => Number(p.points ?? -1), solvers: p => Number(p.user_count ?? -1),
    };
    const savedSort = read("delcc-problems-sort", "");
    let [col, dir] = savedSort.split(":");
    if (!Object.prototype.hasOwnProperty.call(COLS, col)) col = "";
    if (dir !== "asc" && dir !== "desc") dir = "asc";
    const sorted = col ? [...items].sort((a, b) => {
      const va = COLS[col](a), vb = COLS[col](b);
      const cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb));
      return (dir === "asc" ? 1 : -1) * cmp;
    }) : items;
    const display = clientMode ? sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE) : sorted;
    const arrow = (k: string) => col === k ? (dir === "asc" ? " ↑" : " ↓") : "";
    // pass #122 (He: "API is remapped from my other instance. Review, and make changes
    // to existing functions if a better methods via API exist"): the 2026-11-02 remap
    // re-confirmed ProblemListItemSchema.user_progress (solved|attempted|unattempted,
    // null when the server has no per-user record) — the row dot is SERVER-AUTHORITATIVE
    // now, no sweep needed to light it, and fresher than any client cache (a submission
    // from a minute ago shows on the next list fetch). The client index stays as the
    // fallback for rows without the field (clientMode samples + older backends).
    const rowState = (p: any): "solved" | "attempted" | "untouched" => {
      if (p.user_progress === "solved" || p.user_progress === "attempted") return p.user_progress;
      if (p.user_progress === "unattempted") return "untouched";
      const code = String(p.code);
      if (indexReady && idx) {
        if (idx.solved.has(code)) return "solved";
        if (idx.attempted.has(code)) return "attempted";
      }
      return "untouched";
    };
    // official chips carry no counts (audit screenshots) — labels only
    const chipLabel = (k: "all" | "todo" | "none"): string => text(k === "all" ? "problems.chipAll" : k === "todo" ? "problems.chipTodo" : "problems.chipNone");
    // pass #121: chips are live in every mode now (server-side progress), so the old
    // chipGroupNote ("filters are off while filtering by group") is retired — group +
    // progress compose on the server; only the sweep's indexing note remains.
    const note = globalSort && !indexReady
      ? (!this.problemsSweep ? t("problems.indexUnavailable") : t("problems.indexing", { n: this.problemsIndexTotal }))
      : "";
    const chipBar = `<div class="tm-chip-row" role="group" aria-label="${text("problems.filterLabel")}">${(["all","todo","none"] as const).map(k => `<button type="button" class="tm-chip${chip === k ? " active" : ""}" data-chip="${k}" aria-pressed="${chip === k}">${chipLabel(k)}</button>`).join("")}${note ? `<span class="tm-chip-note"${indexReady ? "" : " data-index-note"} role="status">${esc(note)}</span>` : ""}</div>`;
    // pass #122: the legend always rides the rows now — dots are server-authoritative
    const legend = `<div class="tm-legend">${(["solved","attempted","none"] as const).map(k => `<span class="tm-legend-item"><span class="tm-legend-dot ${k}" aria-hidden="true"></span>${text(k === "solved" ? "problems.legendSolved" : k === "attempted" ? "problems.legendAttempted" : "problems.legendNone")}</span>`).join("")}</div>`;
    const activeFilter = Boolean(search || type || group);
    // pass #52 (official carve, problems list component): the search form, chips and
    // legend float FREE on the page — the bordered rounded card wraps ONLY the table.
    // Ours boxed everything in one tm-card, so a border ringed the search area too.
    host.innerHTML = this.pageTitle("problems.eyebrow","problems.title","problems.desc","problems.refresh") + `<form class="tm-filter-form" role="search"><div class="tm-filter-fields"><div class="tm-field"><label for="tm-problem-search">${text("problems.searchField")}</label><input id="tm-problem-search" name="search" placeholder="${text("problems.searchPlaceholder")}" value="${esc(search)}" maxlength="200"></div><div class="tm-field"><label for="tm-problem-topic">${text("problems.topic")}</label><select id="tm-problem-topic" name="type"><option value="">${text("problems.allTopics")}</option>${list<string>(topics).map(topic => `<option${topic === type ? " selected" : ""}>${esc(topic)}</option>`).join("")}</select></div><div class="tm-field tm-field-narrow"><label for="tm-problem-group">${text("problems.group")}</label><input id="tm-problem-group" name="group" placeholder="${text("problems.group")}" value="${esc(group)}"></div></div><div class="tm-filter-actions"><button class="tm-button primary" type="submit">${text("common.search")}</button>${activeFilter ? `<button class="tm-button ghost" type="button" data-action="clear">${text("contests.clearFilter")}</button>` : ""}</div></form>${chipBar}${legend}<section class="tm-card"><div class="tm-table-wrap"><table class="tm-table tm-problem-table"><thead><tr>${[["code","problems.code"],["name","problems.name"],["points","problems.points"],["topic","problems.topic"],["solvers","problems.solvers"]].map(([k, key]) => `<th><button type="button" class="tm-sort-h" data-sort="${k}" title="${text("problems.sortHint")}">${text(key as DictKey)}${arrow(k)}</button></th>`).join("")}</tr></thead><tbody>${display.map(p => { const st = rowState(p); return `<tr class="tm-row-${st}"><td class="tm-code-muted"><span class="tm-dot ${st}" aria-hidden="true"></span>${esc(String(p.code).toUpperCase())}</td><td><a href="#/problems?code=${encodeURIComponent(p.code)}">${esc(p.name)}</a></td><td>${esc(p.points)}</td><td>${esc(list(p.types).join(", "))}</td><td>${esc(p.user_count ?? "—")}</td></tr>`; }).join("")}</tbody></table>${display.length ? "" : empty()}</div></section>`;
    // pass #162: the Debug Mode payloads
    zipDebug(host, ".tm-problem-table tbody tr", display);
    const clearFilter = host.querySelector<HTMLButtonElement>('[data-action="clear"]');
    if (clearFilter) clearFilter.onclick = () => this.go("problems", {});
    host.querySelectorAll<HTMLButtonElement>("[data-chip]").forEach(b => b.onclick = () => {
      const k = b.dataset.chip!;
      const next: Record<string, string> = { ...Object.fromEntries(params), page: "1" };
      if (k === "all") delete next.chip; else next.chip = k;
      this.go("problems", next);
    });
    host.querySelectorAll<HTMLButtonElement>(".tm-sort-h").forEach(btn => btn.onclick = () => {
      const k = btn.dataset.sort!;
      const next = col === k && dir === "asc" ? `${k}:desc` : col === k ? "" : `${k}:asc`;
      write("delcc-problems-sort", next);
      if (alive()) void this.render();
    });
    host.querySelector<HTMLFormElement>("form")!.onsubmit = event => {
      event.preventDefault();
      this.go("problems", { ...Object.fromEntries(params) as Record<string, string>, ...Object.fromEntries(new FormData(event.currentTarget as HTMLFormElement)) as Record<string, string>, page: "1" });
    };
    if (!clientMode && !indexReady) {
      const noteEl = host.querySelector<HTMLElement>("[data-index-note]");
      if (noteEl) {
        const cb = () => {
          if (!this.problemsSweep && noteEl.isConnected && alive()) noteEl.textContent = t("problems.indexUnavailable");
          if (!noteEl.isConnected || !alive() || !this.problemsSweep) {
            const i = this.problemsProgress.indexOf(cb);
            if (i >= 0) this.problemsProgress.splice(i, 1);
            return;
          }
          if (noteEl.isConnected) noteEl.textContent = t("problems.indexing", { n: this.problemsIndexTotal });
        };
        if (this.problemsSweep && !this.problemsIndex?.complete) this.problemsProgress.push(cb);
        else if (this.problemsIndex?.complete) noteEl.remove();
      }
    }
    this.pager(host, page, clientMode ? display.length : serverCount, params, PAGE_SIZE, clientMode ? sorted.length : undefined);
  }

  private scoreClass(status?: string): string {
    const key = (status ?? "").replace(/^pretest-/, "");
    return key === "full-score" || key === "AC" ? "score-full" : key === "partial-score" ? "score-partial" : key === "failed-score" ? "score-failed" : "";
  }
  private scoreText(status?: string): string {
    switch (this.scoreClass(status)) {
      case "score-full": return text("contests.scoreFull");
      case "score-partial": return text("contests.scorePartial");
      case "score-failed": return text("contests.scoreFailed");
      default: return text("contests.scoreNone");
    }
  }
  // pass #103 (He: "They changed it to be number-based (not letter-based)"): Official
  // 1.1.0 renders number-based problem labels — the server `label` verbatim when the
  // API ships one, else the 1-based position ("Bài 1", "Bài 2", …). This INVERTS the
  // #76 rule (numeric labels used to fall back to letters); idxLetters is retired.
  private probLabel(p: any, i: number): string {
    const raw = p?.label == null ? "" : String(p.label).trim();
    // pass #104 (He: "Official still have the 'Problem' moniker"): a NUMERIC server
    // label gets the moniker prefix ("Bài 1") — Official shows it that way; only
    // non-numeric labels (A/B/C, names) render verbatim. Fallback: 1-based position.
    if (raw !== "") return /^\d+$/.test(raw) ? `${text("contests.tabWord")} ${raw}` : raw;
    return `${text("contests.tabWord")} ${i + 1}`;
  }
  private async workspace(host: HTMLElement, params: URLSearchParams, alive: () => boolean): Promise<void> {
    const key = params.get("contest") ?? this.contest?.key;
    if (!key) { host.innerHTML = empty("contests.joinRequired"); return; }
    // Sidebar returns and cold links read current state first. Only an explicit
    // problem selection with a known participation can open a scoped workspace.
    const requested = params.get("code");
    const knownPart = this.contest?.key === key ? this.part : null;
    const opening = knownPart && requested ? { participation_id: knownPart, problem_code: requested } : undefined;
    const workspace = await api.workspace(auth.accessToken()!, key, opening);
    if (!alive()) return;
    const contest = workspace?.contest ?? (this.contest?.key === key ? this.contest : null);
    this.contest = { ...contest, key, name:contest?.name ?? key };
    const participation = (ws: typeof workspace): number | null => {
      const id = Number(ws?.participation?.id ?? ws?.participation_id);
      return Number.isSafeInteger(id) && id > 0 ? id : null;
    };
    this.part = participation(workspace);
    const problems = list(workspace?.problems ?? workspace?.tasks);
    const rows = problems.length ? problems : list(await api.contestProblems(auth.accessToken()!,key));
    if (!alive()) return;
    // Restore only a problem still in this contest, without a second workspace request.
    const lastKey = `delcc-contest-last:${key}`;
    const preferred = requested || read(lastKey);
    const code = preferred && rows.some(p => p.code === preferred) ? preferred : rows[0]?.code;
    if (code) write(lastKey, code);
    // Repaint navigation once the restored workspace reveals its contest.
    this.shell(); host = this.host.querySelector<HTMLElement>("#tm-content")!;
    // Contest header + problem strip rebuilt to the official 1.0.9 anatomy (audit round, pass #5):
    // page-title copy with mode/deadline line, clock card with a live countdown (destructive at <=300s),
    // destructive leave, line-tab strip "Bài <letter>" with score tints + refresh icon button
    // carved from assets__index-BQyxomKN.js @808150-@811740.
    const part: any = workspace?.participation ?? null;
    const ptype: number | null = workspace?.participation_type ?? part?.participation_type ?? null;
    const deadlineAt: string | null = workspace?.deadline_at ?? contest?.end_time ?? null;
    const dlText = deadlineAt ? new Date(deadlineAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" }) : null;
    const modeTxt = ptype != null && ptype > 0 ? text("contests.virtualMode").replace("#n", String(ptype)) : ptype === -1 ? text("contests.spectatorMode") : text("contests.officialMode");
    const tab = (p: any, i: number) => {
      const active = code === p.code ? " active" : "";
      const score = this.scoreClass(p.score_status);
      // pass #127 (He): the problem title + identifier code ride the tab as a tooltip —
      // the statement pane no longer repeats them as a heading
      const tip = `${String(p.name ?? "")}${p.name ? " · " : ""}${String(p.code).toUpperCase()}`;
      return `<button type="button" class="tm-contest-tab${active}${score ? " " + score : ""}" data-code="${esc(p.code)}" title="${esc(tip)}" aria-label="${esc(tip)}">${esc(this.probLabel(p, i))}<span class="sr-only">${this.scoreText(p.score_status)}</span></button>`;
    };
    host.innerHTML = `<div class="tm-workspace" data-debug-workspace><div class="tm-page-title tm-contest-head"><div><h1>${esc(contest?.name ?? key)}</h1><p class="tm-contest-meta">${esc(modeTxt)}${dlText ? ` · ${text("contests.deadlineAt")}: ${esc(dlText)}` : ""}</p></div><div class="tm-contest-side"><aside class="tm-contest-clock" aria-label="${text("contests.clockLabel")}"><div class="tm-clock-label"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg><span data-clock-label>${text("contests.timeUnknown")}</span></div><div class="tm-clock-value" role="timer" aria-label="${text("contests.ariaTimeLeft")}" data-clock>--:--:--</div>${contest?.is_exam_contest === true ? `<button class="tm-button" type="button" data-exam-toggle>${text("contests.examClock")}</button>` : ""}</aside><button type="button" class="tm-button destructive" data-action="leave">${text("contests.leave")}</button></div></div><div class="tm-contest-strip"><div class="tm-contest-scroll"><nav class="tm-contest-tabs" aria-label="${text("contests.problemsListAria")}">${rows.map(tab).join("")}</nav></div><button type="button" class="tm-icon-button" data-action="refresh-problems" aria-label="${text("contests.refreshList")}" title="${text("contests.refreshList")}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/></svg></button></div>${workspace?.next_problem_requirement != null ? `<p class="tm-ac-banner" role="status">${text("contests.acBanner", { n: String(workspace.accepted_problem_count ?? 0), r: String(workspace.next_problem_requirement) })}</p>` : ""}<div id="tm-workspace-message" role="status"></div><div id="tm-solve-host"></div></div>`;
    const toggle = host.querySelector<HTMLButtonElement>("[data-exam-toggle]");
    if (toggle) {
      const panel = toggle.closest("aside")!;
      panel.classList.add("tm-exam-clock");
      const updateClock = () => {
        panel.classList.toggle("is-collapsed", this.examCollapsed);
        toggle.setAttribute("aria-expanded", String(!this.examCollapsed));
        toggle.title = t(this.examCollapsed ? "contests.expandClock" : "contests.collapseClock");
        toggle.setAttribute("aria-label", toggle.title);
        toggle.textContent = this.examCollapsed ? t("contests.examClock") : "−";
      };
      toggle.onclick = () => { this.examCollapsed = !this.examCollapsed; updateClock(); };
      updateClock();
    }
    // pass #162: the Debug Mode payload (the detail + the participation merged)
    const wsHost = host.querySelector(".tm-workspace");
    if (wsHost) attachDebug(wsHost, { contest, workspace });
    // Live countdown per the carve: ceil(deadline - now), padded HH:MM:SS, destructive tint at <=300s.
    // pass #60: the countdown runs on the SERVER clock (skew corrected by every poll —
    // live-probed payload carries server_time), and a deadline the server changes is adopted.
    let dl = deadlineAt ? Date.parse(deadlineAt) : NaN;
    const initialServerTime = Date.parse(String(workspace?.server_time ?? ""));
    let skew = Number.isFinite(initialServerTime) ? initialServerTime - Date.now() : 0;
    let expiry: number | null = null;
    let polling = false;
    // pass #58 (Official behavior, He): Contest View polls its own state and LEAVES
    // itself — when the timer runs out, or when the participation disappears (left or
    // kicked via another process/window), the workspace exits to the contests list with
    // a one-shot notice instead of sitting on a stale view.
    let leftAuto = false;
    const leaveContestView = (reason: "endedAuto" | "leftAuto"): void => {
      if (leftAuto || !alive()) return;
      leftAuto = true;
      this.disposeView?.(); this.disposeView = null; // clears the countdown AND the state poll
      this.contest = null; this.part = null;
      this.autoLeftNotice = reason;
      this.go("contests");
    };
    const tick = () => {
      const clock = host.querySelector<HTMLElement>("[data-clock]");
      const label = host.querySelector<HTMLElement>("[data-clock-label]");
      if (!clock) return;
      const rem = Number.isFinite(dl) ? Math.max(0, Math.ceil((dl - (Date.now() + skew)) / 1000)) : null;
      clock.textContent = rem == null ? "--:--:--" : [Math.floor(rem / 3600), Math.floor(rem / 60) % 60, rem % 60].map(x => String(x).padStart(2, "0")).join(":");
      clock.classList.toggle("danger", rem != null && rem <= 300);
      toggle?.classList.toggle("danger", rem != null && rem <= 300);
      // F41: [data-clock-label] is itself the span — querySelector("span") inside it never matched
      if (label) label.textContent = rem == null ? text("contests.timeUnknown") : rem === 0 ? text("contests.timeExhausted") : text("contests.timeLeft");
      if (rem === 0 && expiry == null) {
        expiry = window.setTimeout(() => {
          expiry = null;
          if (Date.now() + skew >= dl) leaveContestView("endedAuto");
        }, 1500);
      } else if (rem !== 0 && expiry != null) {
        window.clearTimeout(expiry);
        expiry = null;
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    // pass #60 — the poll now WORKS LIKE OFFICIAL'S (He: "polling is NOT there"): each
    // 20s beat carries visible state — the countdown re-syncs to server_time, a changed
    // deadline is adopted, and a participation that vanished (left/kicked via another
    // process: live probe = 403 "You must join this contest first", or a 200 without a
    // participation_id) exits Contest View with a one-shot notice.
    const pollState = window.setInterval(() => {
      if (!alive() || leftAuto) { window.clearInterval(pollState); return; }
      if (document.hidden || polling) return;
      polling = true;
      void api.workspace(auth.accessToken()!, key).then(ws => {
        if (!alive() || leftAuto) return;
        const pid = participation(ws);
        if (pid == null) { leaveContestView("leftAuto"); return; }
        this.part = pid;
        const st = Date.parse(String(ws.server_time ?? ""));
        if (Number.isFinite(st)) skew = st - Date.now();
        const nextDl = Date.parse(String(ws.deadline_at ?? ""));
        if (Number.isFinite(nextDl) && nextDl !== dl) dl = nextDl;
        tick();
      }).catch(e => {
        // 403/404 = the server itself says we are not in this contest (network blips retry silently)
        if (alive() && !leftAuto && e instanceof ApiError && (e.status === 403 || e.status === 404)) leaveContestView("leftAuto");
      }).finally(() => { polling = false; });
    }, 20_000);
    // F27: enter the countdown into the dispose chain BEFORE solve() chains onto it — covers
    // workspace-without-solve, problem-tab switches, refreshes, navigation and destroy().
    const previous = this.disposeView;
    this.disposeView = () => {
      previous?.(); window.clearInterval(timer); window.clearInterval(pollState);
      if (expiry != null) window.clearTimeout(expiry);
    };
    const refresh = host.querySelector<HTMLButtonElement>('[data-action="refresh-problems"]');
    if (refresh) refresh.onclick = () => this.go("workspace", code ? { contest: key, code } : { contest: key });
    host.querySelectorAll<HTMLButtonElement>("[data-code]").forEach(b => b.onclick = () => this.go("workspace",{contest:key,code:b.dataset.code!}));
    host.querySelector<HTMLButtonElement>('[data-action="leave"]')!.onclick = async event => {
      const b = event.currentTarget as HTMLButtonElement; b.disabled = true;
      try { await api.leave(auth.accessToken()!,key); if (alive()) { this.contest = null; this.part = null; this.go("contests"); } }
      catch(e) { if (alive()) { host.querySelector("#tm-workspace-message")!.innerHTML = errorBox(e); b.disabled = false; } }
    };
    const solveHost = host.querySelector<HTMLElement>("#tm-solve-host")!;
    if (code) this.solve(solveHost, code, key, () => alive() && !leftAuto && (!Number.isFinite(dl) || Date.now() + skew < dl));
    else solveHost.innerHTML = empty();
  }

  private solve(host: HTMLElement, code: string, contestKey: string | null, beforeDeadline?: () => boolean): void {
    const previous = this.disposeView;
    const app = this;
    const dispose = mountSolve(host, {
      code, contestKey, beforeDeadline, username: this.user?.username ?? "", preferences: this.prefs,
      // A rejoin can rotate the participation without replacing the open editor.
      get participationId() { return contestKey && app.contest?.key === contestKey ? app.part : null; },
      onSubmissions: () => this.go("submissions",{problem:code})});
    // chain: keep any earlier disposal (e.g. the workspace countdown interval) alive
    this.disposeView = () => { previous?.(); dispose(); };
  }

  // pass #181 — code-share (inside a contest) and community browsing.
  private community(host: HTMLElement, params: URLSearchParams): void {
    const route = this.route === "share" ? "share" : "community";
    this.disposeView = mountCommunity(host, {
      view: route, params,
      contestKey: this.contest?.key ?? "",
      participationId: this.part,
      username: this.user?.username ?? "",
      navigate: p => this.go(route, p),
    });
  }

  // pass #181 — Official 1.1.1 homework. The module owns its own polling and
  // disposal; the route stays a thin adapter over the existing solve/detail plumbing.
  private homework(host: HTMLElement, params: URLSearchParams): void {
    const allowed = ["list", "problem", "history", "detail", "source"];
    const requested = params.get("view") ?? "";
    const view = (allowed.includes(requested) ? requested : "list") as "list" | "problem" | "history" | "detail" | "source";
    // Official blocks homework navigation while a contest is live; the module
    // renders that card and the way back rather than a fake homework surface.
    const activeContest = this.contest?.key ?? "";
    this.disposeView = mountHomework(host, {
      view, params, activeContest,
      username: this.user?.username ?? "", preferences: this.prefs,
      navigate: p => this.go("homework", p),
      returnToContest: () => this.go(activeContest ? "workspace" : "contests", activeContest ? { contest: activeContest } : {}),
      mountSolve: (solveHost, args) => mountSolve(solveHost, { ...args, onSubmissions: () => { this.dropProblemsIndex(); args.onSubmissions(); } }),
      detailHtml: s => this.submissionDetailHtml(s),
      wireCaseToggles: scope => this.wireCaseToggles(scope),
    });
  }

  private async submissions(host: HTMLElement, params: URLSearchParams, alive: () => boolean): Promise<void> {
    const pendingOwner = String(this.user?.username ?? "");
    const warningSession = auth.sessionVersion();
    const warningOwner = pendingOwner.trim().toLocaleLowerCase("en-US");
    let warningDisposed = false;
    const warningAlive = () => !warningDisposed && alive() && auth.sessionVersion() === warningSession
      && String(this.user?.username ?? "").trim().toLocaleLowerCase("en-US") === warningOwner;
    const warningsHost = document.createElement("section"), feedHost = document.createElement("div");
    warningsHost.className = "tm-card tm-card-body tm-pending-intents"; warningsHost.dataset.unreceiptedManager = "";
    const setWarningsHidden = (hidden: boolean): void => { warningsHost.hidden = hidden; feedHost.style.marginTop = hidden ? "0" : "20px"; };
    setWarningsHidden(true);
    const spaceFeed = (): void => { for (const child of [...feedHost.children].slice(1)) if (child instanceof HTMLElement) child.style.marginTop = "20px"; };
    host.replaceChildren(warningsHost, feedHost); host = feedHost;
    let warningGeneration = 0, warningBusy = false, warningMessage = "";
    let warningSubscriptions: (() => void)[] = [];
    const clearWarningSubscriptions = (): void => { warningSubscriptions.forEach(unsubscribe => unsubscribe()); warningSubscriptions = []; };
    const previousWarningsDispose = this.disposeView;
    this.disposeView = () => { warningDisposed = true; warningGeneration++; clearWarningSubscriptions(); previousWarningsDispose?.(); };
    const paintWarnings = async (): Promise<void> => {
      const generation = ++warningGeneration;
      const current = () => warningAlive() && generation === warningGeneration && warningsHost.isConnected;
      try {
        const warnings = await listUnreceiptedSubmissions(pendingOwner);
        if (!current()) return;
        clearWarningSubscriptions(); warningsHost.replaceChildren(); setWarningsHidden(!warnings.length && !warningMessage);
        if (!warnings.length && !warningMessage) return;
        const title = document.createElement("h2"); title.textContent = t("subs.pendingTitle"); warningsHost.append(title);
        const explanation = document.createElement("p"); explanation.textContent = t("problem.submitUncertainNoReceipt"); warningsHost.append(explanation);
        const status = document.createElement("p"); status.setAttribute("role", "status"); status.textContent = warningMessage; warningsHost.append(status);
        const refresh = document.createElement("button"); refresh.type = "button"; refresh.className = "tm-button"; refresh.dataset.unreceiptedRefresh = ""; refresh.textContent = t("subs.refresh");
        refresh.onclick = () => { if (warningAlive()) { warningMessage = ""; void paintWarnings(); } }; warningsHost.append(refresh);
        for (const row of warnings) {
          const attempt = row.attempt; if (!attempt) continue;
          warningSubscriptions.push(onUnreceiptedSubmissionChange(attempt, () => { if (warningAlive()) void paintWarnings(); }));
          const card = document.createElement("article"); card.className = "tm-pending-intent"; card.dataset.unreceiptedWarning = attempt.id;
          const label = document.createElement("p");
          label.textContent = (attempt.scope === "public" ? t("subs.scopePublic") : t("homework.title") + " · " + attempt.scope.slice(9))
            + " · " + attempt.problemCode + " · " + date(attempt.createdAt); card.append(label);
          if (row.inFlight) { const sending = document.createElement("p"); sending.setAttribute("role", "status"); sending.textContent = t("problem.submissionInFlight"); card.append(sending); }
          const history = document.createElement("button"); history.type = "button"; history.className = "tm-button"; history.dataset.unreceiptedHistory = ""; history.textContent = t("subs.title");
          history.onclick = () => {
            if (!warningAlive()) return;
            if (attempt.scope === "public") this.go("submissions", { scope: "public", mine: "1", user: pendingOwner, problem: attempt.problemCode, result: "", page: "1" });
            else this.go("homework", { view: "history", contest: attempt.scope.slice(9), problem: attempt.problemCode });
          };
          const acknowledge = document.createElement("button"); acknowledge.type = "button"; acknowledge.className = "tm-button"; acknowledge.dataset.unreceiptedAcknowledge = ""; acknowledge.textContent = t("problem.acknowledgeHistory"); acknowledge.disabled = row.inFlight || warningBusy;
          acknowledge.onclick = () => {
            if (!warningAlive() || warningBusy || row.inFlight || !window.confirm(t("problem.acknowledgeHistoryConfirm"))) return;
            warningBusy = true; warningMessage = ""; acknowledge.disabled = true;
            void acknowledgeUnreceiptedSubmission(attempt, attempt.id).then(() => { if (warningAlive()) void paintWarnings(); }).catch(error => {
              if (warningAlive()) { warningMessage = errorText(error); status.textContent = warningMessage; }
            }).finally(() => { warningBusy = false; if (warningAlive()) void paintWarnings(); });
          };
          card.append(history, acknowledge); warningsHost.append(card);
        }
      } catch (error) {
        if (!current()) return;
        clearWarningSubscriptions(); warningsHost.replaceChildren(); setWarningsHidden(false);
        const message = document.createElement("p"); message.setAttribute("role", "alert"); message.textContent = t("problem.submissionRecoveryUnavailable") + " " + errorText(error);
        const retry = document.createElement("button"); retry.type = "button"; retry.className = "tm-button"; retry.dataset.unreceiptedRefresh = ""; retry.textContent = t("common.retry"); retry.onclick = () => { if (warningAlive()) void paintWarnings(); }; warningsHost.append(message, retry);
      }
    };
    void paintWarnings();
    try {
    let pendingIntents: PendingSubmissionIntent[] = [];
    let pendingError = "";
    try { pendingIntents = await listPendingSubmissionIntents(pendingOwner); }
    catch (e) { pendingError = e instanceof Error ? e.message : String(e); }
    if (!alive()) return;
    const requestedPage = Number(params.get("page") ?? "1");
    let page = Number.isSafeInteger(requestedPage) && requestedPage > 0 && requestedPage <= 1_000_000 ? requestedPage : 1;
    let remembered: Partial<SubsFilterPrefs> = {};
    try { remembered = JSON.parse(read(SUBS_FILTERS_KEY,"{}")) ?? {}; } catch { /* defaults */ }
    const value = (key: keyof SubsFilterPrefs, fallback = "") => params.has(key) ? params.get(key)! : typeof remembered[key] === "string" ? remembered[key]! : fallback;
    // pass #58 — He's scope tree: [Global] / [Public Problems] / [Current Contest] /
    // [past joined contests]; every non-Global scope gains a problem sub-select fed by
    // that scope's own problem list (Global deliberately has none). Default: Current
    // Contest inside a contest, Global outside. Server mapping: Global → /submissions
    // with no scope; Public → scope=public_practice; Contest → /contests/{key}/submissions
    // (live probe 2026-10-27: wrapped payload {name, participation_id, scope:"participation",
    // problems:[{code,name,display_index}], items:[…]}).
    const rememberedScope = remembered.scope === "public_practice" ? "public" : typeof remembered.scope === "string" ? remembered.scope : "";
    // pass #134 (He: "Scope is fixed to [Public problems] even when switched into contests …
    // make the current contest the default upon the contest's 1st join by the user"): the
    // scope memory is now PER CONTEST. The old global `scope` memory meant a remembered
    // Public Problems scope rode INTO a contest's first submissions visit (possibly with a
    // stale problem filter) and showed the wrong feed or [No result]. Inside a contest
    // workspace: the URL's explicit scope= always wins; otherwise that contest's OWN scope
    // memory wins; otherwise (first join) the current contest is the default. Outside a
    // contest the behavior is unchanged (remembered global scope, else Global).
    // pass #155 (He's W10-07 ruling — "Default to Public. When in contest, jump the
    // default to the current contest. All users. Then log the last scope they choose.
    // Default to that from now on. Flush the default when it is over"): two changes to
    // that shape. (a) OUTSIDE a contest the fallback default is PUBLIC
    // (scope=public_practice), not the unscoped /submissions call — the wave-10 audit's
    // open question: GETTING_STARTED §6b records an operational 504 hang on the
    // unscoped feed, and the doctrine says always pass a scope; the default now obeys
    // it. Global stays a user-selectable choice (choosing it remembers it — an
    // owned default, not an unasked-for one). (b) The contest-jump default FLUSHES
    // when the contest is over: a finished contest no longer hijacks the default —
    // the remembered global scope (else Public) applies, exactly as outside. The
    // URL's explicit scope= and the per-contest memory still win over both; the
    // user can always pick the finished contest's scope explicitly.
    const contestScopes = (typeof remembered.contestScopes === "object" && remembered.contestScopes !== null
      ? remembered.contestScopes : {}) as Record<string, string>;
    const contestOver = !!this.contest
      && typeof (this.contest as { end_time?: unknown }).end_time === "string"
      && Date.parse((this.contest as { end_time: string }).end_time) < Date.now();
    const requestedScope = params.has("scope")
      ? params.get("scope")!
      : this.contest && !contestOver
        ? (typeof contestScopes[this.contest.key] === "string" ? contestScopes[this.contest.key]! : `contest:${this.contest.key}`)
        : (rememberedScope || "public");
    const scopeRaw = requestedScope === "public_practice" ? "public" : requestedScope;
    const contestKey = scopeRaw.startsWith("contest:") ? scopeRaw.slice(8) : "";
    const isContestScope = !!contestKey;
    let joinedContestList: ContestListItem[] | null = null;
    const loadJoinedContestList = async (): Promise<ContestListItem[]> => {
      if (joinedContestList) return joinedContestList;
      try { joinedContestList = list(await api.contests(auth.accessToken()!, { page_size: 50 })); }
      catch { joinedContestList = []; }
      const selected = this.historySelection;
      if (selected && selected.session === auth.sessionVersion() && selected.contest.key === contestKey
          && !joinedContestList.some(c => c.key === contestKey)) joinedContestList.push(selected.contest);
      return joinedContestList;
    };
    const scopeContest = isContestScope
      ? (this.contest?.key === contestKey ? this.contest : (await loadJoinedContestList()).find(c => c.key === contestKey))
      : null;
    const historyOffered = scopeContest?.can_view_submission_history === true;
    const historyWanted = historyOffered && (params.has("feed") ? params.get("feed") === "history" : remembered.feed === "history");
    // F5 (the Gemini audit): public_practice normalizes through to the server — the
    // old map dropped it to "" and the profile links fetched the UNSCOPED global for
    // other users. The own-profile empty scope STAYS empty (unscoped = ALL of your
    // submissions incl. contest rows; forcing public there would HIDE contest rows
    // — that half of the finding is rejected).
    const serverScope = scopeRaw === "public" || scopeRaw === "public_practice" ? "public_practice" : ""; // /submissions scope enum: null | public_practice
    const detailScope = isContestScope ? scopeRaw : serverScope; // contest detail/source use the scoped endpoints
    const mine = (!isContestScope || historyWanted) && value("mine") === "1";
    // pass #127 (He: "Submissions -> Scope to Public Problems returns No results"): the
    // problem sub-select belongs to its scope — each scope feeds it from its OWN problem
    // list. Switching scopes used to carry the old scope's pick across (params on a form
    // submit, else the shared filter memory): scope=public_practice + the contest's
    // problem code filtered the public feed to exactly nothing. A scope switch now drops
    // the pick unless the URL EXPLICITLY carries a problem for the new scope.
    const problem = (typeof remembered.scope === "string"
      && (remembered.scope === "public_practice" ? "public" : remembered.scope) !== scopeRaw
      && !params.has("problem"))
      ? "" // old scope's pick — not meaningful in the new scope
      : value("problem");
    const user = value("user");
    const result = SUBS_RESULTS.includes(value("result")) ? value("result") : "";
    const size = value("pageSize", historyWanted ? "20" : "100"), pageSize = [10,20,50,100].includes(Number(size)) ? Number(size) : 100;
    const sizeOptions = [10,20,50,100];
    const scalar = (v: unknown) => Array.isArray(v) ? v[0] : v;
    // pass #64 (He: "813 h ago is diabolical"): never fabricate an age from a value we
    // cannot interpret. Absolute timestamps parse as-is; bare epoch numbers pick ms vs
    // seconds by magnitude; ANYTHING else renders VERBATIM — the raw server token beats
    // a confident lie. The date cell also carries the raw value as its tooltip.
    const ago = (value: unknown): string => {
      const raw = scalar(value);
      if (raw == null || raw === "") return "—";
      let ts: number;
      if (typeof raw === "number") ts = Math.abs(raw) > 1e11 ? raw : raw * 1000;
      else {
        const s = String(raw).trim();
        ts = new Date(s).getTime();
        if (!Number.isFinite(ts) && /^-?\d+(\.\d+)?$/.test(s)) { const n = Number(s); ts = Math.abs(n) > 1e11 ? n : n * 1000; }
      }
      if (!Number.isFinite(ts)) return String(raw);
      const secs = Math.max(0, Math.round((Date.now() - ts) / 1000));
      if (secs < 60) return text("time.secondsAgo", { n: secs }); // official counts seconds, no "just now"
      if (secs < 3600) return text("time.minutesAgo", { n: Math.floor(secs / 60) });
      if (secs < 86400) return text("time.hoursAgo", { n: Math.floor(secs / 3600) }); // pass #66: /60 rendered MINUTES as hours — He's "871 h ago" was a 14.5 h age
      return text("time.daysAgo", { n: Math.floor(secs / 86400) });
    };
    const userFilter = isContestScope ? "" : user.trim() || (mine ? String(this.user?.username ?? "") : "");
    // smart search (audit: superior to official's exact fields): fuzzy + regex, and
    // a digits-only Problem box is a SUBMISSION ID. The server narrows only what it
    // understands exactly; smart inputs drop their param and refine client-side.
    const SMART = /[*+?()[\]{}|^$\\]/;
    const problemQ = problem.trim();
    const subId = /^\d+$/.test(problemQ) ? problemQ : "";
    // pass #157 (wave-11 W11-07): the matching itself runs in the terminable worker
    // (regexMatchInWorker) — the #144 canary proved patterns against one fixed input
    // and cached "safe", but a pattern that hung on REAL server data still executed
    // on the main thread (the auditor reproduced it with (z+)+$). The refine below
    // awaits matched indices from the worker; a hang (or an invalid pattern) is
    // remembered as proven-catastrophic and falls back to the literal substring
    // filter permanently — the main thread never compiles a user RegExp.
    const pQ = subId ? "" : problemQ, uQ = user.trim();
    const pGet = (r: any) => String(r.problem_name ?? r.problem ?? "");
    const uGet = (r: any) => String(r.user_display_name ?? r.user ?? "");
    const literalFilter = (q: string, get: (r: any) => string): ((r: any) => boolean) => {
      const l = q.toLowerCase();
      return (r: any) => get(r).toLowerCase().includes(l);
    };
    const refineRows = async (rows: any[]): Promise<any[]> => {
      if (!pQ && !uQ) return rows;
      const pi = pQ ? await regexMatchInWorker(pQ, rows.map(pGet)) : null;
      const ui = uQ ? await regexMatchInWorker(uQ, rows.map(uGet)) : null;
      if ((pQ && pi === null) || (uQ && ui === null)) {
        return rows.filter(r => (!pQ || literalFilter(pQ, pGet)(r)) && (!uQ || literalFilter(uQ, uGet)(r)));
      }
      const ps = new Set(pi ?? []), us = new Set(ui ?? []);
      return rows.filter((_, i) => (!pQ || ps.has(i)) && (!uQ || us.has(i)));
    };
    const serverProblem = isContestScope ? "" : (subId || SMART.test(problemQ) ? "" : problemQ);
    const serverUser = isContestScope ? "" : (SMART.test(userFilter) ? "" : userFilter);
    const filters: SubsFilterPrefs = {scope:scopeRaw,mine:mine ? "1" : "",user:userFilter,problem,result,pageSize:String(pageSize),feed:historyWanted ? "history" : ""};
    // pass #134: the scope choice is remembered PER CONTEST (the global `scope` field
    // keeps its old meaning — the last scope used outside contest memory — so the
    // non-contest behavior is byte-identical).
    if (this.contest) filters.contestScopes = { ...contestScopes, [this.contest.key]: scopeRaw };
    // pass #156 (wave-11 W11-L09): the AUTOMATIC contest default must not leak into
    // the global remembered scope — after the contest ends, the #155 flush reads this
    // same `scope` field and would restore the finished contest's scope anyway,
    // defeating the flush. Only an explicit pick (the URL carries scope= from the
    // user's select change) or a non-contest scope updates the global memory; the
    // automatic contest:N default leaves the prior global memory untouched.
    filters.scope = (!isContestScope || params.has("scope"))
      ? scopeRaw
      : (typeof remembered.scope === "string" ? remembered.scope : "");
    // Resolve shared memory before the very first request, including explicit clears.
    for (const [key,v] of Object.entries(filters)) params.set(key,v);
    // pass #163 (wave-12 W12-05): the pager (744) and the source-jump (1506) read scope
    // back from `params`, so params must carry the EFFECTIVE scope (scopeRaw), not
    // filters.scope — the latter is the W11-L09 global-memory value, which deliberately
    // does NOT remember the automatic contest default. Serializing filters.scope here
    // flipped contest paging onto the unscoped feed (the operational 504 hang) and, on
    // the next load, wrote that wrong scope back into contestScopes[key]. The memory
    // flush below (1483) still uses filters.scope, so W11-L09 is unchanged.
    params.set("scope", scopeRaw);
    // pass #52: the #ID click jumps to the official source page — a sub-route of this
    // view (carve g_: list → source page → "Quay lại bài nộp"); sits after the shared
    // filter memory resolves so Back restores the exact filtered list
    const sourceParam = params.get("source");
    if (sourceParam && /^\d+$/.test(sourceParam)) {
      await this.submissionSource(host, params, Number(sourceParam), detailScope, alive, historyWanted);
      return;
    }
    // contest rows normalize onto the shared row shape (ContestSubmissionItemSchema:
    // submission_id/language_key/submitted_at/is_graded/… — live-probed, pass #58);
    // source is always the participant's own, so the ID click opens optimistically
    // pass #64 LIVE CAPTURE (burner submission #3800883): the wire row is
    // {submission_id, language_key, status, result, status_display, current_testcase,
    // points, case_points, case_total, time (s float), memory (KB float), is_graded,
    // is_pretested, version_update, submitted_at (ISO+00:00 WITH 6-digit microseconds),
    // problemCode, problemName} — problem identity is CAMELCASE, not problem/problem_code
    // (the old mapping left every contest row with an empty problem, so the scope's
    // problem filter never matched). rawDate rides the row for the date-cell tooltip.
    const normContest = (s: any): any => ({
      id: s?.submission_id, problem: String(s?.problemCode ?? s?.problem ?? s?.problem_code ?? ""), problem_name: String(s?.problemName ?? s?.problem_name ?? ""),
      user: String(this.user?.username ?? ""), user_display_name: String(this.user?.display_name ?? ""), user_rating: this.user?.rating,
      date: s?.submitted_at, rawDate: s?.submitted_at, language: s?.language_key, time: s?.time, memory: s?.memory,
      points: s?.points, result: s?.result ?? s?.status_display ?? s?.status, status: String(s?.status ?? s?.status_display ?? ""),
      is_terminal: !!s?.is_graded, current_testcase: s?.current_testcase ?? null,
      can_view_detail: !!s?.is_graded, can_view_source: true, version: s?.version_update ?? 0,
    });
    // pass #197: ContestHistoryItemSchema rows carry the same field names but already
    // ship can_view_* flags and the participant's own identity (user, user_display_name,
    // user_rating, problem_name, problem_label) — honor the server's flags instead of
    // assuming the caller's participation, and keep problem_label for the problem cell.
    const normHistory = (s: any): any => ({
      ...normContest(s),
      // History schema rows use id/date; participation rows use submission_id/submitted_at.
      id: s?.id ?? s?.submission_id,
      date: s?.date ?? s?.submitted_at,
      rawDate: s?.date ?? s?.submitted_at,
      problem_label: s?.problem_label == null ? null : String(s.problem_label),
      user: String(s?.user ?? ""), user_display_name: String(s?.user_display_name ?? s?.user ?? ""),
      user_rating: typeof s?.user_rating === "number" ? s.user_rating : null,
      language: s?.language ?? s?.language_key,
      problem_name: String(s?.problem_name ?? ""),
      is_terminal: s?.is_terminal === true,
      can_view_detail: s?.can_view_detail === true,
      can_view_source: s?.can_view_source === true,
      version: typeof s?.version === "number" ? s.version : 0,
    });
    let contestProblems: { code: string; name: string; display_index?: number }[] = [];
    let scopeProblem = "";
    const applyContestFilters = (fresh: any[], normalize: (s: any) => any = normContest): any[] => {
      let out = fresh.map(normalize).sort((a: any, b: any) => Number(b.id) - Number(a.id));
      if (historyWanted && mine) out = out.filter(s => !!this.user?.username && s.user === this.user.username);
      if (result) out = out.filter(s => String(s.result ?? s.status) === result);
      if (subId) out = out.filter(s => String(s.id) === subId);
      else if (scopeProblem) out = out.filter(s => !s.problem || String(s.problem) === scopeProblem);
      return out;
    };
    let rows: any[];
    // pass #197: the contest history feed is server-paged (the response carries page,
    // page_size, has_more and server_time) and its rows are normalized by the same
    // normContest mapping (same field names per ContestHistoryItemSchema).
    let historyHasMore = false;
    if (isContestScope && historyWanted) {
      try {
        const payload = await api.contestSubmissionHistory(auth.accessToken()!, contestKey, { page, page_size: pageSize });
        if (!alive()) return;
        historyHasMore = payload?.has_more === true;
        contestProblems = list(await api.contestProblems(auth.accessToken()!, contestKey).catch(() => []))
          .map((p: any) => ({ code: String(p?.code ?? ""), name: String(p?.name ?? ""), display_index: typeof p?.display_index === "number" ? p.display_index : undefined })).filter(p => p.code);
        if (!alive()) return;
        scopeProblem = contestProblems.some(p => p.code === problem) ? problem : "";
        rows = applyContestFilters(list(payload?.items), normHistory);
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          try { localStorage.removeItem(SUBS_FILTERS_KEY); } catch { /* unavailable storage */ }
        }
        throw e;
      }
    } else if (isContestScope) {
      try {
        const payload = await api.contestSubmissions(auth.accessToken()!, contestKey);
        if (!alive()) return;
        contestProblems = list(payload?.problems).map((p: any) => ({ code: String(p?.code ?? ""), name: String(p?.name ?? ""), display_index: typeof p?.display_index === "number" ? p.display_index : undefined })).filter(p => p.code);
        scopeProblem = contestProblems.some(p => p.code === problem) ? problem : "";
        rows = applyContestFilters(list(payload?.items));
      } catch (e) {
        // Refresh failure can already have switched the view to login; still clear the shared key.
        if (e instanceof ApiError && e.status === 401) {
          try { localStorage.removeItem(SUBS_FILTERS_KEY); } catch { /* unavailable storage */ }
        }
        // pass #92 (He): a STALE contest scope 403s once the participation is gone
        // ("You must join this contest first") — hop to the default scope instead of
        // erroring: the CURRENT contest if we're in one, else All Problems.
        if (e instanceof ApiError && e.status === 403 && alive() && this.contest?.key !== contestKey) {
          const fallback = this.contest ? `contest:${this.contest.key}` : "public";
          logError(`subs: contest scope ${contestKey} 403'd — hopping to ${fallback}`);
          try { localStorage.removeItem(SUBS_FILTERS_KEY); } catch { /* unavailable storage */ }
          this.go("submissions", { scope: fallback });
          return;
        }
        throw e;
      }
    } else {
      try { rows = list(await api.submissions(auth.accessToken()!,{page,page_size:pageSize,scope:serverScope,problem:serverProblem,user:serverUser,result})); }
      catch (e) {
        // Refresh failure can already have switched the view to login; still clear the shared key.
        if (e instanceof ApiError && e.status === 401) {
          try { localStorage.removeItem(SUBS_FILTERS_KEY); } catch { /* unavailable storage */ }
        }
        throw e;
      }
      if (!alive()) return;
      // pass #157 (W11-07): the regex refinement runs in the terminable worker
      rows = (await refineRows(rows)).filter(s => !subId || String(s.id) === subId);
    }
    if (!alive()) return;
    if (isContestScope && !historyWanted) page = Math.min(page, Math.max(1, Math.ceil(rows.length / pageSize)));
    write(SUBS_FILTERS_KEY,JSON.stringify(filters));
    const activeFilter = Boolean(user || problem || result || mine);
    // pass #52 — official row anatomy (carve S_/public table): the ID is a
    // submission-problem-link BUTTON that opens the source page (disabled + greyed
    // when can_view_source is false), and the detail toggle is disabled while
    // !(is_terminal && can_view_detail) with the official reasons.
    const detailEnabled = (s: any): boolean => !!(s.is_terminal && s.can_view_detail === true);
    // pass #197: history rows carry the participant's problem_label ("A", "1", …) when the
    // server has one; the problem cell shows it ahead of the name like Official's table.
    const problemCell = (s: any): string => {
      const label = s.problem_label ? esc(String(s.problem_label)) + " · " : "";
      return `<a href="#/problems?code=${encodeURIComponent(String(s.problem ?? ""))}">${label}${esc(s.problem_name ?? s.problem ?? "—")}</a>`;
    };
    // pass #66 (outdo Official): hover any row's Submitted-at for the ABSOLUTE timestamp
    const dateTip = (s: any): string => {
      const abs = date(s.rawDate ?? s.date);
      return abs !== "—" ? abs : String(s.rawDate ?? s.date ?? "");
    };
    const rowHtml = (s: any): string => `<tr><td><button type="button" class="tm-sub-id" data-source="${esc(s.id)}"${s.can_view_source ? "" : " disabled"} title="${text(s.can_view_source ? "subs.viewSource" : "subs.noSourcePermission")}" aria-label="${text("subs.viewSource")} #${esc(s.id)}">#${esc(s.id)}</button></td><td><a href="#/account?user=${encodeURIComponent(String(s.user ?? ""))}"${ratingStyle(s.user_rating)} title="${esc(String(s.user_display_name ?? s.user ?? "—"))} (@${esc(String(s.user ?? ""))})">${esc(s.user_display_name ?? s.user ?? "—")}</a></td><td>${problemCell(s)}</td><td title="${esc(dateTip(s))}">${esc(ago(s.date))}</td><td>${esc(langName(s.language))}</td><td>${verdictPill(s.result ?? s.status, !!s.is_terminal, s.current_testcase)}</td><td><strong>${esc(s.points ?? "—")}</strong></td><td class="tm-col-eye"><button class="tm-icon-button" data-sub="${esc(s.id)}" aria-expanded="false"${detailEnabled(s) ? "" : " disabled"} title="${detailEnabled(s) ? text("subs.details") : text(s.can_view_detail ? "subs.waitGrading" : "subs.noDetailPermission")}" aria-label="${text("subs.showDetails", { n: String(s.id) })}">${eyeSvg}</button></td></tr>`;
    // expanded details survive the 10s poll repaint (audit): the detail row element
    // is kept per submission id and re-inserted after its (repainted) summary row
    const openDetails = new Map<string, { row: HTMLTableRowElement; btn: HTMLButtonElement }>();
    const eyeSwap = (btn: HTMLButtonElement, expanded: boolean): void => {
      btn.innerHTML = expanded ? chevronUpSvg : eyeSvg; // official S_: eye → upward arrow on expand
      btn.setAttribute("aria-expanded", String(expanded));
      btn.setAttribute("aria-label", t(expanded ? "subs.hideDetails" : "subs.showDetails", { n: btn.dataset.sub ?? "" }));
    };
    const wireRows = (): void => {
      host.querySelectorAll<HTMLButtonElement>("[data-source]").forEach(b => b.onclick = () => {
        this.go("submissions", { ...Object.fromEntries(params), source: b.dataset.source ?? "" });
      });
      host.querySelectorAll<HTMLButtonElement>("[data-sub]").forEach(b => b.onclick = async () => {
      const existing = host.querySelector(`[data-detail="${b.dataset.sub}"]`);
      if (existing) { existing.remove(); openDetails.delete(b.dataset.sub!); eyeSwap(b, false); return; }
      const row = document.createElement("tr"); row.dataset.detail = b.dataset.sub;
      const cell = row.insertCell(); cell.colSpan = 8; cell.className = "tm-sub-detail-cell"; cell.innerHTML = loading(); b.closest("tr")!.after(row); eyeSwap(b, true);
      openDetails.set(b.dataset.sub!, { row, btn: b });
      const summary = rows.find(s=>s.id === Number(b.dataset.sub));
      if (summary?.can_view_detail === false) { cell.innerHTML = empty("subs.noDetails"); return; }
      try {
        // pass #58: contest-scope details come from the scoped endpoint (detailScope
        // carries "contest:<key>"; global/public keep the /submissions detail shape)
        const detailScopeKey = detailScope.startsWith("contest:") ? detailScope.slice(8) : "";
        const s = detailScopeKey
          ? historyWanted
            ? await api.contestSubmissionHistoryDetail(auth.accessToken()!, detailScopeKey, Number(b.dataset.sub))
            : await api.submissionContest(auth.accessToken()!, detailScopeKey, Number(b.dataset.sub))
          : await api.submission(auth.accessToken()!,Number(b.dataset.sub),detailScope || undefined);
        if (!alive() || !row.isConnected) return;
        cell.innerHTML = this.submissionDetailHtml(s);
        // pass #162: the Debug Mode payloads (the raw case objects)
        const leaves = this.caseLeavesBySub.get(Number(b.dataset.sub));
        cell.querySelectorAll("[data-case-idx]").forEach(el => {
          const obj = leaves?.[Number(el.getAttribute("data-case-idx"))];
          if (obj !== undefined) attachDebug(el, obj);
        });
        this.wireCaseToggles(cell);
      } catch(e) { if (alive() && row.isConnected) cell.innerHTML = errorBox(e); }
    });
    };
    // pass #58: contest scope pages CLIENT-SIDE (the contest endpoint takes no page
    // params) — the table paints the current slice, the pager counts the full set.
    // pass #197: the history feed IS server-paged, so it paints the server page as-is.
    const pageView = (): any[] => isContestScope && !historyWanted ? rows.slice((page - 1) * pageSize, page * pageSize) : rows;
    const paintRows = (): void => {
      const tbody = host.querySelector("tbody");
      if (tbody) tbody.innerHTML = pageView().map(rowHtml).join("");
      wireRows();
      // re-seat expanded detail rows after their repainted summary rows
      for (const [id, ent] of openDetails) {
        const btn = tbody?.querySelector<HTMLButtonElement>(`button[data-sub="${id}"]`);
        if (!btn || btn.disabled) { openDetails.delete(id); continue; } // absent, rejudging or permission revoked
        eyeSwap(btn, true);
        btn.closest("tr")!.after(ent.row);
      }
    };
    // scope select options: Global, Public Problems, the current contest, then past
    // joined ones from the joined-only /contests feed (newest end first); feed failure
    // degrades to the first options only
    const pastJoined = (await loadJoinedContestList())
      .filter((c: ContestListItem) => c.key !== this.contest?.key)
      .sort((a: ContestListItem, b: ContestListItem) => Date.parse(String(b.end_time)) - Date.parse(String(a.end_time)));
    if (!alive()) return;
    const scopeOptions = [
      `<option value="global"${scopeRaw === "global" ? " selected" : ""}>${text("subs.scopeGlobal")}</option>`,
      `<option value="public"${scopeRaw === "public" ? " selected" : ""}>${text("subs.scopePublic")}</option>`,
      ...(this.contest ? [`<option value="contest:${esc(this.contest.key)}"${scopeRaw === `contest:${this.contest.key}` ? " selected" : ""}>${text("subs.scopeContest")} · ${esc(this.contest.name)}</option>`] : []),
      ...pastJoined.map(c => `<option value="contest:${esc(c.key)}"${scopeRaw === `contest:${c.key}` ? " selected" : ""}>${esc(c.name)}</option>`),
    ].join("");
    // problem sub-select per scope: contest scopes list that contest's problems with the
    // official "Bài <number>" naming (pass #103); Public uses the completed problems index; a scope
    // whose problem list isn't ready (public, pre-index) falls back to the smart text box.
    // pass #167: Global gains the smart text box too. #58 gave Global no problem field
    // because there is no single problem list to feed a DROPDOWN — but the smart box needs
    // no list, and the Rankings other-user drill lands here with a problem filter that must
    // be visible and editable (the queued item's "smart-search problem-picker"). The server
    // already accepts problem= on the global feed (probe-verified 2026-11-13).
    const problemField = isContestScope && contestProblems.length ? `<div class="tm-field"><label for="tm-subs-problem">${text("subs.problem")}</label><select id="tm-subs-problem" name="problem"><option value="">${text("subs.allProblems")}</option>${contestProblems.map((p, i) => { const label = this.probLabel(p, i); return `<option value="${esc(p.code)}"${p.code === scopeProblem ? " selected" : ""}>${esc(label)}${p.name ? ` — ${esc(p.name)}` : ""}</option>`; }).join("")}</select></div>`
      : scopeRaw === "public" && this.problemsIndex?.complete ? `<div class="tm-field"><label for="tm-subs-problem">${text("subs.problem")}</label><select id="tm-subs-problem" name="problem"><option value="">${text("subs.allProblems")}</option>${this.problemsIndex.items.map(p => `<option value="${esc(String(p.code))}"${String(p.code).toUpperCase() === problemQ.toUpperCase() ? " selected" : ""}>${esc(String(p.code).toUpperCase())} — ${esc(String(p.name))}</option>`).join("")}</select></div>`
      : `<div class="tm-field"><label for="tm-subs-problem">${text("subs.problem")}</label><input id="tm-subs-problem" name="problem" placeholder="${text("subs.problemPlaceholder")}" value="${esc(problem)}"></div>`;
    const userField = isContestScope ? "" : `<div class="tm-field"><label for="tm-subs-user">${text("subs.user")}</label><input id="tm-subs-user" name="user" placeholder="${text("subs.user")}" value="${esc(user)}"></div>`;
    const mineField = isContestScope && !historyWanted ? "" : `<label class="tm-check tm-filter-check"><input type="checkbox" name="mine" value="1"${mine ? " checked" : ""}>${text("subs.mine")}</label>`;
    // Receipt lookup is safe from any submissions view. Official gates resend on
    // the still-active contest participation; do the same when this app has that
    // context, and leave the record available for lookup after the deadline.
    const canRetryIntent = (intent: PendingSubmissionIntent): boolean => {
      const end = this.contest?.end_time ? Date.parse(this.contest.end_time) : NaN;
      return !!this.contest && this.contest.key === intent.contestKey
        && this.part === intent.participationId
        && Number.isFinite(end) && end > Date.now();
    };
    // pass #54 (same case as problems): the filter form floats free — the bordered
    // card wraps ONLY the table
    const pendingCard = pendingError || pendingIntents.length ? `<section class="tm-card tm-card-body tm-pending-intents" aria-label="${text("subs.pendingTitle")}"><h2>${text("subs.pendingTitle")}</h2>${pendingError ? `<p role="alert">${esc(pendingError)}</p>` : ""}${pendingIntents.map(intent => `<article class="tm-pending-intent" data-pending-intent="${esc(intent.id)}"><p>${esc(intent.contestKey)} · ${esc(intent.problemCode)} · ${esc(intent.languageKey)} · ${esc(date(intent.createdAt))}</p><p class="tm-pending-status" role="status"></p><button class="tm-button" type="button" data-pending-lookup>${text("subs.pendingLookup")}</button><button class="tm-button" type="button" data-pending-retry${canRetryIntent(intent) ? "" : " disabled"}>${text("subs.pendingRetry")}</button><button class="tm-button" type="button" data-pending-discard>${text("subs.pendingDiscard")}</button></article>`).join("")}</section>` : "";
    host.innerHTML = this.pageTitle("subs.eyebrow","subs.title","subs.desc","subs.refresh") + pendingCard + `<form class="tm-filter-form" role="search"><div class="tm-filter-fields"><div class="tm-field"><label for="tm-subs-scope">${text("subs.scopeLabel")}</label><select id="tm-subs-scope" name="scope">${scopeOptions}</select></div>${historyOffered ? `<div class="tm-field"><label for="tm-subs-feed">${text("subs.feedLabel")}</label><select id="tm-subs-feed" name="feed"><option value=""${historyWanted ? "" : " selected"}>${text("subs.feedMine")}</option><option value="history"${historyWanted ? " selected" : ""}>${text("subs.feedHistory")}</option></select></div>` : ""}${userField}${problemField}<div class="tm-field"><label for="tm-subs-result">${text("subs.result")}</label><select id="tm-subs-result" name="result"><option value="">${text("subs.allResults")}</option>${SUBS_RESULTS.map(s=>`<option${result === s ? " selected" : ""}>${s}</option>`).join("")}</select></div><div class="tm-field tm-field-narrow"><label for="tm-subs-size">${text("subs.pageSize")}</label><select id="tm-subs-size" name="pageSize">${sizeOptions.map(n=>`<option value="${n}"${n === pageSize ? " selected" : ""}>${n}</option>`).join("")}</select></div>${mineField}</div><div class="tm-filter-actions"><button class="tm-button primary" type="submit">${text("common.search")}</button>${activeFilter ? `<button class="tm-button ghost" type="button" data-action="clear">${text("contests.clearFilter")}</button>` : ""}</div></form><section class="tm-card"><div class="tm-table-wrap"><table class="tm-table tm-subs-table"><thead><tr>${["subs.id","subs.user","subs.problem","subs.date","subs.language","subs.result","subs.score"].map(k=>`<th>${text(k as DictKey)}</th>`).join("")}<th class="tm-col-eye"><span class="sr-only">${text("subs.details")}</span></th></tr></thead><tbody>${pageView().map(rowHtml).join("")}</tbody></table>${rows.length ? "" : empty()}</div></section>`;
    // pass #162: the Debug Mode payloads (the raw submission rows)
    zipDebug(host, ".tm-subs-table tbody tr", pageView());
    const clearFilter = host.querySelector<HTMLButtonElement>('[data-action="clear"]');
    // audit: clear must ALSO forget the remembered filters — value() falls back to
    // SUBS_FILTERS_KEY, so an empty-params go() alone just re-applied the old filter
    if (clearFilter) clearFilter.onclick = () => { try { localStorage.removeItem(SUBS_FILTERS_KEY); } catch { /* storage off */ } this.go("submissions",{}); };
    host.querySelector<HTMLFormElement>("form")!.onsubmit = e => {
      e.preventDefault();
      const data = new FormData(e.currentTarget as HTMLFormElement);
      if (!data.has("mine")) data.set("mine", "");
      this.go("submissions", Object.fromEntries(data) as Record<string, string>);
    };
    // pass #127: the scope select re-renders immediately on change — the problem field is
    // rebuilt for the new scope, so the previous scope's pick can never ride along in a
    // subsequent Search submit.
    const scopeSelect = host.querySelector<HTMLSelectElement>("#tm-subs-scope");
    if (scopeSelect) scopeSelect.onchange = () => { this.go("submissions", { scope: scopeSelect.value }); };
    const feedSelect = host.querySelector<HTMLSelectElement>("#tm-subs-feed");
    if (feedSelect) feedSelect.onchange = () => { this.go("submissions", { scope: scopeRaw, feed: feedSelect.value, page: "1" }); };
    wireRows();
    host.querySelectorAll<HTMLElement>("[data-pending-intent]").forEach(card => {
      const id = card.dataset.pendingIntent ?? "";
      const intent = pendingIntents.find(x => x.id === id);
      if (!intent) return;
      const status = card.querySelector<HTMLElement>(".tm-pending-status")!;
      const run = async (retry: boolean): Promise<void> => {
        if (!alive() || (retry && !canRetryIntent(intent))) return;
        const buttons = [...card.querySelectorAll<HTMLButtonElement>("button")];
        buttons.forEach(button => button.disabled = true);
        try {
          const result = retry
            ? await api.retryContestSubmissionIntent(auth.accessToken()!, intent.contestKey, intent.problemCode, intent.languageKey, intent.source, intent.participationId, intent.id)
            : await api.contestSubmissionIntent(auth.accessToken()!, intent.contestKey, intent.problemCode, intent.participationId, intent.id);
          if (!Number.isSafeInteger(result?.submission_id) || result.submission_id <= 0) throw new Error(t("errors.invalid"));
          status.textContent = t("subs.pendingConfirmed", { id: result.submission_id });
          try { await acknowledgePendingSubmissionIntent(intent.id, pendingOwner); card.remove(); }
          catch { status.textContent = t("subs.pendingAckFailed", { id: result.submission_id }); }
        } catch (e) { status.textContent = errorText(e); }
        finally {
          buttons.forEach(button => button.disabled = false);
          const retryButton = card.querySelector<HTMLButtonElement>("[data-pending-retry]");
          if (retryButton) retryButton.disabled = !canRetryIntent(intent);
        }
      };
      card.querySelector<HTMLButtonElement>("[data-pending-lookup]")!.onclick = () => { void run(false); };
      card.querySelector<HTMLButtonElement>("[data-pending-retry]")!.onclick = () => {
        if (!canRetryIntent(intent)) { card.querySelector<HTMLButtonElement>("[data-pending-retry]")!.disabled = true; return; }
        if (window.confirm(t("subs.pendingRetryConfirm"))) void run(true);
      };
      card.querySelector<HTMLButtonElement>("[data-pending-discard]")!.onclick = () => {
        if (window.confirm(t("subs.pendingDiscardConfirm"))) {
          void acknowledgePendingSubmissionIntent(intent.id, pendingOwner).then(() => card.remove()).catch(e => { status.textContent = errorText(e); });
        }
      };
    });
    // official polls this view — refresh quietly in place (audit: Refresh did nothing)
    const refine = (fresh: any[]): Promise<any[]> =>
      refineRows(fresh).then(view => view.filter(s => !subId || String(s.id) === subId));
    // pass #164 (He's queued lane): the same view, TWO transports. The judge's SSE
    // streams push the update signal; every refresh still rides the documented REST
    // call (the stream is the bell, the GET is the data). The 10 s in-place poll
    // survives as the FALLBACK for stream drops (and for scopes no stream covers).
    // Serialize reads and coalesce every stream burst into a trailing refresh.
    // Even fast responses must not turn each stream event into another REST call.
    let refreshInFlight = false;
    let refreshAgain = false;
    let refreshTimer = 0;
    let lastRefreshStarted = -Infinity;
    let lastStreamUpdate = 0;
    const cancelRefreshTimer = (): void => {
      if (refreshTimer) { window.clearTimeout(refreshTimer); refreshTimer = 0; }
    };
    let historyDelay = 15_000;
    let historyTimer = 0;
    const scheduleHistory = () => {
      window.clearTimeout(historyTimer);
      if (historyWanted && alive() && !document.hidden && rows.some(s => !s.is_terminal)) {
        historyTimer = window.setTimeout(() => void quietRefresh(), historyDelay);
      }
    };
    const quietRefresh = async (): Promise<void> => {
      if (!alive()) return;
      refreshAgain = true;
      if (document.hidden) { cancelRefreshTimer(); return; }
      if (refreshInFlight) return;
      const wait = Math.max(0, 1500 - (Date.now() - lastRefreshStarted));
      if (wait > 0) {
        if (!refreshTimer) refreshTimer = window.setTimeout(() => {
          refreshTimer = 0;
          void quietRefresh();
        }, wait);
        return;
      }
      cancelRefreshTimer();
      refreshAgain = false;
      refreshInFlight = true;
      lastRefreshStarted = Date.now();
      try {
        // every branch assigns rows exactly ONCE (a single assignment per branch keeps
        // the view's row storage owned by this scope)
        if (isContestScope) {
          if (historyWanted) {
            const payload = await api.contestSubmissionHistory(auth.accessToken()!, contestKey, { page, page_size: pageSize });
            historyHasMore = payload?.has_more === true;
            historyDelay = 15_000;
            rows = applyContestFilters(list(payload?.items), normHistory);
          }
          else rows = applyContestFilters(list((await api.contestSubmissions(auth.accessToken()!, contestKey))?.items));
        } else {
          rows = await refine(list(await api.submissions(auth.accessToken()!, { page, page_size: pageSize, scope: serverScope, problem: serverProblem, user: serverUser, result })));
        }
        if (!alive()) return;
        if (document.hidden) { refreshAgain = true; return; }
        if (isContestScope && !historyWanted) page = Math.min(page, Math.max(1, Math.ceil(rows.length / pageSize)));
        paintRows();
        this.pager(host, page, pageView().length, params, pageSize, isContestScope ? (!historyWanted ? rows.length : page * pageSize + (historyHasMore ? 1 : 0)) : undefined);
      } catch {
        if (historyWanted) historyDelay = Math.min(historyDelay * 2, 120_000);
      }
      finally {
        refreshInFlight = false;
        if (refreshAgain && alive() && !document.hidden) void quietRefresh();
        else if (historyWanted) scheduleHistory();
      }
    };
    let pollTimer = 0;
    const startPoll = (): void => { if (!pollTimer) pollTimer = window.setInterval(() => { if (!alive()) { stopPoll(); return; } void quietRefresh(); }, 10_000); };
    const stopPoll = (): void => { if (pollTimer) { window.clearInterval(pollTimer); pollTimer = 0; } };
    // which streams cover this scope (probe 2026-11-12: the public stream carries
    // public_practice; the participation stream carries one contest's rows — a past
    // contest scope has no participation id, so it stays poll-only)
    const streamKinds: StreamKind[] =
      historyWanted
        ? [] // history uses its own refresh only while visible rows are pending
        : isContestScope
        ? (scopeRaw === `contest:${this.contest?.key}` && this.part ? [{ type: "participation", id: this.part }] : [])
        : (scopeRaw === "global" && this.part ? [{ type: "public" }, { type: "participation", id: this.part }] : [{ type: "public" }]);
    const streams: import("../lib/substream").SubStreamHandle[] = [];
    const streamHealth = streamKinds.map(() => false);
    const syncPolling = (): void => {
      if (!alive()) return;
      if (historyWanted) { stopPoll(); scheduleHistory(); return; }
      if (streamHealth.length && streamHealth.every(Boolean)) stopPoll(); else startPoll();
    };
    for (const [streamIndex, kind] of streamKinds.entries()) {
      void openSubmissionStream(kind, auth.accessToken()!, {
        onReady: () => { streamHealth[streamIndex] = true; syncPolling(); }, // push is live — the poll sleeps
        onUpdate: () => {
          if (!alive()) return;
          lastStreamUpdate = Date.now();
          void quietRefresh();
        },
        onDown: () => { streamHealth[streamIndex] = false; syncPolling(); }, // fallback transport takes over
      }).then(h => { if (alive()) streams.push(h); else h.close(); }).catch(() => {
        if (!alive()) return;
        streamHealth[streamIndex] = false;
        // One fixed diagnostic per failed open, never transport text or credentials.
        logError("submissions: stream unavailable; fallback polling remains active");
        syncPolling();
      });
    }
    syncPolling();
    const visibilityChanged = (): void => {
      if (document.hidden) { cancelRefreshTimer(); window.clearTimeout(historyTimer); return; }
      if (refreshAgain || lastStreamUpdate > 0) void quietRefresh();
      else if (historyWanted) scheduleHistory();
    };
    document.addEventListener("visibilitychange", visibilityChanged);
    const previousSubsDispose = this.disposeView;
    this.disposeView = () => {
      document.removeEventListener("visibilitychange", visibilityChanged);
      window.clearTimeout(historyTimer);
      cancelRefreshTimer();
      previousSubsDispose?.();
      stopPoll();
      for (const h of streams) h.close();
    };
    this.pager(host,page,pageView().length,params,pageSize,isContestScope && !historyWanted ? rows.length : historyWanted ? page * pageSize + (historyHasMore ? 1 : 0) : undefined);
    spaceFeed(); // Preserve the outer content sibling spacing inside the feed wrapper.
    } catch (error) {
      // Local uncertainty must remain manageable even when history or an old
      // contest is unavailable. Keep its sibling panel outside the feed error.
      if (!alive()) return;
      host.innerHTML = errorBox(error) + button("common.retry", "retry");
      host.querySelector<HTMLButtonElement>("button")!.onclick = () => { if (alive()) void this.render(); };
      spaceFeed();
    }
  }

  // pass #52 — official x_/b_ detail anatomy (carve @456099, live server case schema
  // verified with curl: case_id/batch_id/status/time/memory/points/total/feedback/
  // output/extended_feedback): summary line + the case table; batched groups recurse
  // as "Nhóm #N" rows; each leaf test toggles its Output (rút gọn) + judge feedback
  // panels tinted by verdict. Times render toFixed(3) s, memory KB → MB (carve v_/y_).
  private submissionDetailHtml(s: any): string {
    const fmtT = (v: unknown): string => typeof v === "number" && Number.isFinite(v) ? v.toFixed(3) : "—";
    const fmtM = (v: unknown): string => typeof v === "number" && Number.isFinite(v) ? `${(v / 1024).toFixed(2)} MB` : "—";
    const pill = (status: unknown): string => {
      const r = String(status ?? "—");
      return verdictPill(r, r !== "—");
    };
    const panels = (c: any): string => {
      const out = typeof c.output === "string" && c.output ? c.output.slice(0, 10_000) : ""; // "(rút gọn)" is honest: capped
      const fb = [c.extended_feedback, c.feedback].find((v: unknown): v is string => typeof v === "string" && !!v.trim()) ?? "";
      const tone = String(c.status ?? "") === "AC" ? "ok" : "bad";
      // pass #142 (W8-12): feedback is capped like the output already was — a
      // multi-megabyte extended_feedback used to materialize whole.
      const fbCapped = fb.length > FEEDBACK_CAP;
      const fbShown = fbCapped ? fb.slice(0, FEEDBACK_CAP) + "\n…(feedback truncated)" : fb;
      return `${out ? `<div class="tm-case-panel info"><b>${text("subs.yourOutput")}</b><pre>${esc(out)}</pre></div>` : ""}${fb ? `<div class="tm-case-panel ${tone}"><b>${text("subs.judgeFeedback")}</b><pre>${esc(fbShown)}</pre></div>` : ""}`;
    };
    // pass #142 (wave-8 W8-12): the case TREE is bounded — the recursion used to
    // materialize the full HTML at any depth and count the judge shipped. Beyond
    // CASE_MAX_DEPTH levels or CASE_MAX_NODES rows the tree stops and a visible
    // notice says so.
    const FEEDBACK_CAP = 100_000;
    const CASE_MAX_DEPTH = 20;
    const CASE_MAX_NODES = 2000;
    let caseNodes = 0;
    let caseTruncated = false;
    const caseLeaves: any[] = [];
    const caseRows = (items: any[], group: number | null, depth: number): string => {
      if (depth > CASE_MAX_DEPTH || caseNodes >= CASE_MAX_NODES) { caseTruncated = true; return ""; }
      return (Array.isArray(items) ? items : []).map((c: any) => {
        if (++caseNodes > CASE_MAX_NODES) { caseTruncated = true; return ""; }
        if (!c || typeof c !== "object") return "";
        const batch = typeof c.batch_id === "number" ? c.batch_id : null;
        const leaf = batch == null;
        const panelHtml = panels(c);
        const label = leaf ? `#${esc(c.case_id ?? "—")}` : text("subs.groupN", { n: batch! });
        const testCell = panelHtml
          ? `<button type="button" class="tm-case-toggle" data-case-toggle aria-expanded="false"><span>${label}</span>${caseChevronSvg}</button>`
          : leaf ? label : "—";
        const groupCell = leaf ? (group == null ? "—" : text("subs.groupN", { n: group })) : label;
        caseLeaves.push(c);
        return `<tr data-case-idx="${caseLeaves.length - 1}"><th scope="row" class="tm-case-cell">${testCell}</th><td>${groupCell}</td><td>${leaf ? pill(c.status) : "—"}</td><td class="tm-case-number">${esc(fmtT(c.time))}</td><td class="tm-case-number">${esc(fmtM(c.memory))}</td><td>${esc(c.points ?? "—")} / ${esc(c.total ?? "—")}</td></tr>${panelHtml ? `<tr class="tm-case-panel-row" hidden><td colspan="6">${panelHtml}</td></tr>` : ""}${Array.isArray(c.cases) && c.cases.length ? caseRows(c.cases, batch, depth + 1) : ""}`;
      }).join("");
    };
    const casesHtml = Array.isArray(s.cases) && s.cases.length
      ? `<div class="tm-sub-cases-wrap"><table class="tm-sub-cases" aria-label="${text("subs.testcase")}"><thead><tr><th>${text("subs.testcase")}</th><th>${text("subs.group")}</th><th>${text("subs.result")}</th><th>${text("subs.time")} (s)</th><th>${text("subs.memory")} (MB)</th><th>${text("subs.score")}</th></tr></thead><tbody>${caseRows(s.cases, null, 0)}</tbody></table>${caseTruncated ? `<p class="tm-muted" role="status">${text("subs.casesTruncated")}</p>` : ""}</div>`
      : `<p class="tm-muted">${text("subs.noCaseDetail")}</p>`;
    // pass #99 (1.1.0 parity): the judge's compile errors/warnings ride
    // SubmissionDetailSchema.error. Compilers emit ANSI escapes (SGR colors, cursor
    // moves, OSC titles) that a <pre> renders as garbage — strip CSI/OSC sequences
    // and stray C0 controls, keeping tab/LF/CR.
    if (typeof s.id === "number") {
      this.caseLeavesBySub.delete(s.id);
      this.caseLeavesBySub.set(s.id, caseLeaves);
      while (this.caseLeavesBySub.size > TmathApp.CASE_LEAVES_CAP) {
        const oldest = this.caseLeavesBySub.keys().next().value;
        if (oldest === undefined) break;
        this.caseLeavesBySub.delete(oldest);
      }
    }
    const err = typeof s.error === "string" && s.error.trim()
      ? s.error
          .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "")
          .replace(/\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, "")
          .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
          .trim()
      : "";
    return `<div class="tm-sub-detail">${err ? `<div class="tm-case-panel bad tm-compile-error"><b>${text("subs.compileOutput")}</b><pre>${esc(err)}</pre></div>` : ""}<p class="tm-sub-detail-summary">${text("subs.testSummary", { p: String(s.case_points ?? "—"), t: String(s.case_total ?? "—"), time: fmtT(s.time), mem: fmtM(s.memory) })}</p>${casesHtml}</div>`;
  }

  private wireCaseToggles(scope: ParentNode): void {
    scope.querySelectorAll<HTMLButtonElement>("[data-case-toggle]").forEach(b => b.onclick = () => {
      const tr = b.closest("tr");
      const panel = tr?.nextElementSibling;
      if (!tr || !(panel instanceof HTMLElement) || !panel.classList.contains("tm-case-panel-row")) return;
      const open = panel.hidden;
      panel.hidden = !open;
      b.setAttribute("aria-expanded", String(open));
      b.classList.toggle("open", open);
    });
  }

  // pass #52 — official g_/h_ source page (carve @451440): "Quay lại bài nộp" back,
  // "Source Code" title with the #id · language subtitle, line-number gutter, and C++
  // token highlighting for CPP* languages. The old in-detail [Source code] button is
  // gone — the #ID click IS the jump to source.
  private async submissionSource(host: HTMLElement, params: URLSearchParams, id: number, scope: string, alive: () => boolean, history = false): Promise<void> {
    host.innerHTML = `<section class="tm-source-page"><div class="tm-source-actions"><button type="button" class="tm-button" data-action="back-subs">${text("subs.backToSubs")}</button></div><div class="tm-page-title tm-source-title"><div><h1>${text("subs.sourceTitle")}</h1><p class="tm-muted" data-source-sub>#${id}</p></div></div><div data-source-body role="status"><p class="tm-muted">${text("subs.loadingSource")}</p></div></section>`;
    host.querySelector<HTMLButtonElement>('[data-action="back-subs"]')!.onclick = () => {
      const next = { ...Object.fromEntries(params) };
      delete next.source;
      this.go("submissions", next);
    };
    const body = host.querySelector<HTMLElement>("[data-source-body]")!;
    try {
      // pass #58: contest-scope source rides the scoped endpoint (detailScope "contest:<key>")
      const contestKey = scope.startsWith("contest:") ? scope.slice(8) : "";
      const data = contestKey
        ? history
          ? await api.contestSubmissionHistorySource(auth.accessToken()!, contestKey, id)
          : await api.contestSubmissionSource(auth.accessToken()!, contestKey, id)
        : await raw(`/submissions/${id}/source${scope ? `?scope=${encodeURIComponent(scope)}` : ""}`, { token: auth.accessToken() });
      if (!alive()) return;
      const sourceCode = typeof data?.source === "string" ? data.source : "";
      if (!sourceCode) { body.innerHTML = `<p class="tm-muted">${text("subs.noSourceProvided")}</p>`; return; }
      const lang = String(data?.language ?? data?.language_key ?? "");
      const sub = host.querySelector<HTMLElement>("[data-source-sub]");
      if (sub) sub.textContent = `#${id}${lang ? ` · ${langName(lang)}` : ""}`;
      // pass #142 (wave-8 W8-12): the viewer is bounded — a multi-hundred-KB source
      // used to be tokenized, guttered, and materialized synchronously (a main-thread
      // stall). Beyond SOURCE_CAP: plain (unhighlighted) text, cut, with a notice.
      const SOURCE_CAP = 262_144;
      const truncatedSource = sourceCode.length > SOURCE_CAP;
      const shown = truncatedSource ? sourceCode.slice(0, SOURCE_CAP) : sourceCode;
      const lines = shown.split("\n").length;
      const codeHtml = truncatedSource ? esc(shown) : (/^CPP/i.test(lang) ? cppHighlight(shown) : esc(shown));
      body.removeAttribute("role");
      body.innerHTML = `<div class="tm-source-viewer" tabindex="0" role="region" aria-label="${text("subs.sourceAria", { n: String(id) })}"><pre class="tm-source-gutter" aria-hidden="true">${Array.from({ length: lines }, (_, i) => i + 1).join("\n")}</pre><pre class="tm-source-code"><code>${codeHtml}</code></pre></div>${truncatedSource ? `<p class="tm-muted" role="status">${text("subs.sourceTruncated")}</p>` : ""}`;
    } catch (e) {
      if (!alive()) return;
      body.innerHTML = errorBox(e) + button("common.retry", "source-retry");
      host.querySelector<HTMLButtonElement>('[data-action="source-retry"]')!.onclick = () => void this.submissionSource(host, params, id, scope, alive, history);
    }
  }

  // global rankings cache: /users is server-paged with no count metadata and no sort
  // param — a global sort fetches every page once (cap 500 pages), then sorts +
  // pages client-side. A complete sweep also lands in localStorage (15-minute TTL),
  // so the next open paints instantly like the web OJ's first page.
  private rankingsAll: any[] | null = null;
  private rankingsCachedAt = 0;
  // one sweep at a time (audit D1): a render that joins mid-sweep attaches to it —
  // navigating away and back must never launch a second 206-request walk
  private rankingsSweep: Promise<any[]> | null = null;
  private rankingsProgress: ((rows: any[]) => void)[] = [];
  private async fetchAllUsers(onProgress?: (rowsSoFar: any[]) => void): Promise<any[]> {
    if (this.rankingsAll) return this.rankingsAll;
    if (onProgress) this.rankingsProgress.push(onProgress);
    if (!this.rankingsSweep) {
      const run = (async () => {
        const PS = 100; // server caps /users page_size at 100 (422 above) — verified live
        const out: any[] = [];
        const seen = new Set<string>();
        const session = auth.sessionVersion();
        const current = () => !this.stopped && session === auth.sessionVersion();
        // pass #65: shape each row ONCE at sweep time — pinning raw /users objects kept
        // every server field resident for the app's lifetime; rankings reads only these
        const trim = (r: any) => ({ username: String(r.username), display_name: typeof r.display_name === "string" ? r.display_name : "",
          organization: r.organization ? { name: r.organization.name ?? null, short_name: r.organization.short_name ?? null } : null,
          rating: typeof r.rating === "number" ? r.rating : null,
          points: typeof r.points === "number" ? r.points : 0, problem_count: typeof r.problem_count === "number" ? r.problem_count : 0 });
        // pass #54/#57: pacer-gated walk — the cap forbids bigger pages, so the sweep
        // speed lives in adaptive concurrency; hard page cap and short-page detection
        // unchanged
        const walk = await this.sweepWalk(500, p => `/users?page=${p}&page_size=${PS}`, auth.accessToken()!, batch => {
          for (const u of batch) {
            if (!u || typeof u.username !== "string" || seen.has(u.username)) continue;
            seen.add(u.username); out.push(trim(u));
          }
          for (const cb of this.rankingsProgress) cb(out);
        }, PS, current);
        const complete = current() && walk.stopped && walk.failures === 0;
        if (complete) {
          this.rankingsAll = out;
          this.rankingsCachedAt = Date.now();
        }
        logInfo(`rankings sweep ${complete ? "complete" : "partial"}: ${out.length} users`);
        // only a complete sweep is worth caching — a truncated list would sort wrong until refetch
        if (complete && out.length) {
          try { write("delcc-rankings-cache", JSON.stringify({ t: Date.now(), rows: out })); } catch { /* storage full — in-memory cache still applies */ }
        }
        return out;
      })();
      this.rankingsSweep = run;
      const finish = () => {
        if (this.rankingsSweep !== run) return;
        this.rankingsProgress = [];
        this.rankingsSweep = null;
      };
      void run.then(finish, finish);
    }
    return this.rankingsSweep;
  }
  // paint from a recent cached sweep instead of re-fetching; stale/malformed entries
  // are ignored and untrusted rows are re-shaped before they reach the table
  private hydrateRankingsCache(): boolean {
    const now = Date.now();
    const fresh = (stamp: unknown): stamp is number =>
      typeof stamp === "number" && stamp <= now && now - stamp <= 15 * 60_000;
    if (this.rankingsAll && fresh(this.rankingsCachedAt)) return true;
    this.rankingsAll = null;
    try {
      const parsed = JSON.parse(read("delcc-rankings-cache")) as { t?: unknown; rows?: unknown };
      if (!fresh(parsed?.t) || !Array.isArray(parsed.rows) || !parsed.rows.length || parsed.rows.length > 50_000) return false;
      // Skipping a malformed row silently shifts every subsequent position.
      if (!parsed.rows.every(r => r && typeof r.username === "string" && r.username
        && typeof r.display_name === "string" && (r.rating == null || Number.isFinite(r.rating))
        && Number.isFinite(r.points) && Number.isFinite(r.problem_count))) return false;
      this.rankingsAll = parsed.rows;
      this.rankingsCachedAt = parsed.t;
      return true;
    } catch { return false; }
  }
  private async rankings(host: HTMLElement, alive: () => boolean): Promise<void> {
    const params = new URLSearchParams(location.hash.split("?")[1] ?? "");
    const standalone = params.has("contest") || params.has("sourcePage") || params.has("sourceSearch")
      || (!this.contest && params.has("board"));
    if (standalone) {
      const key = params.get("contest") ?? "";
      const pageText = params.get("sourcePage") ?? "1";
      const sourcePage = Number(pageText);
      const sourceSearch = params.get("sourceSearch") ?? "";
      const validPage = /^\d+$/.test(pageText) && Number.isSafeInteger(sourcePage) && sourcePage > 0
        && sourcePage <= Math.floor(Number.MAX_SAFE_INTEGER / PAGE_SIZE);
      const back = { page: validPage ? String(sourcePage) : "1", search: sourceSearch.slice(0, 200) };
      if (this.contest || !key.trim() || key.length > 200 || /[\u0000-\u001f\u007f]/.test(key)
        || params.get("board") !== "final" || params.has("scope") || !validPage || sourceSearch.length > 200
        || ["contest", "board", "sourcePage", "sourceSearch"].some(k => params.getAll(k).length > 1)) {
        this.endedRankingsMessage(host, back);
        return;
      }
      try {
        const contests = list<ContestListItem>(await api.contests(auth.accessToken()!, { page: sourcePage, page_size: PAGE_SIZE, search: sourceSearch }));
        if (!alive()) return;
        const matches = contests.filter(c => c?.key === key);
        const context = matches.length === 1 ? matches[0] : null;
        if (this.contest || !context || !this.canViewEndedRankings(context)) {
          this.endedRankingsMessage(host, back);
          return;
        }
        await this.contestRankings(host, params, alive, context, back);
      } catch (e) {
        if (alive()) this.endedRankingsMessage(host, back, e);
      }
      return;
    }
    // pass #59: inside a contest the Rankings page IS the contest standings (Official's
    // "Kết quả cuộc thi"); a chip switches back to the global user rankings
    if (this.contest && params.get("scope") !== "global") {
      await this.contestRankings(host, params, alive);
      return;
    }
    const requestedPage = Number(params.get("page") ?? "1");
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0
      && requestedPage <= Math.floor(Number.MAX_SAFE_INTEGER / PAGE_SIZE) ? requestedPage : 1;
    const search = (params.get("search") ?? "").trim().slice(0,200);
    const visiblePage = search ? 1 : page;
    params.set("page",String(visiblePage));
    if (search) params.set("search",search); else params.delete("search");
    const query = new URLSearchParams({page:String(page),page_size:String(PAGE_SIZE)});
    // /users is server-paged; only /users/{username} supports a documented lookup.
    // Its rank field is a profile title, so list position is computed from the
    // returned page. An exact lookup does not establish a leaderboard position.
    let rows: any[];
    try {
      rows = search ? [await raw(`/users/${encodeURIComponent(search)}`,{token:auth.accessToken()})]
        : list(await raw(`/users?${query}`,{token:auth.accessToken()}));
    } catch(e) { if (search && e instanceof ApiError && e.status === 404) rows = []; else throw e; }
    if (!alive()) return;
    const number = (value: unknown) => typeof value === "number" && Number.isFinite(value)
      ? value.toLocaleString(getLocale()) : "—";
    // column-header sort like Problems — but GLOBAL: first sort fetches every page once
    const SORTS: Record<string, (r: any) => number> = { rating: r => Number(r.rating ?? -1), points: r => Number(r.points ?? -1), solved: r => Number(r.problem_count ?? -1) };
    const savedSort = read("delcc-rankings-sort", "");
    let [sortKey, sortDir] = savedSort.split(":");
    // hasOwnProperty, not `in` (audit B1): "constructor" etc. pass an `in` check and
    // then silently NaN every comparison — a corrupted pref must reset, not zombie
    if (!Object.prototype.hasOwnProperty.call(SORTS, sortKey)) sortKey = "";
    if (sortDir !== "asc" && sortDir !== "desc") sortDir = "desc";
    // web-OJ feel: paint NOW with what's in hand (cached sweep or the fetched page),
    // then re-sort live as each batch of the global sweep lands — never a bare wait
    // pass #170: the ended-board toggle (contest scope only)
    const sortAll = (data: any[]): any[] =>
      [...data].sort((a, b) => (sortDir === "asc" ? 1 : -1) * (SORTS[sortKey](a) - SORTS[sortKey](b)));
    const sortedPage = (data: any[]): any[] => sortAll(data).slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
    let display = rows;
    let loadingAll = false;
    if (sortKey && !search) {
      if (this.hydrateRankingsCache()) display = sortedPage(this.rankingsAll!);
      else loadingAll = true;
    }
    const rowHtml = (r: any, index: number): string => `<tr data-profile="${esc(r.username)}"><td>${search ? "—" : number((page - 1) * PAGE_SIZE + index + 1)}</td><td><a href="#/account?user=${encodeURIComponent(r.username)}">${esc(r.display_name || r.username)}</a><br><small class="tm-muted">@${esc(r.username)}</small></td><td>${esc(r.organization?.name || r.organization?.short_name || "—")}</td><td${ratingStyle(r.rating)}>${r.rating == null ? "—" : esc(fmtRateCol(r.rating))}</td><td>${number(r.points)}</td><td>${number(r.problem_count)}</td></tr>`;
    const arrow = (k: string) => sortKey === k ? (sortDir === "asc" ? " ↑" : " ↓") : "";
    // pass #59: inside a contest the global view gains the chip back to contest standings
    const lbChips = !this.contest ? "" : `<div class="tm-chip-row" role="group" aria-label="${text("subs.scopeLabel")}"><button type="button" class="tm-chip" data-lb-contest aria-pressed="false">${text("subs.scopeContest")}</button><button type="button" class="tm-chip active" aria-pressed="true">${text("subs.scopeGlobal")}</button></div>`;
    host.innerHTML = this.pageTitle("rankings.eyebrow","rankings.title","rankings.desc","common.refresh") + lbChips + `<section class="tm-card">
      <form class="tm-toolbar tm-card-header"><input name="search" aria-label="${text("rankings.search")}" placeholder="${text("rankings.search")}" value="${esc(search)}" maxlength="200" aria-describedby="tm-rankings-search-hint"><button class="tm-button" type="submit">${text("common.search")}</button>${search ? `<button class="tm-button" type="button" data-action="rankings-all">${text("common.all")}</button>` : ""}</form>
      <p class="tm-card-body tm-muted" id="tm-rankings-search-hint">${text("rankings.searchHint")}</p>${loadingAll ? `<p class="tm-card-body tm-muted" data-rankings-busy role="status">${text("rankings.sortGlobalProgress",{n:String(rows.length)})}</p>` : ""}
      <div class="tm-table-wrap"><table class="tm-table"><thead><tr>${["rankings.rank","rankings.user","rankings.school"].map(k=>`<th scope="col"${k === "rankings.rank" ? ` title="${text("rankings.position")}"` : ""}>${text(k as DictKey)}</th>`).join("")}${[["rating","rankings.rating"],["points","rankings.points"],["solved","rankings.solved"]].map(([k, key]) => `<th scope="col"><button type="button" class="tm-sort-h" data-rsort="${k}" title="${text("rankings.sortGlobal")}">${text(key as DictKey)}${arrow(k)}</button></th>`).join("")}</tr></thead><tbody>${display.map((r,index)=>rowHtml(r,index)).join("")}</tbody></table>${rows.length ? "" : empty("rankings.empty")}</div>
    </section>`;
    const globalScope: Record<string, string> = this.contest ? { scope: "global" } : {};
    host.querySelectorAll<HTMLButtonElement>("[data-rsort]").forEach(btn => btn.onclick = () => {
      const k = btn.dataset.rsort!;
      const next = sortKey === k && sortDir === "asc" ? `${k}:desc` : sortKey === k && sortDir === "desc" ? "" : `${k}:asc`;
      write("delcc-rankings-sort", next);
      if (alive()) void this.render();
    });
    host.querySelector<HTMLFormElement>("form")!.onsubmit = e => {
      e.preventDefault(); if (!alive()) return;
      this.go("rankings",{...globalScope, search:String(new FormData(e.currentTarget as HTMLFormElement).get("search") ?? "").trim().slice(0,200)});
    };
    const all = host.querySelector<HTMLButtonElement>('[data-action="rankings-all"]');
    if (all) all.onclick = () => { if (alive()) this.go("rankings", globalScope); };
    const wireRows = (scope: ParentNode): void => {
      scope.querySelectorAll<HTMLElement>("[data-profile]").forEach(row => row.onclick = e => {
        if (!alive() || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey
          || (e.target as Element).closest("a") || window.getSelection()?.toString()) return;
        this.go("account",{user:row.dataset.profile!});
      });
    };
    wireRows(host);
    const lbBack = host.querySelector<HTMLButtonElement>('[data-lb-contest]');
    if (lbBack) lbBack.onclick = () => this.go("rankings", {});
    if (loadingAll) {
      // surgical repaints per landed batch: tbody + busy counter + pager, never the
      // whole card (the sort buttons the user may be pressing stay wired)
      const tbody = host.querySelector("tbody")!;
      const busy = host.querySelector<HTMLElement>("[data-rankings-busy]");
      const repaint = (data: any[]): void => {
        if (!alive() || !tbody.isConnected) return;
        const pageRows = sortedPage(data);
        if (!pageRows.length && !this.rankingsAll) return;
        tbody.innerHTML = pageRows.map((r, index) => rowHtml(r, index)).join("");
        wireRows(tbody);
        this.pager(host, visiblePage, search ? 0 : data.length, params);
      };
      let lastPaint = 0, pending: any[] | null = null, timer = 0;
      try {
        // pass #57: coalesce the per-batch repaints — the pacer lands pages continuously
        // and each repaint re-sorts the whole accumulated list, so a 250 ms trailing
        // throttle keeps the table live at a fraction of the cost (the final paint
        // below is unconditional, nothing can strand stale)
        await this.fetchAllUsers(soFar => {
          if (!alive()) return;
          if (busy) busy.textContent = t("rankings.sortGlobalProgress", { n: String(soFar.length) });
          pending = soFar;
          const now = Date.now();
          if (now - lastPaint >= 250) { lastPaint = now; repaint(soFar); }
          else if (!timer) timer = window.setTimeout(() => {
            timer = 0; lastPaint = Date.now();
            if (pending) repaint(pending);
          }, 250 - (now - lastPaint));
        });
      } catch { /* restore the server page with the same warning as a partial walk */ }
      finally { if (timer) window.clearTimeout(timer); }
      if (!alive()) return;
      if (this.rankingsAll) {
        repaint(this.rankingsAll);
        busy?.remove();
      } else {
        tbody.innerHTML = rows.map(rowHtml).join("");
        wireRows(tbody);
        if (busy) busy.textContent = t("rankings.sortUnavailable");
      }
    }
    const total = search ? 0 : sortKey && this.rankingsAll ? this.rankingsAll.length : rows.length;
    // F6 (the Gemini audit): the client-side sort total rides the 6th arg — the old
    // call left total undefined and Next stayed enabled past the last page.
    this.pager(host, visiblePage, total, params, PAGE_SIZE, search ? undefined : (sortKey && this.rankingsAll ? this.rankingsAll.length : undefined));
  }

  // pass #59 — contest-scoped standings (Official "Kết quả cuộc thi", He's screenshots).
  // /contests/{key}/leaderboard returns a BARE array (live schema: rank is a STRING,
  // points/cumulative_time numbers in seconds, tiebreaker, is_disqualified,
  // participation_type, rating, problem_cells[] with has_data/penalty/points/time/status
  // "full-score|partial-score|…"). Problem headers (labels + max points) are not in the
  // payload — they pair by index with /contests/{key}/problems. Anatomy: green AC tiles
  // (score + AC time + red non-AC attempt count), amber partial tiles, grey "—",
  // row hover tint, own row tinted + [You] tag, QoL: sticky name columns, sticky header,
  // stickied own row. 30 s quiet re-poll with a fresh "Cập nhật lúc" stamp.
  private async contestRankings(host: HTMLElement, params: URLSearchParams, alive: () => boolean, context: ContestListItem | null = this.contest, back?: Record<string, string>): Promise<void> {
    if (!context) return;
    const standalone = back !== undefined;
    const permitted = () => !standalone || (!this.contest && this.canViewEndedRankings(context));
    if (!permitted()) { this.endedRankingsMessage(host, back!); return; }
    const key = context.key;
    let entries: any[] = [], problems: ContestProblem[] = [], denied = false;
    // pass #155: adopt the judge's leaderboard long-poll when the contest offers it
    // (ContestDetailSchema.can_poll_leaderboard, shipped 2026-11-10). The poll fetch
    // races a 25 s ceiling; a lost race (or any poll error) falls back to the plain
    // fetch ONCE before the denial logic sees anything — a held poll can never read
    // as 403/404, and the plain fetch keeps the pre-#155 behavior verbatim.
    const canPoll = !standalone && context.can_poll_leaderboard === true;
    // pass #170 (He's parity order): an ended contest may offer the judge's FROZEN
    // final board (?ended=true, gated by can_view_ended_leaderboard). Probe
    // 2026-11-13: ?ended=true 403s for accounts without the flag, and the plain
    // fetch of an ended board can 403 too — the flag is the honest gate; without it
    // the view keeps today's behavior (the denial path renders when the server
    // refuses). The board mode is a URL param so it survives refresh/back like
    // every other filter.
    const isEnded = typeof context.end_time === "string" && Number.isFinite(Date.parse(context.end_time)) && Date.parse(context.end_time) < Date.now();
    const canEnded = context.can_view_ended_leaderboard === true;
    const boardMode = standalone ? "final" : params.get("board") === "live" || !isEnded || !canEnded
      ? "live"
      : "final";
    // pass #164 (wave-11 W11-L10): the 25 s ceiling timer is CLEARED in a finally
    // (it used to leak one timer per poll beat), the fallback only starts while the
    // view is alive (a lost race on a closed view must not fire a stray fetch), and
    // the long-poll transport stays uncancellable by IPC — bounded by the shell's
    // own 30 s request cap, disclosed here instead of a new abort command surface.
    const fetchBoard = async (allowPoll = true): Promise<any[] | { rows?: unknown; problems?: unknown; name?: string; canPoll?: boolean }> => {
      // pass #170: the final board is FROZEN — ?ended=true, no long-poll (nothing
      // can change). The live board keeps the #155 long-poll + the #164 hygiene.
      if (boardMode === "final") {
        try { return await api.leaderboard(auth.accessToken()!, key, false, true, true); }
        catch (e) {
          // Older documented servers may reject the optional metadata query. Keep
          // the frozen-board path usable with the documented bare response.
          if (e instanceof ApiError && (e.status === 400 || e.status === 422))
            return api.leaderboard(auth.accessToken()!, key, false, true);
          throw e;
        }
      }
      if (!canPoll || !allowPoll) return api.leaderboard(auth.accessToken()!, key);
      let timer: number | undefined;
      try {
        return await Promise.race([
          api.leaderboard(auth.accessToken()!, key, true),
          new Promise<never>((_, rej) => { timer = window.setTimeout(() => rej(new Error("poll ceiling")), 25_000); }),
        ]) as any[];
      } catch {
        if (!alive()) throw new Error("view closed");
        // the held-poll fallback retries PLAIN — a flag-gated ?ended failure must
        // not leak into this path (boardMode "final" never enters the race).
        return api.leaderboard(auth.accessToken()!, key);
      } finally {
        if (timer !== undefined) window.clearTimeout(timer);
      }
    };
    const loadingHeads: DictKey[] = ["rankings.contestRank", "rankings.participant", "rankings.totalScore", "subs.time"];
    host.innerHTML = `<div class="tm-page-title tm-contest-head"><div><div class="tm-eyebrow">${text("rankings.eyebrow")}</div><h1>${esc(context.name)}</h1><p class="tm-muted">${text("rankings.desc")}</p></div><button type="button" class="tm-button" disabled>↻ ${text("common.refresh")}</button></div><section class="tm-card tm-lb-card" aria-busy="true"><div class="tm-card-head"><h2>${text("rankings.contestTitle")}</h2></div><span role="status" class="sr-only">${text("rankings.loading")}</span><div class="tm-table-wrap"><table class="tm-table tm-lb-table" aria-hidden="true"><thead><tr>${loadingHeads.map(k => `<th>${text(k)}</th>`).join("")}</tr></thead><tbody>${Array.from({ length: 5 }, () => `<tr>${loadingHeads.map(() => `<td><span class="tm-lb-loading"></span></td>`).join("")}</tr>`).join("")}</tbody></table></div></section>`;
    try {
      // Final-board metadata already includes its problem headers. Avoid the
      // redundant request there; preserve the parallel legacy fetch for live boards.
      let lb: unknown;
      let ps: ContestProblem[] = [];
      if (boardMode === "final") lb = await fetchBoard();
      else [lb, ps] = await Promise.all([
        fetchBoard(),
        api.contestProblems(auth.accessToken()!, key).catch(() => [] as ContestProblem[]),
      ]);
      // The metadata variant is an object with `rows` and `problems`, while the
      // live and fallback variants remain bare arrays. Preserve the server's
      // problem headers when the richer response is available.
      const metadata = lb && !Array.isArray(lb) && typeof lb === "object" ? lb as { rows?: unknown; problems?: unknown } : null;
      entries = metadata ? list(metadata.rows) : list(lb);
      problems = metadata ? list(metadata.problems) as ContestProblem[] : ps;
      if (boardMode === "final" && !metadata) {
        try { problems = list(await api.contestProblems(auth.accessToken()!, key)) as ContestProblem[]; }
        catch { /* older servers can still render a bare board without optional headers */ }
      }
    } catch (e) {
      // Preserve permission and transport failures from either final-board shape.
      if (e instanceof ApiError && (e.status === 403 || e.status === 404)) denied = true;
      else throw e;
    }
    if (!alive()) return;
    if (!permitted()) { this.endedRankingsMessage(host, back!); return; }
    const fmtClock = (v: unknown): string => {
      if (v == null) return "—";
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0) return "—";
      const s = Math.floor(n);
      return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
    };
    const fmtNum = (value: unknown): string => {
      if (value == null) return "—";
      const n = Number(value);
      return Number.isFinite(n) ? n.toLocaleString(getLocale(), { maximumFractionDigits: 3 }) : "—";
    };
    const me = String(this.user?.username ?? "");
    const medal = (rank: string): string => { const n = Number(rank); return n === 1 ? " gold" : n === 2 ? " silver" : n === 3 ? " bronze" : ""; };
    const nameMark = (e: any): string => {
      const marks = [
        e.participation_type > 0 ? esc(t("contests.virtualMode").replace("#n", `#${e.participation_type}`)) : e.participation_type === -1 ? text("rankings.spectator") : "",
        e.is_disqualified ? text("rankings.disqualified") : "",
      ].filter(Boolean);
      return marks.length ? `<small class="tm-lb-participation">${marks.join(" · ")}</small>` : "";
    };
    const fastestTime = (e: any, c: any): number | null =>
      !e.is_disqualified && c?.has_data && !c.is_pretested
      && (c.status === "AC" || c.status === "full-score")
      && typeof c.time === "number" && Number.isFinite(c.time) && c.time >= 0 ? c.time : null;
    let fastest: (number | null)[] = [];
    const statusLabel = (status: string): string => {
      const labels: Record<string, DictKey> = {
        "full-score": "contests.scoreFull", "partial-score": "rankings.partial",
        "failed-score": "contests.scoreFailed", AC: "rankings.correct", WA: "rankings.incorrect",
      };
      return Object.prototype.hasOwnProperty.call(labels, status) ? t(labels[status]) : status;
    };
    // pass #99/#103: one label mapping shared by the header and the drill-through
    // tooltips — now the class helper (number-based per He's 1.1.0 directive)
    const probLabel = (p: any, i: number): string => this.probLabel(p, i);
    const cellHtml = (c: any, i: number, you: boolean, username: string, entry: any): string => {
      if (!c?.has_data) return `<td class="score-empty">—</td>`;
      const status = typeof c.status === "string" ? c.status : "";
      const verdict = status.replace(/^pretest-/, "");
      const time = fastestTime(entry, c);
      const isFastest = time != null && time === fastest[i];
      const cls = [this.scoreClass(status), isFastest ? "score-fastest" : ""].filter(Boolean).join(" ");
      const pen = c.penalty != null && Number.isFinite(Number(c.penalty)) && Number(c.penalty) >= 0
        ? `<span class="score-penalty">${c.time != null ? " " : ""}(${esc(fmtNum(c.penalty))})</span>` : "";
      const detail = [
        verdict && !["full-score", "partial-score", "failed-score"].includes(verdict) ? esc(statusLabel(verdict)) : "",
        c.is_pretested || status.startsWith("pretest-") ? text("rankings.pretest") : "",
      ].filter(Boolean).join(" · ");
      const body = `<strong>${esc(fmtNum(c.points))}</strong>${detail ? `<small class="score-detail">${detail}</small>` : ""}${c.time != null || pen ? `<small class="score-time">${c.time != null ? esc(fmtClock(c.time)) : ""}${pen}</small>` : ""}`;
      const title = isFastest ? text("rankings.fastest") : esc(statusLabel(verdict));
      const code = String(problems[i]?.code ?? "");
      if (c.points != null && code) {
        const jump = you && !standalone;
        const aria = jump ? text("rankings.acJump") : text("rankings.drill", { p: probLabel(problems[i], i), u: username });
        const attrs = jump ? ` data-ac-jump="${esc(code)}"`
          : ` data-drill="${esc(code)}" data-drill-user="${esc(username)}"`;
        return `<td class="${cls} leaderboard-score-cell" title="${title}"><button type="button" class="leaderboard-score-link"${attrs} aria-label="${aria}">${body}</button></td>`;
      }
      return `<td class="${cls}" title="${title}">${body}</td>`;
    };
    // pass #80: each entry renders as a ROW PAIR — the left (info) row and the right
    // (tile) row share the index, so hover/self sync is positional. The frozen left
    // pane IS the sticky-columns outdo (He: keep it), without sticky-cell artifacts.
    const rowHtml = (e: any, i: number): { left: string; right: string } => {
      const username = String(e.username ?? "");
      const you = !!me && username === me;
      const self = you ? " leaderboard-self" : "";
      const rowKey = esc(JSON.stringify([e.user_id ?? username, e.participation_type ?? 0]));
      const left = `<tr class="tm-lb-row${self}" data-lb-key="${rowKey}" data-lb-user="${esc(String(e.user ?? username))}"><td class="tm-lb-rank-cell"><span class="tm-lb-rank${medal(String(e.rank ?? ""))}">${esc(String(e.rank ?? "—"))}</span></td><th scope="row" class="tm-lb-user"><a href="#/account?user=${encodeURIComponent(username)}"${ratingStyle(e.rating)}>${esc(String(e.fullname ?? "").trim() || username)}</a>${you ? ` <span class="tm-tag tm-lb-you">${text("rankings.you")}</span>` : ""}${nameMark(e)}</th><td class="tm-lb-total"><strong>${esc(fmtNum(e.points))}</strong></td><td class="tm-lb-time">${esc(fmtClock(e.cumulative_time))}</td></tr>`;
      const cells = Array.isArray(e.problem_cells) ? e.problem_cells : [];
      const right = `<tr class="tm-lb-row${self}" data-lb-key="${rowKey}">${problems.map((_, k) => cellHtml(cells[k], k, you, username, e)).join("")}</tr>`;
      return { left, right };
    };
    // pass #77/#80: the [You] ghost — a strip BELOW the split (never a sticky footer
    // inside it: that floats over the last visible rows — He's clipping), shown only
    // while the real row is out of view. Palette = the self-row carve hue.
    let syncGhosts: (() => void) | null = null;
    let wheelForward: ((ev: WheelEvent) => void) | null = null;
    let scrollSync: (() => void) | null = null;
    // pass #80, THE scramble fix: every 30 s poll rebuilt tbody.innerHTML while the
    // wrap was scrolled/hovered, and the compositor served ONE frame mixing the old
    // tile rasters with the fresh sticky pins — He's "clippings"/scramble that survived
    // every CSS fix (the harness only ever glitched within ~2 s of a poll tick). A poll
    // whose payload is unchanged now touches nothing but the timestamp.
    let lastLb = "";
    let alignRows: (() => void) | null = null;
    let boardBusy = false;
    // pass #92 (He's outdo): user-selectable ordering — Official renders server order
    // only. The view is a SORTED COPY (the raw server array stays intact so switching
    // back to "server" is real), and the copy feeds the signature so a poll whose
    // payload is unchanged still early-returns while a non-server order is active.
    // pass #94 (He): TITLE TAPPING like Submissions/Problems — the Rank and Time headers
    // are tappable (Rank = server ⇄ reverse server, Time = shortest ⇄ longest); Name and
    // Score are gone (Score duplicates Rank). Mutable state fixes #93's stale-closure bug
    // (the order was read once at setup, so switching criteria never re-sorted), and the
    // copy feeds the signature so polls stay cheap while a non-server order is active.
    let order = read("delcc-tmath-lb-order", "server");
    if (!["server", "serverRev", "time", "timeRev"].includes(order)) order = "server";
    const viewOf = (): any[] => {
      const rows = [...entries];
      switch (order) {
        case "serverRev": return rows.reverse();
        case "time": return rows.sort((a, b) => Number(a?.cumulative_time ?? 0) - Number(b?.cumulative_time ?? 0));
        case "timeRev": return rows.sort((a, b) => Number(b?.cumulative_time ?? 0) - Number(a?.cumulative_time ?? 0));
        default: return rows;
      }
    };
    const lbArrow = (k: string): string => order === k ? " ↑" : order === `${k}Rev` ? " ↓" : "";
    const paint = (): void => {
      const stamp = host.querySelector<HTMLElement>("[data-lb-updated]");
      const viewRows = viewOf();
      const complete = entries.every(e => Array.isArray(e.problem_cells) && e.problem_cells.length === problems.length);
      const showColumns = complete && problems.length > 0;
      host.querySelector<HTMLElement>(".tm-lb-split")!.hidden = !showColumns || entries.length === 0;
      host.querySelector<HTMLElement>(".tm-lb-aggregate")!.hidden = showColumns || entries.length === 0;
      host.querySelector<HTMLElement>(".tm-lb-incomplete")!.hidden = complete || denied || entries.length === 0;
      host.querySelector<HTMLElement>(".tm-lb-empty")!.hidden = entries.length > 0;
      host.querySelector<HTMLElement>(".tm-lb-count")!.textContent = `${t("rankings.participants", { n: entries.length })} · ${t("rankings.problemsInContest", { n: problems.length })}`;
      fastest = problems.map((_, i) => {
        let min: number | null = null;
        for (const e of entries) {
          const time = fastestTime(e, e.problem_cells?.[i]);
          if (time != null && (min == null || time < min)) min = time;
        }
        return min;
      });
      const sig = JSON.stringify(viewRows);
      if (sig === lastLb) {
        if (stamp) stamp.textContent = t("rankings.updatedAt", { t: new Date().toLocaleTimeString(getLocale(), hour12Opt(this.prefs.timeFormat)) });
        return;
      }
      lastLb = sig;
      const leftBody = host.querySelector<HTMLTableSectionElement>("[data-lb-left]");
      const rightBody = host.querySelector<HTMLTableSectionElement>("[data-lb-right]");
      const rightPane = host.querySelector<HTMLElement>(".tm-lb-right");
      const leftPane = host.querySelector<HTMLElement>(".tm-lb-left");
      // pass #95 (He: "arrows didn't update"): the header buttons are baked into the
      // template thead — paint() only rebuilds the bodies, so the indicators went stale
      // after every tap. Repaint them alongside the bodies.
      host.querySelectorAll<HTMLButtonElement>('[data-lb-sort="server"]').forEach(b => { b.textContent = `${t("rankings.contestRank")}${lbArrow("server")}`; });
      host.querySelectorAll<HTMLButtonElement>('[data-lb-sort="time"]').forEach(b => { b.textContent = `${t("subs.time")}${lbArrow("time")}`; });
      const focused = document.activeElement as HTMLElement | null;
      const focusKey = focused && host.contains(focused) ? focused.closest<HTMLElement>("tr[data-lb-key]")?.dataset.lbKey : undefined;
      const focusTarget = focused?.dataset.acJump ?? focused?.dataset.drill ?? focused?.getAttribute("href");
      const pairs = viewRows.map((e, i) => rowHtml(e, i));
      if (leftBody) leftBody.innerHTML = showColumns ? pairs.map(p => p.left).join("") : "";
      if (rightBody) rightBody.innerHTML = showColumns ? pairs.map(p => p.right).join("") : "";
      const aggregateBody = host.querySelector<HTMLTableSectionElement>("[data-lb-aggregate-body]")!;
      aggregateBody.innerHTML = showColumns ? "" : pairs.map(p => p.left).join("");
      const debugBody = showColumns ? leftBody : aggregateBody;
      Array.from(debugBody?.rows ?? []).forEach((el, i) => attachDebug(el, viewRows[i]));
      const you = rightBody?.querySelector("tr.leaderboard-self");
      // pass #88 (He: "make it divided like the non-stickied rows"): the ghost is TWO
      // overlays, one inside each pane's own box — the info table lives in the left
      // pane, the tile strip in the right pane's wrap — so each aligns with its pane by
      // construction instead of one bar whose internal boundary had to match by luck.
      const ghosts = [...host.querySelectorAll<HTMLDivElement>("[data-lb-ghost]")];
      const ghostLeft = ghosts.find(g => !g.classList.contains("tm-lb-ghost-right"));
      const ghostRight = ghosts.find(g => g.classList.contains("tm-lb-ghost-right"));
      syncGhosts = null;
      ghosts.forEach(g => { g.hidden = true; });
      if (you && rightPane && ghostLeft && ghostRight) {
        // pass #83 (He's vision): the [You] row rendered as a real row in real columns —
        // it reads your scores under whichever problem columns you're looking at.
        const e = viewRows.find(r => String(r?.username ?? "") === me);
        if (e) {
          const pair = rowHtml(e, entries.indexOf(e));
          const cols = problems.map(() => `<col style="width:100px">`).join("");
          ghostLeft.innerHTML = `<table class="tm-table tm-lb-table" style="width:600px"><colgroup><col style="width:64px"><col style="width:280px"><col style="width:112px"><col style="width:144px"></colgroup><tbody>${pair.left}</tbody></table>`;
          ghostRight.innerHTML = `<div class="tm-lb-ghost-tiles"><table class="tm-table tm-lb-table" style="width:${problems.length * 100}px;min-width:100%"><colgroup>${cols}</colgroup><tbody>${pair.right}</tbody></table></div>`;
        }
        // An invisible row can jump from below to above without an intersection transition.
        syncGhosts = () => {
          const bounds = you.getBoundingClientRect();
          const pane = rightPane.getBoundingClientRect();
          const header = rightPane.querySelector("thead")!.getBoundingClientRect().height;
          const top = pane.top + header;
          const bottom = pane.top + rightPane.clientHeight;
          const visible = bounds.bottom > top && bounds.top < bottom;
          for (const g of ghosts) {
            g.classList.toggle("tm-lb-ghost-top", bounds.bottom <= top);
            g.hidden = visible;
          }
        };
      }
      // Both panes must use the taller row when names or verdict labels wrap.
      alignRows = () => {
        if (!showColumns || !leftBody || !rightBody) return;
        const leftRows = Array.from(leftBody.rows);
        const rightRows = Array.from(rightBody.rows);
        for (const row of [...leftRows, ...rightRows]) {
          row.style.height = "";
          Array.from(row.cells).forEach(cell => { cell.style.height = ""; });
        }
        const heights = leftRows.map((row, i) => Math.max(row.getBoundingClientRect().height, rightRows[i].getBoundingClientRect().height));
        leftRows.forEach((row, i) => {
          for (const r of [row, rightRows[i]]) {
            r.style.height = `${heights[i]}px`;
            Array.from(r.cells).forEach(cell => { cell.style.height = `${heights[i]}px`; });
          }
        });
        if (ghostLeft && ghostRight && you) {
          const height = you.getBoundingClientRect().height;
          for (const g of [ghostLeft, ghostRight]) {
            g.querySelectorAll<HTMLTableCellElement>("tbody th, tbody td").forEach(cell => { cell.style.height = `${height}px`; });
          }
        }
      };
      alignRows();
      if (leftBody && rightBody) {
        const leftRows = Array.from(leftBody.children) as HTMLElement[];
        const rightRows = Array.from(rightBody.children) as HTMLElement[];
        const setHover = (i: number, on: boolean): void => {
          leftRows[i]?.classList.toggle("tm-hover", on);
          rightRows[i]?.classList.toggle("tm-hover", on);
        };
        for (const [rows, pane] of [[leftRows, leftBody], [rightRows, rightBody]] as const) {
          pane.onmouseover = (ev: Event): void => {
            const tr = (ev.target as HTMLElement).closest("tr");
            const i = tr ? rows.indexOf(tr) : -1;
            if (i >= 0) setHover(i, true);
          };
          pane.onmouseout = (ev: Event): void => {
            const tr = (ev.target as HTMLElement).closest("tr");
            const i = tr ? rows.indexOf(tr) : -1;
            if (i >= 0) setHover(i, false);
          };
        }
      }
      // vertical + horizontal lockstep (He: the left pane MUST scroll the tiles): the
      // right pane is the only real scroller; the left pane never scrolls itself (its
      // sticky thead lagged one frame under a programmatic scrollTop) — wheel input over
      // it is FORWARDED into the right pane and the tbody follows via transform, which
      // the compositor applies without any per-frame sticky repositioning.
      if (rightPane && leftBody && leftPane) {
        if (wheelForward) leftPane.removeEventListener("wheel", wheelForward);
        if (scrollSync) rightPane.removeEventListener("scroll", scrollSync);
        wheelForward = (ev: WheelEvent): void => {
          ev.preventDefault();
          // pass #82: forward only the DOMINANT axis — mice emit tiny diagonal noise on
          // every tick and forwarding it verbatim made the tiles "randomly snap" left
          if (Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) rightPane.scrollLeft += ev.deltaX;
          else rightPane.scrollTop += ev.deltaY;
        };
        scrollSync = (): void => {
          leftBody.style.transform = `translateY(${-rightPane.scrollTop}px)`;
          // pass #83/#88: the ghost's tile strip rides the same horizontal offset — its
          // columns stay glued to the headers above ("a real column, not a hard merge")
          const tiles = host.querySelector<HTMLElement>(".tm-lb-ghost-tiles");
          if (tiles) tiles.style.transform = `translateX(${-rightPane.scrollLeft}px)`;
          syncGhosts?.();
        };
        leftPane.addEventListener("wheel", wheelForward, { passive: false });
        rightPane.addEventListener("scroll", scrollSync);
        // the right pane's horizontal scrollbar costs it ~10 px of viewport the left
        // pane doesn't lose — without this the left edge shows a sliver of the next row
        // the right pane can't (He: "why did it just draw another row")
        leftPane.style.paddingBottom = `${Math.max(0, rightPane.offsetWidth - rightPane.clientWidth)}px`;
        scrollSync();
      }
      // your verdicted tiles jump to the problem's AC submissions (contest scope)
      rightBody?.querySelectorAll<HTMLButtonElement>("button[data-ac-jump]").forEach(td => {
        // pass #173: a real button — the browser fires click on Enter/Space natively;
        // the old td keydown wrapper would now double-fire.
        td.onclick = (): void => this.go("submissions", { scope: `contest:${key}`, problem: td.dataset.acJump ?? "", result: "AC" });
      });
      // pass #167 (He's queued 1.1.0 parity, re-implemented): other users' scored tiles
      // drill to that user's submissions on that problem via the GLOBAL public-submissions
      // list (/submissions?user=&problem=). The #99 shape routed into the contest scope,
      // but that feed is participation-only (normContest stamps every row as YOU, the
      // branch never refined by user, and the user field was hidden) — so an other-user
      // drill silently showed YOUR rows. Live probe 2026-11-13: the global feed carries
      // other users' contest submissions (public_practice excludes some), and user= +
      // problem= narrow it server-side; 0-point rows included (no result filter). The
      // filter survives refresh/back via the URL params. Yours keep the #77 AC jump.
      rightBody?.querySelectorAll<HTMLButtonElement>("button[data-drill]").forEach(td => {
        td.onclick = (): void => this.go("submissions", { scope: "global", problem: td.dataset.drill ?? "", user: td.dataset.drillUser ?? "" });
      });
      if (focusKey && focusTarget) {
        const next = Array.from(host.querySelectorAll<HTMLAnchorElement | HTMLButtonElement>("[data-lb-left] a, [data-lb-right] button, [data-lb-aggregate-body] a")).find(el =>
          el.closest<HTMLElement>("tr[data-lb-key]")?.dataset.lbKey === focusKey
          && (el.dataset.acJump ?? el.dataset.drill ?? el.getAttribute("href")) === focusTarget);
        next?.focus({ preventScroll: true });
      }
      if (stamp) stamp.textContent = t("rankings.updatedAt", { t: new Date().toLocaleTimeString(getLocale(), hour12Opt(this.prefs.timeFormat)) });
    };
    const head = problems.map((p, i) => {
      const label = probLabel(p, i);
      const body = `<span class="tm-lb-letter">${esc(label)}</span><small>${text("rankings.maxPoints", { n: fmtNum(p.points) })}</small>`;
      return `<th class="tm-lb-pcol" scope="col">${standalone ? `<span class="tm-lb-problem">${body}</span>` : `<button type="button" class="tm-lb-problem" data-lb-open="${esc(p.code)}" aria-label="${text("rankings.openProblem", { p: label })}" title="${text("rankings.openProblem", { p: label })}">${body}</button>`}</th>`;
    }).join("");
    const infoHead = `<thead><tr><th scope="col"><button type="button" class="tm-sort-h" data-lb-sort="server" title="${text("rankings.position")}">${text("rankings.contestRank")}${lbArrow("server")}</button></th><th scope="col">${text("rankings.participant")}</th><th scope="col">${text("rankings.totalScore")}</th><th scope="col"><button type="button" class="tm-sort-h" data-lb-sort="time" title="${text("rankings.sortBy")}">${text("subs.time")}${lbArrow("time")}</button></th></tr></thead>`;
    const infoCols = `<colgroup><col style="width:64px"><col style="width:280px"><col style="width:112px"><col style="width:144px"></colgroup>`;
    // pass #170: the Final/Live board toggle — rendered only for an ended contest
    // whose account carries can_view_ended_leaderboard (the server 403s the ?ended
    // fetch otherwise; hiding the control IS the honest gate UI).
    const boardToggle = standalone ? `<span class="tm-chip active">${text("rankings.boardFinal")}</span>` : isEnded && canEnded
      ? `<button type="button" class="tm-chip${boardMode === "final" ? " active" : ""}" data-lb-board="final" aria-pressed="${boardMode === "final"}">${text("rankings.boardFinal")}</button><button type="button" class="tm-chip${boardMode === "live" ? " active" : ""}" data-lb-board="live" aria-pressed="${boardMode === "live"}">${text("rankings.boardLive")}</button>`
      : "";
    const chips = `<div class="tm-chip-row" role="group" aria-label="${text("subs.scopeLabel")}">${standalone ? button("rankings.backContests", "back-contests") : `<button type="button" class="tm-chip active" aria-pressed="true">${text("subs.scopeContest")}</button>`}<button type="button" class="tm-chip" data-lb-global aria-pressed="false">${text("subs.scopeGlobal")}</button><button type="button" class="tm-button" data-lb-refresh>↻ ${text("common.refresh")}</button>${boardToggle}</div>`;
    // pass #80: page + card structure mirrors Official's Ranking page (He's reference):
    // eyebrow BẢNG XẾP HẠNG → h1 = contest name → subtitle; card head "Kết quả cuộc thi"
    // + counter; the Cập nhật-lúc row lives INSIDE the card, above the table.
    host.innerHTML = `<div class="tm-page-title tm-contest-head"><div><div class="tm-eyebrow">${text("rankings.eyebrow")}</div><h1>${esc(context.name)}</h1><p class="tm-muted">${text("rankings.desc")}</p></div>${chips}</div>
      <section class="tm-card tm-lb-card" aria-busy="false">
        <div class="tm-card-head"><h2>${text("rankings.contestTitle")}</h2><span class="tm-lb-count"></span></div>
        <div class="tm-lb-updated" data-lb-updated></div>
        <span class="tm-lb-status sr-only" role="status"></span><div data-lb-error></div>
        <p class="tm-lb-incomplete tm-muted" hidden>${text("rankings.incomplete")}</p>
        <div class="tm-lb-empty" hidden>${empty(denied ? "rankings.hidden" : "rankings.empty")}</div>
        <div class="tm-table-wrap tm-lb-aggregate" tabindex="0" role="region" aria-label="${text("rankings.region")}" hidden>
          <table class="tm-table tm-lb-table" style="width:600px;min-width:100%">${infoCols}${infoHead}<tbody data-lb-aggregate-body></tbody></table>
        </div>
        <div class="tm-lb-split">
          <div class="tm-lb-left"><table class="tm-table tm-lb-table" style="width:600px">${infoCols}${infoHead}<tbody data-lb-left></tbody></table><div class="tm-lb-ghost" data-lb-ghost aria-hidden="true" inert hidden></div></div>
          <div class="tm-lb-right-wrap"><div class="tm-lb-right" tabindex="0" role="region" aria-label="${text("rankings.region")}">
            <table class="tm-table tm-lb-table" style="width:${problems.length * 100}px;min-width:100%"><colgroup>${problems.map(() => `<col style="width:100px">`).join("")}</colgroup><thead><tr>${head}</tr></thead><tbody data-lb-right></tbody></table>
          </div><div class="tm-lb-ghost tm-lb-ghost-right" data-lb-ghost aria-hidden="true" inert hidden><div class="tm-lb-ghost-tiles"></div></div></div>
        </div>
      </section>`;
    const lbGlobal = host.querySelector<HTMLButtonElement>('[data-lb-global]');
    if (lbGlobal) lbGlobal.onclick = () => this.go("rankings", { scope: "global" });
    const lbBack = host.querySelector<HTMLButtonElement>('[data-action="back-contests"]');
    if (lbBack) lbBack.onclick = () => this.go("contests", back!);
    // pass #170: the board-mode chips swap the ?board= param and re-render
    host.querySelectorAll<HTMLButtonElement>("[data-lb-board]").forEach(b => b.onclick = () => {
      this.go("rankings", { ...Object.fromEntries(params), board: b.dataset.lbBoard === "final" ? "final" : "live" });
    });
    const lbRefresh = host.querySelector<HTMLButtonElement>('[data-lb-refresh]')!;
    const card = host.querySelector<HTMLElement>(".tm-lb-card")!;
    const refreshStatus = host.querySelector<HTMLElement>(".tm-lb-status")!;
    const refreshError = host.querySelector<HTMLElement>("[data-lb-error]")!;
    const refreshBoard = async (manual = false): Promise<void> => {
      if (!alive() || boardBusy) return;
      if (!permitted()) { this.endedRankingsMessage(host, back!); return; }
      boardBusy = true;
      if (manual) {
        lbRefresh.disabled = true;
        card.setAttribute("aria-busy", "true");
        refreshStatus.textContent = t("rankings.updating");
        refreshError.replaceChildren();
      }
      try {
        const lb = await fetchBoard(false);
        if (!alive()) return;
        if (!permitted()) { this.endedRankingsMessage(host, back!); return; }
        const metadata = lb && !Array.isArray(lb) && typeof lb === "object" ? lb as { rows?: unknown; problems?: unknown } : null;
        entries = metadata ? list(metadata.rows) : list(lb);
        if (metadata && Array.isArray(metadata.problems)) problems = list(metadata.problems) as ContestProblem[];
        paint();
      } catch (e) {
        if (alive() && manual) refreshError.innerHTML = errorBox(e);
      } finally {
        boardBusy = false;
        if (alive() && manual) {
          lbRefresh.disabled = false;
          card.setAttribute("aria-busy", "false");
          refreshStatus.textContent = "";
        }
      }
    };
    lbRefresh.onclick = () => { void refreshBoard(true); };
    host.querySelectorAll<HTMLButtonElement>("[data-lb-open]").forEach(b => {
      b.onclick = () => { if (alive()) this.go("workspace", { contest: key, code: b.dataset.lbOpen! }); };
    });
    host.querySelectorAll<HTMLButtonElement>("[data-lb-sort]").forEach(btn => btn.onclick = () => {
      const k = btn.dataset.lbSort ?? "server";
      order = order === k ? `${k}Rev` : k;
      write("delcc-tmath-lb-order", order);
      paint();
    });
    paint();
    let lastWidth = 0;
    const rowResize = new ResizeObserver(([entry]) => {
      if (!alive()) return;
      if (entry.contentRect.width !== lastWidth) {
        lastWidth = entry.contentRect.width;
        alignRows?.();
      }
      syncGhosts?.();
    });
    rowResize.observe(host.querySelector(".tm-lb-split")!);
    const poll = standalone ? null : window.setInterval(() => {
      if (!alive()) { window.clearInterval(poll!); return; }
      if (document.hidden || boardMode === "final") return;
      void refreshBoard();
    }, 30_000);
    const previous = this.disposeView;
    this.disposeView = () => { previous?.(); if (poll != null) window.clearInterval(poll); rowResize.disconnect(); };
  }

  // official ig: eg(value) persists + repaints; the menu updates trigger/check in place, then closes
  private wireThemeMenus(root: ParentNode): void {
    root.querySelectorAll<HTMLDetailsElement>(".tm-theme-menu-root").forEach(menu => {
      const summary = menu.querySelector<HTMLElement>("summary")!;
      menu.querySelectorAll<HTMLButtonElement>("[data-theme-choice]").forEach(b => b.onclick = () => {
        const v = b.dataset.themeChoice as Preferences["theme"];
        this.prefs.theme = v;
        // Repaint tokens in place: editor models, undo history and pending submissions survive.
        write("delcc-tmath-preferences", JSON.stringify(this.prefs)); applyPreferences(this.prefs);
        window.dispatchEvent(new Event("delcc-tmath-theme"));
        summary.innerHTML = themeTrigger(v);
        summary.setAttribute("aria-label", `${t("app.theme")}: ${themeLabel(v)}`);
        menu.querySelectorAll<HTMLButtonElement>("[data-theme-choice]").forEach(x => {
          const check = x.querySelector<HTMLElement>(".theme-check");
          if (check) check.hidden = x.dataset.themeChoice !== v;
        });
        menu.open = false;
      });
    });
  }

  private async account(host: HTMLElement, alive: () => boolean): Promise<void> {
    const params = new URLSearchParams(location.hash.split("?")[1] ?? "");
    const requested = params.get("user");
    const token = auth.accessToken()!;
    let session = this.user ?? {}, home: any = null;
    const own = !requested || requested === session.username;
    if (own) {
      const payloads = await Promise.allSettled([api.me(token),api.home(token)]);
      if (!alive()) return;
      if (payloads[0].status === "fulfilled") {
        const payload = payloads[0].value;
        session = {...payload,...(payload?.user ?? payload?.profile ?? {})};
      }
      if (payloads[1].status === "fulfilled") home = payloads[1].value;
    }
    const username = requested || session.username;
    const detail = username ? await raw(`/users/${encodeURIComponent(username)}`,{token}) : {};
    if (!alive()) return;
    const homeUser = home?.user ?? home?.profile;
    const u = own ? {...(homeUser?.username === username ? homeUser : {}),...session,...detail} : detail;
    const solved = list<string>(u.solved_problems), history = list(u.contest_history);
    let submissionCount = "—";
    if (own && username) {
      const suppliedCount = u.submission_count ?? u.stats?.submission_count;
      if (typeof suppliedCount === "number" && Number.isFinite(suppliedCount) && suppliedCount >= 0) submissionCount = String(suppliedCount);
      else {
        try {
          const mine = list(await api.submissions(token,{user:username,page:1,page_size:PAGE_SIZE}));
          submissionCount = mine.length === PAGE_SIZE ? `≥${mine.length}` : String(mine.length);
        } catch { /* unavailable data stays distinct from zero */ }
      }
    }
    if (!alive()) return;
    const name = String(u.display_name || u.displayName || u.username || "?");
    const ICONS: Record<string, string> = {
      solved: `<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>`,
      trophy: `<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/>`,
      code: `<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>`,
      zap: `<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>`,
    };
    const stat = (key: DictKey, value: unknown, hint = "", icon = "") => `<div class="tm-stat"${hint ? ` title="${esc(hint)}"` : ""}><span>${text(key)}</span><strong>${esc(typeof value === "number" && Number.isFinite(value) ? (fmtN(value, 2) ?? "—") : (value ?? "—"))}</strong>${icon ? `<svg class="tm-stat-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[icon] ?? ""}</svg>` : ""}</div>`;
    // Rating series straight from contest_history (official "Biến động Rate" card).
    const rated = (history.filter((c: any) => typeof c?.rating === "number" && Number.isFinite(c.rating)) as { rating: number; name?: string }[]).slice().reverse(); // API sends newest-first; chart/table math wants time order
    const fmtN = (v: unknown, maxDigits = 3) => typeof v === "number" && Number.isFinite(v) ? (v as number).toLocaleString(getLocale(), { maximumFractionDigits: maxDigits }) : null;
    const currentRate = typeof u.rating === "number" ? u.rating : (rated.length ? rated[rated.length - 1].rating : null);
    const bestRate = typeof u.max_rating === "number" ? u.max_rating : (rated.length ? Math.max(...rated.map(c => c.rating)) : null);
    const lastDelta = rated.length > 1 ? rated[rated.length - 1].rating - rated[rated.length - 2].rating : null;
    const orgs = [...new Map<string, any>([...(u.organization ? [u.organization] : []), ...(Array.isArray(u.organizations) ? u.organizations : [])]
      .map((o: any) => [String(o?.id ?? o?.name ?? ""), o] as [string, any])).values()]
      .map((o: any) => o?.name || o?.short_name).filter(Boolean) as string[];
    // same palette as ratingStyle() — one color language across the app (official -500 hexes)
    const rateColor = (v: number): string => v < 1000 ? "#6a7282" : v < 1300 ? "#00c758" : v < 1600 ? "#3080ff" : v < 1900 ? "#ac4bff" : v < 2400 ? "#fe6e00" : "#fb2c36";
    const fmtRate = (v: number): string => (v / 1000).toFixed(3);
    const deltas = rated.map((c, i) => i === 0 ? null : (c.rating as number) - (rated[i - 1].rating as number));
    // about pane renders the Markdown subset in ./md — escape-first, scheme-allow-listed (Q01)
    const mdInline = mdInlineRender;
    const rateCell = (v: number | null, delta = false) => {
      if (v === null) return `<strong>${esc("—")}</strong>`;
      if (delta) {
        const cls = v > 0 ? "tm-delta-up" : v < 0 ? "tm-delta-down" : "tm-delta-flat";
        const sign = v > 0 ? "+" : "";
        return `<strong class="${cls}">${sign}${fmtN(v) ?? v}</strong>`;
      }
      return `<strong${ratingStyle(v)}>${fmtRate(v)}</strong>`;
    };
    const rateStats = `<div class="tm-rating-stats"><div><small>${text("account.ratingNow")}</small>${rateCell(currentRate)}</div><div><small>${text("account.ratingBest")}</small>${rateCell(bestRate)}</div><div><small>${text("account.ratingLast")}</small>${rateCell(lastDelta, true)}</div></div>`;
    const rateTag = `<span class="tm-rate-count tm-muted">${esc(fmtN(rated.length) ?? "0")} ${text("account.ratedCount")}</span>`;

    const ratedRows = [...rated].reverse(); // official list: newest first
    const rateSection = (withChart: boolean): string => {
      const head = `<header class="tm-rating-head"><h2><svg class="tm-rate-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 7h6v6"/><path d="m22 7-8.5 8.5-5-5L2 17"/></svg>${text("account.ratingChartTitle")}</h2>${rateTag}</header><p class="tm-muted">${text("account.ratingChartDesc")}</p>`;
      const historyTable = `<details class="tm-rate-history"><summary>${text("account.rateHistory")} (${rated.length})</summary><div class="tm-table-wrap"><table class="tm-table"><thead><tr><th>${text("contests.title")}</th><th>${text("account.date")}</th><th>${text("account.rank")}</th><th>${text("account.rate")}</th><th>${text("account.delta")}</th></tr></thead><tbody>${ratedRows.map((c, ri) => { const ci = rated.length - 1 - ri; const d = deltas[ci]; return `<tr><td>${esc(c.name ?? "—")}</td><td>${esc(date((c as any).end_time))}</td><td>${esc((c as any).rank ?? "—")}</td><td${ratingStyle(c.rating)}>${esc(fmtRate(c.rating))}</td>${d === null ? `<td>—</td>` : `<td${d >= 0 ? ` class="up"` : ` class="down"`}>${d > 0 ? "+" : ""}${d}</td>`}</tr>`; }).join("")}</tbody></table></div></details>`;
      if (!withChart) return `<section class="tm-card tm-card-body">${head}${rateStats}<div class="tm-rating-empty"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg><p>${text("account.ratingEmpty")}</p><p class="tm-muted">${text("account.ratingEmptyHint")}</p></div></section>`;
      // official recharts look: y grid + band tint + segmented colored line + dot tooltips
      const W = 660, H = 230, LGUT = 46, RGUT = 12, TOP = 10, BOT = 28;
      const vals = rated.map(c => c.rating as number);
      const lo0 = Math.min(...vals), hi0 = Math.max(...vals);
      const stepRaw = [1250, 625, 250, 125, 50, 25].find(s => (hi0 - lo0) / s <= 4.5) ?? 25;
      const lo = Math.floor(lo0 / stepRaw) * stepRaw, hi = Math.ceil(hi0 / stepRaw) * stepRaw;
      const y = (v: number) => H - BOT - (v - lo) / Math.max(hi - lo, 1) * (H - TOP - BOT);
      const X = (i: number) => LGUT + (i / Math.max(vals.length - 1, 1)) * (W - LGUT - RGUT);
      const PCT = (i: number) => (X(i) / W * 100).toFixed(2);
      let grid = "", yl = "";
      for (let tv = lo; tv <= hi + 1e-9; tv += stepRaw) {
        grid += `<line x1="${LGUT}" y1="${y(tv).toFixed(1)}" x2="${W - RGUT}" y2="${y(tv).toFixed(1)}" class="tm-rate-grid"/>`;
        yl += `<span class="tm-rate-y" style="top:${(y(tv) / H * 100).toFixed(2)}%">${esc(fmtRate(tv))}</span>`;
      }
      // official area+stroke (carve TM/wM): TWO gradients in userSpaceOnUse over the
      // PLOT rect (top gridline -> baseline) — tier bands contribute stopColor at their
      // y-offset with HARD cuts. Pair order matters: at a shared boundary offset the
      // UPPER tier's stop must come FIRST (SVG keeps the last equal stop below the cut);
      // the pass-20 sort inverted every pair, flipping band colors one tier down.
      const tierStops = (opacityFor: (offset: number) => number): string => {
        if (hi - lo < 1e-9) return `<stop offset="0" stop-color="${rateColor(lo)}" stop-opacity="${opacityFor(0)}"/>`;
        const tiers: [number, string][] = [[1000, rateColor(999)], [1300, rateColor(1299)], [1600, rateColor(1599)], [1900, rateColor(1899)], [2400, rateColor(2399)], [Infinity, rateColor(2400)]];
        const stops: { off: number; color: string; bottom: boolean }[] = [];
        let min = -Infinity;
        for (const [max, color] of tiers) {
          const loB = Math.max(min, lo), hiB = Math.min(max, hi);
          if (hiB >= loB) {
            stops.push({ off: (hi - hiB) / (hi - lo), color, bottom: false });
            stops.push({ off: (hi - loB) / (hi - lo), color, bottom: true });
          }
          min = max;
        }
        stops.sort((a, b) => a.off - b.off || (a.bottom === b.bottom ? 0 : a.bottom ? -1 : 1));
        return stops
          .map(s => `<stop offset="${Math.min(1, Math.max(0, s.off)).toFixed(4)}" stop-color="${s.color}" stop-opacity="${opacityFor(s.off).toFixed(3)}"/>`).join("");
      };
      const areaDefs = `<defs><linearGradient id="tm-rate-fill" gradientUnits="userSpaceOnUse" x1="0" y1="${y(hi).toFixed(1)}" x2="0" y2="${(H - BOT).toFixed(1)}">${tierStops(off => 0.3 - off * 0.25)}</linearGradient><linearGradient id="tm-rate-stroke" gradientUnits="userSpaceOnUse" x1="0" y1="${y(hi).toFixed(1)}" x2="0" y2="${(H - BOT).toFixed(1)}">${tierStops(() => 1)}</linearGradient></defs>`;
      const pts = vals.map((v, i) => [Number(X(i)), Number(y(v))] as const);
      let smoothPath = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
      for (let i = 0; i < pts.length - 1; i++) {
        const p0 = pts[Math.max(0, i - 1)];
        const p1 = pts[i];
        const p2 = pts[i + 1];
        const p3 = pts[Math.min(pts.length - 1, i + 2)];
        const cp1x = p1[0] + (p2[0] - p0[0]) / 6;
        const cp1y = p1[1] + (p2[1] - p0[1]) / 6;
        const cp2x = p2[0] - (p3[0] - p1[0]) / 6;
        const cp2y = p2[1] - (p3[1] - p1[1]) / 6;
        smoothPath += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
      }
      const areaPath = `${smoothPath} L ${pts[pts.length - 1][0].toFixed(1)} ${(H - BOT).toFixed(1)} L ${pts[0][0].toFixed(1)} ${(H - BOT).toFixed(1)} Z`;
      const dotEls = rated.map((c, i) => `<circle class="tm-rate-hit" data-i="${i}" cx="${X(i).toFixed(1)}" cy="${y(vals[i]).toFixed(1)}" r="11" fill="transparent"/>`).join("");
      const nXL = Math.min(8, rated.length);
      const xlabels = Array.from({ length: nXL }, (_v, k) => {
        const i = Math.round(k * (rated.length - 1) / Math.max(nXL - 1, 1));
        const d = new Date((rated as any[])[i].end_time);
        if (Number.isNaN(d.getTime())) return "";
        const shift = k === 0 ? "translateX(0%)" : k === nXL - 1 ? "translateX(-100%)" : "translateX(-50%)";
        return `<span class="tm-rate-x" style="left:${PCT(i)}%;transform:${shift}">${String(d.getDate()).padStart(2, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}</span>`;
      }).join("");
      return `<section class="tm-card tm-card-body">${head}${rateStats}<div class="tm-rating-chart"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${text("account.ratingChartTitle")}">${areaDefs}<path d="${areaPath}" class="tm-rate-area" fill="url(#tm-rate-fill)"/>${grid}<path d="${smoothPath}" class="tm-rate-line" fill="none" stroke="url(#tm-rate-stroke)" stroke-width="2"/>${dotEls}</svg>${yl}${xlabels}<i class="tm-rate-hover" hidden></i><div class="tm-rate-tip" hidden></div></div>${historyTable}</section>`;
    };
    const ratingCard = rateSection(rated.length >= 2);
    const rankUrl = `#/rankings${username ? `?search=${encodeURIComponent(username)}` : ""}`;
    const subUrl = `#/submissions?scope=${own ? "" : "public_practice"}&user=${encodeURIComponent(username ?? "")}&problem=&result=`;
    host.innerHTML = this.pageTitle("account.eyebrow","account.title","account.desc","common.refresh") + `<div class="tm-account-grid"><div class="tm-account-side"><section class="tm-card tm-card-body"><div class="tm-profile-head">${avatarHtml(name, u.gravatar_hash ?? u.gravatarHash ?? (own ? (this.user?.gravatar_hash ?? this.user?.gravatarHash) : undefined) ?? cachedAvatar(String(u.username ?? username ?? "")), 80)}<h2${ratingStyle(u.rating)}>${esc(name)}</h2><p class="tm-muted"><button type="button" class="tm-handle-copy"${ratingStyle(u.rating)} title="${text("account.copyHandle")}" aria-label="${text("account.copyHandle")}">@${esc(u.username ?? username)}</button></p>${u.rank ? `<p class="tm-profile-rank"><span class="tm-badge">${esc(u.rank)}</span></p>` : ""}</div><dl class="tm-profile-dl"><dt class="tm-dl-row"><svg class="tm-dl-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>${text("account.rating")}</dt><dd${ratingStyle(u.rating)}><a href="${rankUrl}" class="tm-dl-link"><strong>${esc(u.rating ?? "—")}</strong></a></dd><dt class="tm-dl-row"><svg class="tm-dl-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>${text("account.submissions")}</dt><dd><a href="${subUrl}" class="tm-dl-link">${esc(submissionCount)}</a></dd><dt class="tm-dl-row"><svg class="tm-dl-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21h18"/><path d="M5 21V7l8-4v18"/><path d="M19 21V11l-6-4"/></svg>${text("account.orgs")}</dt><dd>${orgs.length ? `<ul class="tm-org-list">${orgs.map(o => `<li>${esc(o)}</li>`).join("")}</ul>` : "—"}</dd></dl></section><section class="tm-card tm-card-body tm-about-card"><h2 class="tm-section-title">${text("account.about")}</h2><div class="tm-md">${u.about ? "" : `<span class="tm-muted">${text("account.aboutEmpty")}</span>`}</div></section></div>
      <div class="tm-account-main"><section class="tm-account-stats"><h2 class="tm-section-title">${text("account.summary")}</h2><div class="tm-stat-grid">${stat("account.solved",u.problem_count ?? (Array.isArray(u.solved_problems) ? solved.length : null),"","solved")}${stat("account.joined",Array.isArray(u.contest_history) ? history.length : null,"","trophy")}${stat("account.points",u.points,"","code")}${stat("account.ratingPoints",u.performance_points,"","zap")}</div></section>${ratingCard}</div></div>`;

    const tip = host.querySelector<HTMLDivElement>(".tm-rate-tip");
    const wrap = host.querySelector<HTMLDivElement>(".tm-rating-chart");
    if (tip && wrap) {
      host.querySelectorAll<SVGCircleElement>(".tm-rate-hit").forEach(dot => {
        dot.addEventListener("mouseenter", () => {
          const i = Number(dot.dataset.i);
          const r: any = rated[i];
          const d = deltas[i];
          const col = rateColor(r.rating);
          tip.innerHTML = `<b>${esc(r.name ?? "—")}</b><br>${esc(date(r.end_time))} · ${text("account.rank")} ${esc(r.rank ?? "—")}${d === null ? "" : ` · <b class="${d >= 0 ? "up" : "down"}">${d > 0 ? "+" : ""}${d}</b>`}<br><i class="tm-rate-swatch" style="background:${col}"></i>${text("account.rating")} <b style="color:${col}">${esc(fmtRate(r.rating))}</b>`;
          const wr = wrap.getBoundingClientRect(), dr = dot.getBoundingClientRect();
          const dotX = dr.left + dr.width / 2 - wr.left;
          const dotY = dr.top - wr.top;
          tip.style.left = `${dotX}px`;
          tip.style.top = `${dotY}px`;
          if (dotX > wr.width * 0.72) tip.style.transform = "translate(calc(-100% + 14px), calc(-100% - 12px))";
          else if (dotX < wr.width * 0.28) tip.style.transform = "translate(-14px, calc(-100% - 12px))";
          else tip.style.transform = "translate(-50%, calc(-100% - 12px))";
          tip.hidden = false;
          // HTML overlay dot: SVG circles distort under preserveAspectRatio="none"
          const cx = Number(dot.getAttribute("cx") ?? 0), cy = Number(dot.getAttribute("cy") ?? 0);
          const hov = wrap.querySelector<HTMLElement>(".tm-rate-hover");
          if (hov) {
            hov.style.left = `${(cx / 660 * 100).toFixed(3)}%`;
            hov.style.top = `${(cy / 230 * 100).toFixed(3)}%`;
            hov.style.background = col;
            hov.hidden = false;
          }
        });
        dot.addEventListener("mouseleave", () => { tip.hidden = true; const hov = wrap.querySelector<HTMLElement>(".tm-rate-hover"); if (hov) hov.hidden = true; });
      });
    }

    host.querySelectorAll<HTMLImageElement>(".tm-avatar-img").forEach(img => img.onerror = () => img.remove());
    // QoL (pass #25): click the @handle to copy the bare username — the @ never
    // lands on the clipboard, matching how handles are typed into search boxes
    const handleBtn = host.querySelector<HTMLButtonElement>(".tm-handle-copy");
    if (handleBtn) handleBtn.onclick = async () => {
      const bare = String(u.username ?? username ?? "").trim().replace(/^@/, "");
      if (!bare) return;
      try { await navigator.clipboard.writeText(bare); } catch { return; }
      const was = handleBtn.textContent;
      handleBtn.textContent = `${t("common.copied")} @${bare}`;
      setTimeout(() => { if (handleBtn.isConnected) handleBtn.textContent = was; }, 1200);
    };
    // pass #83: About images load through the isolated shell fetch (asset_fetch) —
    // failures degrade to the plain-link form the fenced pass shipped
    const aboutRoot = host.querySelector<HTMLElement>(".tm-about-card .tm-md");
    if (aboutRoot) {
      if (u.about) mountAbout(aboutRoot, mdInline(String(u.about)));
      const stopLinks = wireProfileLinks(aboutRoot);
      const previous = this.disposeView;
      this.disposeView = () => { previous?.(); stopLinks(); };
    }
    // avatar via the public profile page (pass #27; audit: also covers the OWN view
    // when /me ships no hash — same bytes the site shows everyone, cached once)
    {
      const otherName = String(u.username ?? username ?? "");
      const wireHash = u.gravatar_hash ?? u.gravatarHash ?? (own ? (this.user?.gravatar_hash ?? this.user?.gravatarHash) : undefined);
      if (otherName && !wireHash && !cachedAvatar(otherName)) {
        void hydrateAvatars([otherName]).then(() => {
          if (!alive()) return;
          const h = cachedAvatar(otherName);
          const av = host.querySelector<HTMLElement>(".tm-profile-head .tm-avatar");
          if (!h || !av || av.querySelector("img")) return;
          av.insertAdjacentHTML("beforeend", avatarImg(h, 80));
          const img = av.querySelector("img");
          if (img) img.onerror = () => img.remove();
        });
      }
    }
  }
}
