// delcc-app/src/main.ts — Phase 1 flows, unthemed.
// login → contests → workspace → problem → submit → verdict poll.
// Layout toggle: "baseplate" (tabs, stable for v0.1.0a) vs "wip" (home grid) vs
// "tmath" boots its independent shell in ./tmath; baseplate/wip stay here.
import { api, humanError, ApiError, SessionChangedError, syncClientVersion } from "./lib/api";
import * as auth from "./lib/auth";
import { getLayout, openExternal } from "./lib/transport";
import { checkForUpdate, recordDownload } from "./lib/updater";
import * as cph from "./lib/cph";
import { watchVerdict } from "./lib/verdict";
import DOMPurify from "dompurify";
import { loadProfiles, initProfiles, saveProfiles, activeId, setActiveId, upsertProfile, type Profile } from "./lib/profiles";
import * as vault from "./lib/vault";

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const S: {
  contest: string | null;
  problem: any;
  mode: "contest" | "public" | null;
  part: number | null;
  layout: "baseplate" | "wip" | "tmath";
} = {
  contest: null, problem: null, mode: null, part: null, layout: "tmath",
};

// F09 view ownership: every open-problem/open-contest/logout bumps the generation;
// a continuation from an older generation may not paint state, run CPH saves, or
// submit. submitCtx is the context that produced the statement ON SCREEN — the
// submit button only ever acts on it, never on whatever S holds right now.
let viewGen = 0;
let submitCtx: { problem: any; contest: string | null; part: number | null; join: string } | null = null;
let cancelLegacyRun: (() => void) | null = null;
let cancelWatch: (() => void) | null = null;
function bumpView() {
  if (typeof invalidatePublicRequests === "function") invalidatePublicRequests();
  if (typeof invalidateSubmissions === "function") invalidateSubmissions();
  if (typeof contestListRequest !== "undefined") contestListRequest++;
  viewGen++;
  submitCtx = null;
  const stopWatch = cancelWatch;
  cancelWatch = null;
  stopWatch?.();
  cancelLegacyRun?.();
  return viewGen;
}

// contests view and problems view each carry a status span; keep both in sync.
function cmsgSet(t: string) {
  $("cmsg").textContent = t;
  const p = document.getElementById("pmsg"); if (p) p.textContent = t;
}

function msg(el: string, t: string, cls = "") { const e = $(el); e.textContent = t; e.className = cls; }

function showView(v: string) {
  const id = v.startsWith("#") ? v.slice(1) : v;
  document.querySelectorAll(".view").forEach((x) => x.classList.remove("active"));
  $(id).classList.add("active");
  document.querySelectorAll("nav.tabs button").forEach((x) => x.classList.remove("on"));
  const btn = document.querySelector(`nav.tabs button[data-v="${id}"]`) as HTMLElement;
  if (btn) btn.classList.add("on");
}

// ---------- Editor (lib/editor.ts, bundled Monaco, lazy) ----------
// lane 7: minimap/word-wrap persisted across sessions.
interface EdPrefs { minimap: boolean; wordWrap: "on" | "off" }
const EDITOR_PREFS_KEY = "delcc-editor-prefs";
function loadEditorPrefs(): EdPrefs {
  try {
    const raw = localStorage.getItem(EDITOR_PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      return { minimap: p.minimap !== false, wordWrap: p.wordWrap === "off" ? "off" : "on" };
    }
  } catch { /* private mode */ }
  return { minimap: true, wordWrap: "on" };
}
function saveEditorPrefs(p: EdPrefs) {
  try { localStorage.setItem(EDITOR_PREFS_KEY, JSON.stringify(p)); } catch { /* private mode */ }
}
let editorPrefs: EdPrefs = loadEditorPrefs();
function paintEditorPrefButtons() {
  const mm = $("edMinimap") as HTMLButtonElement | null, wr = $("edWrap") as HTMLButtonElement | null;
  if (mm) mm.className = editorPrefs.minimap ? "on" : "muted";
  if (wr) wr.className = editorPrefs.wordWrap === "on" ? "on" : "muted";
}

let edMod: typeof import("./lib/editor") | null = null;
async function initEditor(language: string, alive: () => boolean) {
  edMod = edMod ?? await import("./lib/editor");
  if (!alive()) return;
  edMod.mount($("monaco"), edMod.monacoLang(language), () => {
    const m2 = $("vmsg"); if (m2.className !== "err") m2.textContent = "";
    clearCaseResults();
  }, editorPrefs);
  paintEditorPrefButtons();
}
const getEditorValue = () => edMod?.getValue() ?? "";

// ---------- Render ----------
function render() {
  const t = auth.getToken();
  const app = $("app")!;
  app.innerHTML = `
  <nav class="tabs">
    ${S.layout === "wip" ? `<button data-v="home">home</button><button data-v="subs">submissions</button>` : ""}
    <button data-v="auth" class="${!t ? "on" : ""}">1 · auth</button>
    <button data-v="contests" class="${t ? "on" : ""}">2 · contests</button>
    <button data-v="problems">3 · problems <span class="muted">${esc(S.contest ?? "")}</span></button>
    <button data-v="solve">4 · solve</button>
    <button data-v="config">5 · config</button>
    ${S.layout !== "wip" ? `<button data-v="subs">6 · submissions</button>` : ""}
    <span id="who" class="muted">${t ? "in as " + esc(activeName()) : ""}</span>
    <button id="logout" ${t ? "" : "disabled"}>log out</button>
  </nav>
  <section id="v-auth" class="view ${!t ? "active" : ""}">
    ${
      S.layout === "wip"
      ? // WIP lane — stepped flow + saved profiles (sketches/login.png). Owned by the new-UI design.
      `<div id="brand"><b>delcc</b> <span class="muted">identifiers · Default profile · sketches/login.png</span></div>
    <h2>login as:</h2>
    <div class="row">
      <span id="pfp" class="pill">?</span>
      <select id="prof"></select>
      <button id="lockBtn" title="lock profile (password always required)">🔒</button>
    </div>
    <div id="profMsg" class="muted"></div>
    <h2>or:</h2>
    <div class="row">
      <span id="phaseLbl" class="muted">username</span>
      <input id="stepUser" placeholder="username" autocomplete="username">
      <input id="stepPass" type="password" placeholder="password" autocomplete="current-password" hidden>
      <button id="showPass" hidden>show</button>
      <button id="nextBtn" title="advance">&gt;</button>
    </div>
    <div class="row"><button id="loginBtn">log in</button></div>
    <div id="authmsg" class="err"></div>
    <div class="row"><button id="oauthBtn">log in with Google</button></div>`
      : // baseplate lane — plain login, no profile machinery.
      `<div id="brand"><b>delcc</b> <span class="muted">baseplate · plain login</span></div>
    <h2>login:</h2>
    <div class="row">
      <span class="muted">user</span>
      <input id="bpUser" placeholder="username" autocomplete="username">
      <span class="muted">pass</span>
      <input id="bpPass" type="password" placeholder="password" autocomplete="current-password">
      <button id="bpShow">show</button>
      <button id="bpLogin">log in</button>
    </div>
    <div class="row"><button id="oauthBtn">log in with Google</button></div>
    <div id="authmsg" class="err"></div>`
    }
  </section>
  <section id="v-contests" class="view ${t ? "active" : ""}">
    <h2>2 · contests — mine (API) + current (home feed)</h2>
    <div class="row"><input id="csearch" placeholder="search"><button id="reloadC" ${t ? "" : "disabled"}>reload contests</button><button id="cprev">‹</button><button id="cnext">›</button><span id="cpage" class="muted">p1</span><span id="cmsg" class="muted"></span></div>
    <div class="row"><input id="ckey" placeholder="contest key (direct open)"><button id="copen">open</button></div>
    <h2>now</h2>
    <table><tbody id="contestsNow"></tbody></table>
    <h2>mine</h2>
    <table><tbody id="contests"></tbody></table>
  </section>
  <section id="v-problems" class="view">
    <h2>3 · problems — join before submit</h2>
    <div class="row"><button id="reloadP" ${t ? "" : "disabled"}>reload public problems</button><button id="joinC" disabled>join contest</button><button id="leaveC" disabled>leave contest</button><span id="pmsg" class="muted">${S.contest ? "contest " + esc(S.contest) : ""}</span></div>
    <div class="row" id="pfilterRow">
      <input id="psearch" placeholder="search" title="server-side /problems?search=">
      <select id="ptype" title="server-side /problems?type=  (options from /problem-topics)"><option value="">type — all</option></select>
      <select id="pgroup" title="groups discovered while paging"><option value="">group — all</option></select>
    </div>
    <table><thead><tr><th>code</th><th>name · group</th><th>types</th><th>pts</th><th>solvers</th></tr></thead><tbody id="problems"></tbody></table>
    <div class="row" id="pScrollRow"><button id="pmore">load next page</button><span id="pstat" class="muted">—</span></div>
  </section>
  <section id="v-solve" class="view">
    <h2>4 · statement + submit</h2>
    <div id="stmt" class="muted">pick a problem.</div>
    <div class="row actions">
      <select id="lang"><option>CPP20</option><option>CPP17</option><option>CPP14</option><option>PY3</option></select>
      <button id="mathToggle" hidden title="flip every formula between rendered math and copyable raw TeX">math raw</button>
      <button id="edMinimap" class="muted" title="toggle the Monaco minimap">minimap</button>
      <button id="edWrap" class="muted" title="toggle word wrap">wrap</button>
      <button id="submit" disabled>submit</button>
      <span id="vmsg"></span>
    </div>
    <div id="monaco" style="height:340px;border:1px solid #333;border-radius:6px;margin-top:6px;"></div>
    <!-- CPH panel: barebones in both lanes; runner is shell-side, honest by construction. -->
    <div class="row" style="margin-top:14px;">
      <button id="cphToggle">CPH ▾</button>
      <span id="cphStatus" class="muted"></span>
      <span class="pill warn" title="results come from a LOCAL compile+run, never from the judge">mock — not judged</span>
    </div>
    <div id="cphPanel" hidden>
      <div class="row">
        <span class="muted">limit (ms)</span>
        <input id="cphLimit" type="number" min="100" max="10000" step="100" value="2000" style="width:80px;">
        <button id="cphAddCase">+ test case</button>
        <button id="cphRunAll">run all</button>
        <button id="cphImport">Import Official TC</button>
        <button id="cphImportMore" hidden>more past TCs</button>
        <button id="cphMock">Mock Submit</button>
        <span class="muted" title="java assumes a public class named Main">paste your own or import official TCs; java expects class Main</span>
      </div>
      <div id="cphCaseCount" class="muted" hidden></div>
      <div id="cphCaseSave" class="err" role="status" hidden></div>
      <div id="cphImportStatus" class="muted" role="status"></div>
      <div id="cphMockOut" class="muted" role="status" hidden></div>
      <pre id="cphCompileLog" class="err" hidden></pre>
      <div id="cphCases"></div>
    </div>
  </section>
  <section id="v-config" class="view">
    <h2>5 · config — profiles</h2>
    <div class="row">
      <select id="cfgProf"></select>
      <button id="cfgDelete">delete profile</button>
    </div>
    <div class="row">
      <input id="cfgLockPw" type="password" placeholder="new lock password">
      <button id="cfgShow">show</button>
      <button id="cfgSetLock">set lock password</button>
      <button id="cfgClearLock">remove lock</button>
    </div>
    <div id="cfgMsg" class="muted"></div>
  </section>

  <section id="v-subs" class="view">
    <h2>submissions</h2>
    <div class="row">
      <select id="sScope"><option value="">mine</option><option value="public_practice">public practice</option></select>
      <input id="sUser" placeholder="user" title="server-side /submissions?user=">
      <input id="sProblem" placeholder="problem code" title="server-side /submissions?problem=">
      <select id="sResult" title="server-side /submissions?result="><option value="">result — all</option></select>
      <select id="sPageSize" title="rows per page"><option value="10">10</option><option value="20">20</option><option value="30" selected>30</option><option value="50">50</option></select>
      <button id="reloadS" ${t ? "" : "disabled"}>reload</button>
      <button id="sprev">‹</button><button id="snext">›</button><span id="spage" class="muted">p1</span>
      <span id="smsg" class="muted"></span>
    </div>
    <table><thead><tr><th>#</th><th>problem</th><th>user</th><th>lang</th><th>result</th><th>pts</th><th>tc</th><th>time</th><th>mem</th></tr></thead><tbody id="subsBody"></tbody></table>
  </section>

  <!-- WIP home grid (sketches/home.png) -->
  <section id="v-home" class="view">
    <div class="home-wrap">
      <header class="home-top">
        <div id="homeLogo" class="pill" title="home shortcut">delcc</div>
        <nav class="home-tabs">
          <button data-h="problems">problems</button>
          <button data-h="contests">contests</button>
          <button data-h="submissions">submissions</button>
        </nav>
        <div class="home-right">
          <div id="homePfp" class="pill">?</div>
          <div id="homeName" class="muted">profile</div>
          <button id="homeLogout" ${t ? "" : "disabled"}>v</button>
        </div>
      </header>
      <div class="home-banner">
        <h2>Welcome back, <span id="homeUser"></span> — kinda thing idk but sane enough</h2>
      </div>
      <div class="home-grid">
        <div class="home-col">
          <div class="widget">
            <div class="widget-title">current contest</div>
            <div id="homeCurrent" class="widget-body muted">—</div>
          </div>
          <div class="widget">
            <div class="widget-title">recent contests</div>
            <div id="homeRecent" class="widget-body muted">—</div>
          </div>
        </div>
        <div class="home-col">
          <div class="widget wide">
            <div class="widget-title">rtc feed</div>
            <div id="homeRtc" class="widget-body muted">—</div>
          </div>
        </div>
        <div class="home-col">
          <div class="widget">
            <div class="widget-title">profile</div>
            <div id="homeProfile" class="widget-body"><div class="pill">?</div> <span class="muted">profile name</span></div>
          </div>
          <div class="widget">
            <div class="widget-title">clock</div>
            <div id="homeClock" class="widget-body muted">—</div>
          </div>
          <div class="widget">
            <div class="widget-title">public submissions</div>
            <div id="homeSubs" class="widget-body muted">—</div>
          </div>
        </div>
      </div>
    </div>
  </section>`;

  app.querySelectorAll("nav.tabs button").forEach((b) =>
    (b as HTMLElement).onclick = () => {
      const v = (b as HTMLElement).dataset.v!;
      if (v !== "auth" && v !== "config" && !auth.getToken()) {
        app.querySelectorAll(".view").forEach((x) => x.classList.remove("active"));
        $("v-auth").classList.add("active");
        app.querySelectorAll("nav.tabs button").forEach((x) => x.classList.remove("on"));
        (app.querySelector('nav.tabs button[data-v="auth"]') as HTMLElement).classList.add("on");
        msg("authmsg", "log in first — quick profile or the stepped flow.", "err");
        return;
      }
      app.querySelectorAll(".view").forEach((x) => x.classList.remove("active"));
      const map: any = { home: "v-home", subs: "v-subs", auth: "v-auth", contests: "v-contests", problems: "v-problems", solve: "v-solve", config: "v-config" };
      $(map[v]).classList.add("active");
      if (v === "config") paintCfg();
      if (v === "home") void loadHome();
      if (v === "subs") void loadSubs();
      app.querySelectorAll("nav.tabs button").forEach((x) => x.classList.remove("on"));
      b.classList.add("on");
    });

  wire();
}


// ---------- Wiring ----------
function wire() {
  wireAuth();
  ($("logout") as HTMLButtonElement).onclick = () => doLogout();
  ($("reloadC") as HTMLButtonElement).onclick = () => { cpage = 1; loadContests(); };
  const openKey = () => {
    const k = ($("ckey") as HTMLInputElement).value.trim();
    if (k) openContest(k);
  };
  ($("copen") as HTMLButtonElement).onclick = openKey;
  ($("ckey") as HTMLInputElement).onkeydown = (e) => {
    if (e.key === "Enter") { e.preventDefault(); openKey(); }
  };
  ($("cprev") as HTMLButtonElement).onclick = () => { if (cpage > 1) { cpage--; loadContests(); } };
  ($("cnext") as HTMLButtonElement).onclick = () => { cpage++; loadContests(); };
  ($("csearch") as HTMLInputElement).onkeydown = (e) => {
    if (e.key === "Enter") { e.preventDefault(); cpage = 1; loadContests(); }
  };
  ($("reloadP") as HTMLButtonElement).onclick = async () => {
    try {
      bumpView();
      cphResetFor(null);
      S.contest = null; S.mode = "public"; S.part = null; S.problem = null; joined = false;
      updateContestButtons();
      setPublicUI(true);
      await relaunchPublic();
    } catch (e) { ($("pmsg") as HTMLElement).textContent = humanError(e); }
  };
  // filters (public lane only): server replaces the list from page 1.
  ($("psearch") as HTMLInputElement).oninput = () => {
    invalidatePublicRequests();
    psearchTimer = window.setTimeout(() => void relaunchPublic(), 350);
  };
  ($("ptype") as HTMLSelectElement).onchange = () => void relaunchPublic();
  ($("pgroup") as HTMLSelectElement).onchange = () => void relaunchPublic();
  ($("pmore") as HTMLButtonElement).onclick = () => { pstate.started = true; void loadProblemsPage(); };
  // infinite scroll: sentinel row under the table pulls the next page.
  pstate.io?.disconnect();
  pstate.io = new IntersectionObserver((ents) => {
    for (const en of ents) {
      if (en.isIntersecting) void loadProblemsPage();
    }
  }, { rootMargin: "260px" });
  pstate.io.observe($("pScrollRow"));
  ($("submit") as HTMLButtonElement).onclick = onSubmit;
  ($("lang") as HTMLSelectElement).onchange = () => {
    const v = ($("lang") as HTMLSelectElement).value;
    try { localStorage.setItem("delcc-lang-pref", v); } catch { /* private mode */ }
    if (edMod) edMod.setLang(edMod.monacoLang(v));
    clearCaseResults();
    paintCphStatus();
  };
  ($("mathToggle") as HTMLButtonElement).onclick = () => {
    const b = $("mathToggle") as HTMLButtonElement;
    if (mathAutoSkipped) { // big statement — first click here is "render it now", not "go raw"
      mathAutoSkipped = false; mathRendered = true;
      void applyMathMode().then(() => { b.textContent = "math raw"; });
      return;
    }
    mathRendered = !mathRendered; // per-view only — not persisted, see the declaration above
    b.textContent = mathRendered ? "math raw" : "math rendered";
    void applyMathMode();
  };
  ($("edMinimap") as HTMLButtonElement).onclick = () => {
    editorPrefs = { ...editorPrefs, minimap: !editorPrefs.minimap };
    saveEditorPrefs(editorPrefs); paintEditorPrefButtons(); edMod?.setPrefs(editorPrefs);
  };
  ($("edWrap") as HTMLButtonElement).onclick = () => {
    editorPrefs = { ...editorPrefs, wordWrap: editorPrefs.wordWrap === "on" ? "off" : "on" };
    saveEditorPrefs(editorPrefs); paintEditorPrefButtons(); edMod?.setPrefs(editorPrefs);
  };
  wireCph();
  wireConfig();
  ($("joinC") as HTMLButtonElement).onclick = async () => {
    if (!S.contest) return;
    await openContest(S.contest);
  };
  ($("leaveC") as HTMLButtonElement).onclick = async () => {
    const contest = S.contest, generation = viewGen, session = auth.sessionVersion();
    if (!contest) return;
    const alive = () => generation === viewGen && session === auth.sessionVersion() && S.contest === contest;
    const button = $("leaveC") as HTMLButtonElement;
    button.disabled = true;
    try {
      if (joined) await api.leave(auth.accessToken()!, contest);
    } catch (e) { if (alive()) { button.disabled = false; cmsgSet(humanError(e)); } return; }
    if (!alive()) return;
    cmsgSet("left — public list below");
    ($("reloadP") as HTMLButtonElement).click();
  };
  wireHome();
}

function wireHome() {
  $("v-home")?.querySelectorAll("nav.home-tabs button").forEach((b) =>
    (b as HTMLElement).onclick = () => {
      const h = (b as HTMLElement).dataset.h;
      if (h === "contests") { showView("#v-contests"); void loadContests(); }
      else if (h === "problems") { showView("#v-problems"); if (!pstate.started) ($("reloadP") as HTMLButtonElement).click(); }
      else if (h === "submissions") { showView("#v-subs"); void loadSubs(); }
    });
  ($("homeLogo") as HTMLElement).onclick = () => { showView("#v-home"); void loadHome(); };
  ($("homeLogout") as HTMLButtonElement).onclick = () => doLogout();
  ($("reloadS") as HTMLButtonElement).onclick = () => { subsState.page = 1; void loadSubs(); };
  ($("sprev") as HTMLButtonElement).onclick = () => { if (subsState.page > 1) { subsState.page--; void loadSubs(); } };
  ($("snext") as HTMLButtonElement).onclick = () => { subsState.page++; void loadSubs(); };
  const sResult = $("sResult") as HTMLSelectElement;
  sResult.innerHTML += Object.keys(VERDICT).map((k) => `<option value="${k}">${esc(VERDICT[k])} (${k})</option>`).join("");
  const refilter = () => {
    invalidateSubmissions();
    subsSearchTimer = window.setTimeout(() => { subsState.page = 1; void loadSubs(); }, 350);
  };
  ($("sUser") as HTMLInputElement).oninput = refilter;
  ($("sProblem") as HTMLInputElement).oninput = refilter;
  ($("sScope") as HTMLSelectElement).onchange = () => { subsState.page = 1; void loadSubs(); };
  sResult.onchange = () => { subsState.page = 1; void loadSubs(); };
  ($("sPageSize") as HTMLSelectElement).onchange = () => { subsState.page = 1; void loadSubs(); };
  applySubsFilterPrefs(); // restore last session's filters before the first load
}

// lane 4: persisted subs-table filters — restored at boot, saved on every load.
const SUBS_FILTERS_KEY = "delcc-subs-filters";
interface SubsFilterPrefs { scope: string; user: string; problem: string; result: string; pageSize: string }
function readSubsFilterInputs(): SubsFilterPrefs {
  return {
    scope: ($("sScope") as HTMLSelectElement).value,
    user: ($("sUser") as HTMLInputElement).value,
    problem: ($("sProblem") as HTMLInputElement).value,
    result: ($("sResult") as HTMLSelectElement).value,
    pageSize: ($("sPageSize") as HTMLSelectElement).value,
  };
}
function saveSubsFilterPrefs() {
  try { localStorage.setItem(SUBS_FILTERS_KEY, JSON.stringify(readSubsFilterInputs())); } catch { /* private mode */ }
}
function clearSubsFilterPrefs() {
  try { localStorage.removeItem(SUBS_FILTERS_KEY); } catch { /* private mode */ }
}
function applySubsFilterPrefs() {
  let p: Partial<SubsFilterPrefs> | null = null;
  try { const raw = localStorage.getItem(SUBS_FILTERS_KEY); if (raw) p = JSON.parse(raw); } catch { /* ignore */ }
  if (!p) return;
  if (p.scope != null) ($("sScope") as HTMLSelectElement).value = p.scope;
  if (p.user) ($("sUser") as HTMLInputElement).value = p.user;
  if (p.problem) ($("sProblem") as HTMLInputElement).value = p.problem;
  if (p.result) ($("sResult") as HTMLSelectElement).value = p.result;
  if (p.pageSize) ($("sPageSize") as HTMLSelectElement).value = p.pageSize;
}

// ---------- WIP home grid: current / recent contests, rtc feed, profile, clock, public subs ----------
let clockTimer: number | null = null;
let homeRequestGeneration = 0;
const link = (k: string, label: string) => `<a href="#" data-k="${esc(k)}">${esc(label)}</a>`;
function bindContestLinks(host: HTMLElement) {
  host.querySelectorAll("a[data-k]").forEach((a) =>
    (a as HTMLElement).onclick = (e) => { e.preventDefault(); showView("#v-contests"); void openContest((a as HTMLElement).dataset.k!); });
}
async function loadHome(username?: string) {
  const t = auth.accessToken(); if (!t) return;
  const generation = ++homeRequestGeneration, session = auth.sessionVersion();
  const alive = () => generation === homeRequestGeneration && session === auth.sessionVersion();
  const name = username ?? activeName();
  $("homeUser").textContent = name; $("homeName").textContent = name;
  $("homePfp").textContent = (name[0] || "?").toUpperCase();
  $("homeProfile").innerHTML = `<div class="pill">${esc((name[0] || "?").toUpperCase())}</div> <span>${esc(name)}</span>`;
  if (clockTimer) clearInterval(clockTimer);
  const tick = () => { const el = document.getElementById("homeClock"); if (el) el.textContent = new Date().toLocaleString(); };
  tick(); clockTimer = window.setInterval(tick, 1000);
  try {
    const h: any = await api.home(t);
    if (!alive()) return;
    const cur = [...(h.current_contests || []), ...(h.future_contests || [])];
    $("homeCurrent").innerHTML = cur.length
      ? cur.slice(0, 6).map((c: any) => `<div>${link(c.key, c.name)} <span class="muted">${esc(String(c.start_time || "").slice(0, 16))}</span></div>`).join("")
      : "no current contest";
    bindContestLinks($("homeCurrent"));
    const rtc = [...(h.recent_comments || []).map((c: any) => `<div><b>${esc(c.author)}</b> on ${esc(c.page_title || c.page)} <span class="muted">${esc(c.time || "")}</span></div>`),
      ...(h.posts || []).map((p: any) => `<div>📰 ${esc(p.title)}</div>`)];
    $("homeRtc").innerHTML = rtc.slice(0, 12).join("") || "nothing yet";
  } catch (e) { if (alive()) $("homeCurrent").textContent = humanError(e); }
  try {
    const mine: any = await api.contests(t, { page: 1, page_size: 5 });
    if (!alive()) return;
    const arr = Array.isArray(mine) ? mine : (mine?.items || mine?.data || []);
    $("homeRecent").innerHTML = arr.length ? arr.map((c: any) => `<div>${link(c.key, c.name)}</div>`).join("") : "none joined yet";
    bindContestLinks($("homeRecent"));
  } catch (e) { if (alive()) $("homeRecent").textContent = humanError(e); }
  try {
    const subs = await api.submissions(t, { page_size: 8 });
    if (!alive()) return;
    $("homeSubs").innerHTML = subs.map((x: any) => `<div>#${esc(x.id)} ${esc(x.problem)} · ${esc(x.user)} · <b>${esc(x.result || x.status)}</b></div>`).join("") || "none";
  } catch (e) { if (alive()) $("homeSubs").textContent = humanError(e); }
}

const subsState: { page: number; openId: number | null } = { page: 1, openId: null };
let subsRequest = 0, subsDetailRequest = 0;
let subsSearchTimer: number | undefined;

function invalidateSubmissions() {
  clearTimeout(subsSearchTimer);
  subsSearchTimer = undefined;
  subsRequest++;
  subsDetailRequest++;
  subsState.openId = null;
}

async function loadSubs() {
  const t = auth.accessToken(); if (!t) return;
  invalidateSubmissions();
  const generation = subsRequest, session = auth.sessionVersion(), page = subsState.page;
  const alive = () => generation === subsRequest && session === auth.sessionVersion();
  $("smsg").textContent = "loading…";
  tb_closeDetail();
  try {
    const scope = ($("sScope") as HTMLSelectElement).value;
    const user = ($("sUser") as HTMLInputElement).value.trim();
    const problem = ($("sProblem") as HTMLInputElement).value.trim();
    const result = ($("sResult") as HTMLSelectElement).value;
    const pageSize = +($("sPageSize") as HTMLSelectElement).value || 30;
    const subs = await api.submissions(t, {
      page, page_size: pageSize,
      ...(scope ? { scope } : {}), ...(user ? { user } : {}),
      ...(problem ? { problem } : {}), ...(result ? { result } : {}),
    });
    if (!alive()) return;
    paintSubsTable(subs);
    ($("spage") as HTMLElement).textContent = "p" + page;
    $("smsg").textContent = `${subs.length} shown`;
    saveSubsFilterPrefs();
  } catch (e) {
    if (!alive()) return;
    $("smsg").textContent = humanError(e); $("subsBody").innerHTML = "";
    // a restored filter that 401s everywhere would otherwise keep reapplying itself forever —
    // drop it so the next visit starts from defaults instead of repeating the same dead end.
    if (e instanceof ApiError && e.status === 401) clearSubsFilterPrefs();
  }
}

function paintSubsTable(subs: any[]) {
  const tb = $("subsBody") as HTMLElement;
  // lane 4: "→ CPH" only makes sense on rows that are actually yours — public_practice
  // rows belong to other users and almost always have detail locked anyway.
  const mine = !($("sScope") as HTMLSelectElement).value;
  tb.innerHTML = subs.map((x: any) => {
    const tc = x.is_terminal === false && x.current_testcase != null ? `#${x.current_testcase}` : "";
    const toCph = mine ? ` <a class="muted" data-cph="${x.id}" data-pcode="${esc(x.problem)}" title="pull this submission's test cases into CPH">→ CPH</a>` : "";
    return `<tr><td><a data-sub="${x.id}">${esc(x.id)}</a></td><td>${esc(x.problem)}${toCph}</td><td>${esc(x.user_display_name || x.user)}</td>` +
      `<td class="muted">${esc(x.language || "")}</td><td>${esc(plain(x.result || x.status))}</td>` +
      `<td>${esc(x.points ?? "")}</td><td class="muted">${esc(tc)}</td><td class="muted">${esc(x.time ?? "")}</td><td class="muted">${esc(x.memory ?? "")}</td></tr>`;
  }).join("") || `<tr><td class="muted">none</td></tr>`;
  tb.querySelectorAll("a[data-sub]").forEach((a) =>
    (a as HTMLElement).onclick = (e) => { e.preventDefault(); void toggleSubDetail(+(a as HTMLElement).dataset.sub!, a.closest("tr")!); });
  tb.querySelectorAll("a[data-cph]").forEach((a) =>
    (a as HTMLElement).onclick = (e) => {
      e.preventDefault();
      const el = a as HTMLElement;
      void cphImportFromSubmission(+el.dataset.cph!, el.dataset.pcode!);
    });
}

// row click -> fetch + expand a detail row beneath it with per-case results. one open at a time.
async function toggleSubDetail(id: number, tr: Element) {
  const generation = ++subsDetailRequest, session = auth.sessionVersion();
  const alive = () => generation === subsDetailRequest && session === auth.sessionVersion() && subsState.openId === id;
  const next = tr.nextElementSibling;
  if (next?.classList.contains("sub-detail")) { next.remove(); subsState.openId = null; return; }
  tb_closeDetail();
  subsState.openId = id;
  const cols = tr.children.length;
  const row = document.createElement("tr");
  row.className = "sub-detail";
  row.innerHTML = `<td colspan="${cols}" class="muted">loading #${id}…</td>`;
  tr.after(row);
  try {
    const t = auth.accessToken()!;
    const scope = ($("sScope") as HTMLSelectElement).value || undefined;
    const d = await api.submission(t, id, scope);
    if (!alive()) return;
    if (d.can_view_detail === false || !d.cases?.length) {
      row.innerHTML = `<td colspan="${cols}">#${id} · ${esc(plain(d.result || d.status))}` +
        `${d.can_view_detail === false ? " — no case detail available for this submission." : " — no cases reported."}</td>`;
      return;
    }
    const caseRows = d.cases.map((c: any) =>
      `<tr><td>${esc(c.case_id ?? "")}</td><td class="muted">${esc(c.batch_id ?? "")}</td><td>${esc(plain(c.status))}</td>` +
      `<td class="muted">${esc(c.time ?? "")}</td><td class="muted">${esc(c.memory ?? "")}</td><td>${esc(c.points ?? "")}/${esc(c.total ?? "")}</td></tr>`).join("");
    row.innerHTML = `<td colspan="${cols}">` +
      `<div class="row"><b>#${esc(id)}</b> · ${esc(plain(d.result || d.status))} · ${esc(d.case_points)}/${esc(d.case_total)}pts</div>` +
      `<table class="sub-cases"><thead><tr><th>case</th><th>batch</th><th>status</th><th>time</th><th>mem</th><th>pts</th></tr></thead><tbody>${caseRows}</tbody></table>` +
      `</td>`;
  } catch (e) {
    if (!alive()) return;
    row.innerHTML = `<td colspan="${cols}" class="err">${esc(humanError(e))}</td>`;
  }
}
function tb_closeDetail() { $("subsBody")?.querySelector(".sub-detail")?.remove(); }

// ---------- Google sign-in (both lanes; password stays the primary path) ----------
let gAbort: AbortController | null = null;
function wireGoogle() {
  const btn = document.getElementById("oauthBtn") as HTMLButtonElement | null;
  if (!btn) return;
  btn.onclick = async () => {
    if (gAbort) { gAbort.abort(); return; }              // second click cancels
    const controller = new AbortController();
    gAbort = controller;
    // pass #141 (wave-8 W8-03): the Google completion used to seed UNCONDITIONALLY —
    // a sign-in that finished AFTER a password login (or a logout) overwrote the newer
    // session or resurrected an authenticated one. The session version is captured at
    // start and re-checked immediately before seed; a mismatch means newer auth intent
    // won while Google was polling, and the late token is dropped. bpLogin and doLogout
    // additionally abort the pending poll outright.
    const sessionAtStart = auth.sessionVersion();
    let ownedSession = sessionAtStart;
    const alive = () => gAbort === controller && !controller.signal.aborted && auth.sessionVersion() === ownedSession;
    btn.textContent = "cancel Google sign-in";
    msg("authmsg", "starting Google sign-in…", "muted");
    try {
      const { googleLogin, GoogleAbort } = await import("./lib/google");
      let tok;
      try {
        tok = await googleLogin({
          signal: controller.signal,
          onStatus: (x) => { if (alive()) msg("authmsg", x, "muted"); },
          onUrl: (u) => void openExternal(u).then((ok) =>
            { if (alive()) msg("authmsg", ok ? "browser opened — finish the Google sign-in there." : "couldn't open a browser — open this link yourself: " + u, "muted"); }),
        });
      } catch (e) {
        if (e instanceof GoogleAbort) {
          if (gAbort === controller && auth.sessionVersion() === ownedSession) msg("authmsg", "google sign-in cancelled.", "muted");
          return;
        }
        throw e;
      }
      if (!alive()) return;
      authedId = null;                                    // login must not write into the previous profile
      auth.seed(tok);
      ownedSession = auth.sessionVersion();
      const seededToken = auth.getToken();
      if (!seededToken) throw new Error("Google sign-in returned an invalid token.");
      const me: any = await api.me(seededToken.access_token).catch(() => null);
      if (!alive()) return;
      // A refresh during /me can rotate the pair without changing session ownership.
      const token = auth.getToken();
      if (!token) return;
      const name: string = me?.username ?? me?.user?.username ?? "google";
      if (S.layout === "wip") {
        let p = profiles.find((x) => x.username === name);
        if (!p) p = { id: "p-" + Date.now().toString(36), username: name, locked: false, lockHash: null, savedPwEnc: null, needsReauth: false, token } as Profile;
        else { p.token = token; p.needsReauth = false; }
        setProfList(upsertProfile(profList(), p)); setActiveId(p.id); authedId = p.id;
        paintProfiles();
      }
      msg("authmsg", "");
      await afterLogin(name);
    } catch (e) { if (alive()) msg("authmsg", humanError(e), "err"); }
    finally { if (gAbort === controller) { gAbort = null; btn.textContent = "log in with Google"; } }
  };
}

// ---------- Auth (Default profile, sketches/login.png) ----------
let joined: boolean = false;

function updateContestButtons() {
  const ok = S.contest != null && joined;
  ($("joinC") as HTMLButtonElement).disabled = !S.contest || ok;
  ($("leaveC") as HTMLButtonElement).disabled = !S.contest;
  ($("submit") as HTMLButtonElement).disabled = !submitCtx || submitCtx.problem !== S.problem
    || (submitCtx.join === "contest" && (!ok || submitCtx.contest !== S.contest));
}

async function openContest(key: string) {
  const gen = bumpView();
  cmsgSet("joining " + key + "…");
  invalidatePublicRequests();
  cphResetFor(null);
  const session = auth.sessionVersion();
  const alive = () => gen === viewGen && session === auth.sessionVersion() && S.contest === key;
  S.contest = key; S.mode = "contest"; S.part = null; joined = false; S.problem = null;
  updateContestButtons();
  setPublicUI(false); // contest lane: fixed list, filters off
  $("problems").replaceChildren();
  const t = auth.accessToken()!;
  try {
    const j: any = await api.join(t, key);
    if (!alive()) return;
    S.part = j.participation_id ?? j.id ?? null;
    joined = true;
    cmsgSet("joined " + key);
    showView("#v-problems");
  } catch (e) {
    if (!alive()) return;
    const msg2 = humanError(e);
    if (/already joined|already participated|participation exists|already in/i.test(msg2)) {
      joined = true;
      cmsgSet("already in " + key);
      showView("#v-problems");
    } else {
      cmsgSet("join failed: " + msg2);
      joined = false;
      updateContestButtons();
      return;
    }
  }
  try {
    const list = await api.contestProblems(t, key);
    if (!alive()) return;
    const arr = Array.isArray(list) ? list : ((list as any).items || (list as any).data || []);
    renderProblems(arr.map((p: any) => ({ ...p, _join: "contest" })));
  } catch (e) { if (alive()) cmsgSet(humanError(e)); }
  if (!alive()) return;
  try { await api.workspace(t, key); } catch { /* workspace optional */ }
  if (alive()) updateContestButtons();
}

// ---------- Auth wiring (baseplate: plain login) ----------
let profiles: Profile[] = loadProfiles();

async function bpLogin(username: string, pw: string) {
  msg("authmsg", "");
  if (!username || !pw) { msg("authmsg", "username and password. that's all baseplate asks.", "err"); return; }
  const attempt = ++legacyLoginGeneration, view = viewGen;
  let session = auth.sessionVersion();
  const alive = () => attempt === legacyLoginGeneration && view === viewGen && session === auth.sessionVersion();
  gAbort?.abort(); // pass #141 (W8-03): a password login outranks a pending Google poll
  try {
    const pending = auth.login(username, pw);
    session = auth.sessionVersion();
    await pending;
    if (!alive() || !auth.getToken()) return;
    await afterLogin(username);
  } catch (e) { if (alive()) msg("authmsg", humanError(e), "err"); }
}

function wireAuthSimple() {
  const u = $("bpUser") as HTMLInputElement;
  const p = $("bpPass") as HTMLInputElement;
  const show = $("bpShow") as HTMLButtonElement;
  show.textContent = "show";
  show.onclick = () => {
    p.type = p.type === "password" ? "text" : "password";
    show.textContent = p.type === "password" ? "show" : "hide";
  };
  const go = () => void bpLogin(u.value.trim(), p.value);
  ($("bpLogin") as HTMLButtonElement).onclick = go;
  p.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); go(); } };
  u.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); p.focus(); } };
  // stored sessions resume via the boot legacy path; nothing else to do here.
}

// ---------- Auth wiring (wip: Default profile, sketches/login.png) ----------
let phase: "user" | "pass" = "user";
let pendingUnlock: string | null = null;
let pendingLockPw: string | null = null; // bridges the two-step unlock so step 2 can (re-)encrypt savedPwEnc

let authedId: string | null = null; // profile that owns the live session
let legacyLoginGeneration = 0;
let legacyProfileActionGeneration = 0;

function legacyProfileActionOwner() {
  const action = ++legacyProfileActionGeneration, view = viewGen;
  const session = auth.sessionVersion(), login = legacyLoginGeneration;
  const active = activeId(), owner = authedId;
  return (selection = active) => action === legacyProfileActionGeneration
    && view === viewGen && session === auth.sessionVersion()
    && login === legacyLoginGeneration && owner === authedId && selection === activeId();
}
auth.onTokenChange((t) => {
  if (auth.currentSaveKind() === "fresh") { authedId = null; return; }
  if (!t || !authedId) return;
  const p = profiles.find((x) => x.id === authedId);
  if (p) { p.token = t; p.needsReauth = false; return setProfList(upsertProfile(profList(), p)); }
});

// logout must also kill the profile's stored token, else render() -> wireAuth() logs straight back in.
async function doLogout() {
  bumpView(); // F09: in-flight open/submit continuations die with the session
  gAbort?.abort(); // pass #141 (W8-03): a pending Google poll must not resurrect a session after logout
  const p = profiles.find((x) => x.id === authedId);
  const profileCleared = p ? (p.token = null, setProfList(upsertProfile(profList(), p))) : Promise.resolve(true);
  authedId = null;
  const clearing = auth.logout();
  const session = auth.sessionVersion();
  const cleared = await Promise.all([clearing, profileCleared]);
  // A second deletion may have queued another complete profile snapshot while
  // the first deletion/logout waited. Drain through the newest snapshot before
  // replacing its status nodes, so a late failure remains visible after render.
  let pending = legacyProfileSave;
  while (pending) {
    const durable = await pending;
    if (session !== auth.sessionVersion() || auth.accessToken()) return;
    cleared[1] = durable; // the latest full snapshot covers earlier profile writes
    if (pending === legacyProfileSave) break;
    pending = legacyProfileSave;
  }
  if (session !== auth.sessionVersion() || auth.accessToken()) return;
  cphResetFor(null);
  S.contest = S.problem = null; S.mode = null; S.part = null; joined = false;
  // public lane: drop accumulated pages so the next login starts clean
  resetLegacyLists();
  render();
  if (!cleared.every(Boolean)) msg("authmsg", "Local credential deletion failed. A saved login may return after restart; retry logout before closing.", "err");
}

async function resumeProfile(p: Profile) {
  p = { ...p };
  const attempt = ++legacyLoginGeneration, view = viewGen;
  auth.seed(p.token);
  authedId = p.id;
  const session = auth.sessionVersion();
  const alive = () => attempt === legacyLoginGeneration && view === viewGen && session === auth.sessionVersion();
  // validates + rotates; listener persists the new pair. A refresh failure is
  // ambiguous (contract has no definitive invalid-refresh response) — keep the
  // credentials and let one authenticated read decide whether the session is dead.
  let dead = false;
  try { await auth.silentRefresh(); }
  catch (e) {
    if (!alive() || e instanceof SessionChangedError) return; // another login/logout owns the session now
    try { await api.me(auth.accessToken()!); }
    catch (e2) {
      if (!alive() || e2 instanceof SessionChangedError) return;
      dead = e2 instanceof ApiError && e2.status === 401;
    }
  }
  if (!alive()) return;
  if (dead) {
    authedId = null;
    p.needsReauth = true; p.token = null;
    setProfList(upsertProfile(profList(), p)); paintProfiles();
    setPhase("pass", passPromptFor(p));
    msg("authmsg", "session expired — password again.", "err");
    showView("#v-auth");
    return;
  }
  await afterLogin(p.username);
}

function profList(): Profile[] { return profiles; }
let legacyProfileSave: Promise<boolean> | null = null;
function setProfList(l: Profile[]): Promise<boolean> { profiles = l; return legacyProfileSave = saveProfiles(l); }
function activeProfile(): Profile | undefined {
  return profiles.find((x) => x.id === activeId()) ?? profiles[0];
}
function activeName(): string { return activeProfile()?.username ?? ""; }

function paintProfiles() {
  const sel = $("prof") as HTMLSelectElement;
  const cur = activeId();
  sel.innerHTML = profiles.map((p) => {
    const marks = `${p.locked ? " 🔒" : ""}${p.needsReauth ? " ⚠" : ""}`;
    return `<option value="${esc(p.id)}" ${p.id === cur ? "selected" : ""}>${esc(p.username)}${marks}</option>`;
  }).join("") || `<option value="">(no saved profiles yet)</option>`;
  const p = profiles.find((x) => x.id === (sel.value || cur));
  ($("pfp") as HTMLElement).textContent = (p?.username || "?").slice(0, 1).toUpperCase();
  const pm = $("profMsg") as HTMLElement;
  if (p?.needsReauth) { pm.textContent = "⚠ stored token died — password again."; pm.className = "warn"; }
  else if (p?.locked) { pm.textContent = "🔒 locked — lock password opens it, login fills itself in."; pm.className = "muted"; }
  else { pm.textContent = ""; pm.className = "muted"; }
}

function setPhase(ph: "user" | "pass", label?: string) {
  phase = ph;
  const pEl = document.getElementById("stepPass") as HTMLInputElement | null;
  if (!pEl) return; // baseplate lane has no stepped flow
  pEl.hidden = ph === "user";
  ($("showPass") as HTMLButtonElement).hidden = ph === "user";
  ($("phaseLbl") as HTMLElement).textContent = ph === "user" ? "username" : (label ?? "password");
  if (ph === "pass" && !label) pEl.placeholder = "password";
  if (ph === "pass") pEl.focus();
}

function passPromptFor(p?: Profile): string {
  if (p?.locked && p.lockHash) return "lock password";
  if (p?.locked) return "new lock password";
  return "password";
}

async function afterLogin(username: string) {
  bumpView(); // fresh session — nothing from the previous one may still commit
  cphResetFor(null);
  const t = auth.getToken()!;
  const sp = $("stepPass") as HTMLInputElement | null; // baseplate lane has no stepped flow
  if (sp) sp.value = "";
  ($("who") as HTMLElement).textContent = "in as " + username + " · expires in " + t.access_expires_in + "s";
  ($("logout") as HTMLButtonElement).disabled = false;
  ($("reloadC") as HTMLButtonElement).disabled = false;
  ($("reloadP") as HTMLButtonElement).disabled = false;
  setPhase("user");
  joined = false;
  S.contest = null; S.problem = null; S.mode = null; S.part = null;
  resetLegacyLists();
  setPublicUI(true);
  updateContestButtons();
  if (S.layout === "wip") { showView("#v-home"); void loadHome(username); void loadContests(); return; }
  showView("#v-contests");
  await loadContests();
}

function wireAuth() {
  // baseplate: plain login, no profile machinery. machine lives in the wip lane.
  wireGoogle();
  if (S.layout !== "wip") { wireAuthSimple(); return; }
  paintProfiles();
  const sel = $("prof") as HTMLSelectElement;
  const uEl = $("stepUser") as HTMLInputElement;
  const pEl = $("stepPass") as HTMLInputElement;
  const cur = profiles.find((x) => x.id === activeId()) ?? profiles[0];
  if (cur) {
    uEl.value = cur.username;
    if (cur.token && !cur.locked && !cur.needsReauth) {
      setPhase("user");
      void resumeProfile(cur);
    } else setPhase("pass", passPromptFor(cur));
  }
  sel.onchange = () => {
    legacyProfileActionGeneration++;
    const p = profiles.find((x) => x.id === sel.value);
    if (!p) return;
    setActiveId(p.id);
    pendingUnlock = null;
    uEl.value = p.username;
    pEl.value = "";
    paintProfiles();
    if (p.token && !p.locked && !p.needsReauth) {
      void resumeProfile(p);
    } else setPhase("pass", passPromptFor(p));
  };
  ($("lockBtn") as HTMLButtonElement).onclick = async () => {
    const name = uEl.value.trim();
    if (!name) return;
    const owns = legacyProfileActionOwner();
    const password = pEl.value;
    const alive = () => owns() && uEl.value.trim() === name && pEl.value === password;
    let p = profiles.find((x) => x.username === name);
    if (p) p = { ...p }; // no live mutation while password hashing or verification is pending
    if (!p) {
      if (!pEl.value) {
        msg("authmsg", "type the lock password first — it guards the baked-in login.", "err");
        setPhase("pass", "new lock password");
        return;
      }
      p = { id: "p-" + Date.now().toString(36), username: name, locked: true,
            lockHash: await vault.hashLockPw(pEl.value), savedPwEnc: null, needsReauth: false, token: null };
      if (!alive()) return;
      pEl.value = "";
    } else if (!p.locked) {
      p.locked = true;
      if (pEl.value) {
        p.lockHash = await vault.hashLockPw(pEl.value);
        if (!alive()) return;
        p.savedPwEnc = null; pEl.value = "";
      }
      else if (!p.lockHash) {
        msg("authmsg", "type the lock password first — it guards the baked-in login.", "err");
        setPhase("pass", "new lock password");
        return;
      }
    } else if (p.lockHash) {
      // F03: removing an armed lock proves the lock password first — a click must
      // never strip the gate off a stored session.
      if (!pEl.value) { msg("authmsg", "type the lock password to remove the lock.", "err"); setPhase("pass", "lock password"); return; }
      const verified = await vault.verifyLockPw(pEl.value, p.lockHash);
      if (!alive()) return;
      if (!verified) { msg("authmsg", "wrong lock password — lock stays.", "err"); return; }
      p.locked = false; p.lockHash = null; p.savedPwEnc = null; // locking = forgetting — see lib/vault.ts
      pEl.value = "";
    } else {
      // locked but never armed (no hash): finish arming instead of dropping it bare
      if (!pEl.value) {
        msg("authmsg", "type the lock password first — it guards the baked-in login.", "err");
        setPhase("pass", "new lock password");
        return;
      }
      p.lockHash = await vault.hashLockPw(pEl.value);
      if (!alive()) return;
      pEl.value = "";
    }
    // A refresh can rotate credentials without changing session ownership.
    const current = profiles.find((x) => x.id === p.id);
    if (current) { p.token = current.token; p.needsReauth = current.needsReauth; }
    setActiveId(p.id); // select now; a delayed write must never replay this selection
    const durable = await setProfList(upsertProfile(profList(), p));
    if (!owns(p.id) || uEl.value.trim() !== name) return;
    paintProfiles(); setPhase("pass", passPromptFor(p));
    if (!durable) msg("authmsg", "Profile change is memory-only: saving failed. Retry before closing.", "err");
  };
  ($("showPass") as HTMLButtonElement).onclick = () => {
    pEl.type = pEl.type === "password" ? "text" : "password";
    ($("showPass") as HTMLButtonElement).textContent = pEl.type === "password" ? "show" : "hide";
  };
  ($("nextBtn") as HTMLButtonElement).onclick = () => {
    const p = profiles.find((x) => x.username === uEl.value.trim());
    if (phase === "user" && uEl.value.trim()) { pendingUnlock = null; setPhase("pass", passPromptFor(p)); }
    else void doStepLogin();
  };
  uEl.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      setPhase("pass", passPromptFor(profiles.find((x) => x.username === uEl.value.trim())));
    }
  };
  pEl.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); void doStepLogin(); } };
  ($("loginBtn") as HTMLButtonElement).onclick = () => doStepLogin();
}

async function doStepLogin() {
  msg("authmsg", "");
  const name = ($("stepUser") as HTMLInputElement).value.trim();
  const pwEl = $("stepPass") as HTMLInputElement;
  const pw = pwEl.value;
  if (!name) { msg("authmsg", "username first — type it, hit >, then password.", "err"); setPhase("user"); return; }
  if (!pw) { msg("authmsg", "password phase — type it, hit > again.", "err"); setPhase("pass", passPromptFor(profiles.find((x) => x.username === name))); return; }
  const attempt = ++legacyLoginGeneration, view = viewGen;
  let session = auth.sessionVersion();
  const alive = () => attempt === legacyLoginGeneration && view === viewGen && session === auth.sessionVersion();
  const login = async (password: string): Promise<boolean> => {
    if (!alive()) return false;
    const owner = authedId, credentials = auth.getToken();
    const pending = auth.login(name, password);
    session = auth.sessionVersion();
    try { await pending; }
    catch (e) {
      // Failed requests advance the intent version without replacing credentials.
      // Their cleanup must survive UI changes, but never clear a newer token.
      if (credentials && credentials === auth.getToken() && owner && owner === authedId
        && !profiles.some((p) => p.id === owner)) await doLogout();
      throw e;
    }
    return alive();
  };
  try {
    let p = profiles.find((x) => x.username === name);
    if (p) p = { ...p }; // crypto continuations never mutate the live profile before ownership is rechecked
    let usedSaved = false;
    let keyForSave: string | null = null; // lock password to (re-)encrypt savedPwEnc with, if applicable
    if (p?.locked && p.lockHash) {
      if (pendingUnlock !== name) {
        const verified = await vault.verifyLockPw(pw, p.lockHash);
        if (!alive()) return;
        if (!verified) throw new Error("wrong lock password.");
        const saved = p.savedPwEnc ? await vault.decryptWithLockPw(pw, p.savedPwEnc) : null;
        if (!alive()) return;
        if (!saved) {
          pendingUnlock = name;
          pendingLockPw = pw;
          pwEl.value = "";
          setPhase("pass", "account password");
          msg("authmsg", "lock opened — now the account password, one time.", "");
          return;
        }
        if (!(await login(saved))) return;
        usedSaved = true;
        keyForSave = pw;
      } else {
        if (!(await login(pw))) return;
        keyForSave = pendingLockPw;
        pendingUnlock = null; pendingLockPw = null;
      }
      pwEl.value = "";
    } else {
      if (!(await login(pw))) return;
    }
    if (!alive()) return;
    if (!p) {
      p = { id: "p-" + Date.now().toString(36), username: name, locked: false,
            lockHash: null, savedPwEnc: null, needsReauth: false, token: null };
    } else {
      // only a locked profile has a key to encrypt with; an unlocked one keeps nothing (lane 2).
      if (!usedSaved) p.savedPwEnc = (p.locked && keyForSave) ? await vault.encryptWithLockPw(keyForSave, pw) : null;
      if (!alive()) return;
    }
    const token = auth.getToken();
    if (!alive() || !token) return;
    p.token = token; p.needsReauth = false;
    setProfList(upsertProfile(profList(), p)); setActiveId(p.id); authedId = p.id;
    paintProfiles();
    await afterLogin(name);
  } catch (e) { if (alive()) msg("authmsg", humanError(e), "err"); }
}

// ---------- Config ----------
function paintCfg() {
  const sel = $("cfgProf") as HTMLSelectElement;
  const keep = sel.value;
  sel.innerHTML = profiles.map((p) =>
    `<option value="${esc(p.id)}">${esc(p.username)}${p.locked ? " 🔒" : ""}</option>`).join("")
    || `<option value="">(none)</option>`;
  if (profiles.some((p) => p.id === keep)) sel.value = keep;
}

function wireConfig() {
  paintCfg();
  ($("cfgShow") as HTMLButtonElement).onclick = () => {
    const i = $("cfgLockPw") as HTMLInputElement;
    i.type = i.type === "password" ? "text" : "password";
    ($("cfgShow") as HTMLButtonElement).textContent = i.type === "password" ? "show" : "hide";
  };
  ($("cfgDelete") as HTMLButtonElement).onclick = async () => {
    const id = ($("cfgProf") as HTMLSelectElement).value;
    if (!id) return;
    const owns = legacyProfileActionOwner(), status = $("cfgMsg");
    const session = auth.sessionVersion(), owner = authedId, credentials = auth.getToken();
    // Unrelated profile actions may supersede repainting, but cannot cancel
    // credential cleanup for this same authenticated session. A replacement
    // login installs a different token; pending/failed login intents retain the
    // old token object, while a refresh may rotate it within the same version.
    const ownsSession = () => owner === id && owner === authedId
      && (session === auth.sessionVersion() || (credentials !== null && credentials === auth.getToken()));
    const name = profiles.find((p) => p.id === id)?.username ?? id;
    const durable = await setProfList(profList().filter((p) => p.id !== id));
    if (ownsSession()) {
      if (activeId() === id) setActiveId(null);
      await doLogout();
      return;
    }
    if (!owns()) {
      status.textContent = durable ? `profile ${name} deleted.` : `Profile deletion for ${name} could not be saved. Retry before closing.`;
      status.className = durable ? "" : "err";
      return;
    }
    if (activeId() === id) setActiveId(null);
    paintCfg(); paintProfiles();
    msg("cfgMsg", durable ? "profile deleted." : "Profile deletion could not be saved. Retry before closing.", durable ? "" : "err");
  };
  ($("cfgSetLock") as HTMLButtonElement).onclick = async () => {
    const id = ($("cfgProf") as HTMLSelectElement).value;
    const v = ($("cfgLockPw") as HTMLInputElement).value;
    const original = profiles.find((x) => x.id === id);
    if (!original || !v) { msg("cfgMsg", "pick a profile and type the new lock password.", "err"); return; }
    const owns = legacyProfileActionOwner(), p = { ...original };
    p.locked = true; p.lockHash = await vault.hashLockPw(v);
    if (!owns() || ($("cfgProf") as HTMLSelectElement).value !== id || ($("cfgLockPw") as HTMLInputElement).value !== v) return;
    p.token = profiles.find((x) => x.id === id)?.token ?? null;
    p.needsReauth = profiles.find((x) => x.id === id)?.needsReauth ?? p.needsReauth;
    p.savedPwEnc = null; // new key — old savedPwEnc (if any) can't be decrypted with it, next login re-saves
    ($("cfgLockPw") as HTMLInputElement).value = "";
    const durable = await setProfList(upsertProfile(profList(), p));
    if (!owns()) return;
    paintCfg(); paintProfiles();
    msg("cfgMsg", durable ? `lock set on ${p.username}.` : "Lock change is memory-only: saving failed. Retry before closing.", durable ? "ok" : "err");
  };
  ($("cfgClearLock") as HTMLButtonElement).onclick = async () => {
    const id = ($("cfgProf") as HTMLSelectElement).value;
    const v = ($("cfgLockPw") as HTMLInputElement).value;
    const original = profiles.find((x) => x.id === id);
    if (!original) return;
    const owns = legacyProfileActionOwner(), p = { ...original };
    // F03 (site 2): removing an armed lock proves the lock password first.
    if (p.lockHash) {
      if (!v) { msg("cfgMsg", "type that profile's lock password to remove the lock.", "err"); return; }
      const verified = await vault.verifyLockPw(v, p.lockHash);
      if (!owns() || ($("cfgProf") as HTMLSelectElement).value !== id || ($("cfgLockPw") as HTMLInputElement).value !== v) return;
      if (!verified) { msg("cfgMsg", "wrong lock password — lock stays.", "err"); return; }
      ($("cfgLockPw") as HTMLInputElement).value = "";
    }
    p.locked = false; p.lockHash = null; p.savedPwEnc = null; // locking = forgetting — see lib/vault.ts
    p.token = profiles.find((x) => x.id === id)?.token ?? null;
    p.needsReauth = profiles.find((x) => x.id === id)?.needsReauth ?? p.needsReauth;
    const durable = await setProfList(upsertProfile(profList(), p));
    if (!owns()) return;
    paintCfg(); paintProfiles();
    msg("cfgMsg", durable ? `lock removed from ${p.username} — saved login was tied to it, log in again next time.` : "Lock change is memory-only: saving failed. Retry before closing.", durable ? "ok" : "err");
  };
}

// ---------- Contests ----------
let cpage = 1;
let contestListRequest = 0;

async function loadContests() {
  const generation = ++contestListRequest, session = auth.sessionVersion(), page = cpage, view = viewGen;
  const alive = () => generation === contestListRequest && session === auth.sessionVersion();
  cmsgSet("loading…");
  try {
    const t = auth.accessToken()!;
    const q = ($("csearch") as HTMLInputElement)?.value.trim();
    const list = await api.contests(t, { ...(q ? { search: q } : {}), page, page_size: 100 });
    if (!alive()) return;
    const arr = Array.isArray(list) ? list : ((list as any).items || (list as any).data || []);
    ($("contests") as HTMLElement).innerHTML = arr.map((c: any) => {
      const flags = [
        c.mode, c.is_rated ? "rated" : "", c.is_private ? "private" : "",
        c.is_exam_contest ? "exam" : "", c.is_organization_private ? "org" : "",
        c.is_locked ? "locked" : "",
      ].filter(Boolean).join(" · ");
      return `<tr><td><a data-k="${esc(c.key)}">${esc(c.name || c.key)}</a></td>` +
        `<td class="muted">${esc(flags)}</td></tr>`;
    }).join("") || `<tr><td class="muted">none</td></tr>`;
    ($("contests") as HTMLElement).querySelectorAll("a").forEach((a) =>
      (a as HTMLElement).onclick = () => openContest((a as HTMLElement).dataset.k!));
    if (view === viewGen) cmsgSet(arr.length + " contest(s) — joined/mine (API lists no past)");
    ($("cpage") as HTMLElement).textContent = "p" + page;
    try {
      const h: any = await api.home(t);
      if (!alive()) return;
      const now = [...(h.current_contests || []), ...(h.future_contests || [])];
      ($("contestsNow") as HTMLElement).innerHTML = now.map((c: any) =>
        `<tr><td><a data-k="${esc(c.key)}">${esc(c.name || c.key)}</a></td>` +
        `<td class="muted">${esc([c.mode, c.is_rated ? "rated" : ""].filter(Boolean).join(" · "))}</td></tr>`).join("")
        || `<tr><td class="muted">none right now</td></tr>`;
      ($("contestsNow") as HTMLElement).querySelectorAll("a").forEach((a) =>
        (a as HTMLElement).onclick = () => openContest((a as HTMLElement).dataset.k!));
    } catch (e) { if (alive()) $("contestsNow").textContent = humanError(e); }
  } catch (e) { if (alive() && view === viewGen) cmsgSet(humanError(e)); }
}

// ---------- Problems ----------
// public flow: paged + infinite scroll + server-side filters (search/type/group).
// contest flow: fixed list from /contests/{key}/problems — filters never touch it.
let pstate: {
  started: boolean; loading: boolean; exhausted: boolean; page: number;
  items: any[]; topics: string[];
  io: IntersectionObserver | null;
} = { started: false, loading: false, exhausted: false, page: 1, items: [], topics: [], io: null };
let publicRequest = 0;
let psearchTimer: number | undefined;

function invalidatePublicRequests() {
  clearTimeout(psearchTimer);
  psearchTimer = undefined;
  publicRequest++;
  pstate.loading = false;
}

function resetLegacyLists() {
  invalidatePublicRequests();
  invalidateSubmissions();
  contestListRequest++;
  cpage = subsState.page = 1;
  pstate.started = false; pstate.page = 1; pstate.items = []; pstate.topics = []; pstate.exhausted = false;
  if (clockTimer !== null) clearInterval(clockTimer);
  clockTimer = null;
}


function rowHtml(p: any, i: number, list: any[]): string {
  const types = Array.isArray(p.types) ? p.types.slice(0, 4).join(", ") : "";
  const flags = [
    p.partial ? "partial" : "",
    p.is_organization_private ? "org" : "",
    p.user_progress ?? "",
  ].filter(Boolean).join(" · ");
  return `<tr><td><a data-i="${i}">${esc(p.code)}</a></td>` +
    `<td>${esc(p.name || p.title || "")}${p.group ? ` <span class="muted">· ${esc(p.group)}</span>` : ""}` +
    `${flags ? ` <span class="muted">(${esc(flags)})</span>` : ""}</td>` +
    `<td class="muted">${esc(types)}</td>` +
    `<td>${p.points ?? ""}</td>` +
    `<td class="muted">${p.user_count != null ? `<a data-solvers="${esc(p.code)}">${p.user_count}</a>` : ""}</td></tr>`;
}

function wireRows(tbodyId: string, list: any[]) {
  const tb = $(tbodyId) as HTMLElement;
  tb.querySelectorAll("a[data-i]").forEach((a) =>
    (a as HTMLElement).onclick = () => openProblem(list[+((a as HTMLElement).dataset.i!)!]));
  tb.querySelectorAll("a[data-solvers]").forEach((a) =>
    (a as HTMLElement).onclick = (e) => {
      e.preventDefault();
      const code = (a as HTMLElement).dataset.solvers!;
      showView("#v-subs");
      ($("sProblem") as HTMLInputElement).value = code;
      subsState.page = 1; void loadSubs();
    });
}

// contest lane — plain list, no filters
function renderProblems(arr: any[]) {
  const wrapped = arr.map((p: any) => ({ ...p, _join: "contest" }));
  const tb = $("problems") as HTMLElement;
  tb.innerHTML = wrapped.map((p, i) => rowHtml(p, i, wrapped)).join("") || `<tr><td class="muted">none</td></tr>`;
  wireRows("problems", wrapped);
}

// public lane — paged accumulate + filters
function setPublicUI(isPublic: boolean) {
  const fr = $("pfilterRow"), sr = $("pScrollRow");
  if (fr) (fr as HTMLElement).style.display = isPublic ? "" : "none";
  if (sr) (sr as HTMLElement).style.display = isPublic ? "" : "none";
}

function renderPublicProblems() {
  const tb = $("problems") as HTMLElement;
  const items = pstate.items.map((p: any) => ({ ...p, _join: "public" }));
  tb.innerHTML = items.map((p, i) => rowHtml(p, i, items)).join("") || `<tr><td class="muted">nothing loaded — reload or loosen a filter.</td></tr>`;
  wireRows("problems", items);
  paintGroupOptions();
}

function paintGroupOptions() {
  const sel = $("pgroup") as HTMLSelectElement;
  if (!sel) return;
  const keep = sel.value;
  // A zero-result filter must remain selected until it is explicitly changed.
  const groups = [...new Set([keep, ...pstate.items.map((p: any) => p.group)].filter(Boolean))] as string[];
  sel.innerHTML = `<option value="">group — all</option>` +
    groups.map((g: string) => `<option value="${esc(g)}" ${g === keep ? "selected" : ""}>${esc(g)}</option>`).join("");
  sel.value = keep;
}

function paintTypeOptions() {
  const sel = $("ptype") as HTMLSelectElement;
  if (!sel) return;
  const keep = sel.value;
  sel.innerHTML = `<option value="">type — all</option>` +
    pstate.topics.map((t: string) => `<option value="${esc(t)}" ${t === keep ? "selected" : ""}>${esc(t)}</option>`).join("");
  sel.value = keep;
}

function setPstat(t: string) { const e = $("pstat"); if (e) e.textContent = t; }

async function ensureTopics() {
  if (pstate.topics.length) return;
  const session = auth.sessionVersion();
  try {
    const t = auth.accessToken()!;
    const topics = await api.topics(t);
    if (session !== auth.sessionVersion()) return;
    pstate.topics = topics || [];
    paintTypeOptions();
  } catch { /* topics are sugar; ignore failures */ }
}

function resetPublic() {
  invalidatePublicRequests();
  pstate.page = 1; pstate.items = []; pstate.exhausted = false; pstate.started = true;
}

async function loadProblemsPage() {
  const t = auth.accessToken();
  if (!t || S.contest !== null || psearchTimer !== undefined || !pstate.started || pstate.loading || pstate.exhausted) return;
  const generation = ++publicRequest, session = auth.sessionVersion(), page = pstate.page;
  const alive = () => generation === publicRequest && session === auth.sessionVersion() && S.contest === null;
  pstate.loading = true;
  setPstat(`loading page ${pstate.page}…`);
  try {
    const fr = {
      search: ($("psearch") as HTMLInputElement)?.value.trim() ?? "",
      type: ($("ptype") as HTMLSelectElement)?.value ?? "",
      group: ($("pgroup") as HTMLSelectElement)?.value ?? "",
    };
    const list = await api.problems(t, {
      page, page_size: 50,
      ...(fr.search ? { search: fr.search } : {}),
      ...(fr.type ? { type: fr.type } : {}),
      ...(fr.group ? { group: fr.group } : {}),
    });
    if (!alive()) return;
    const arr = Array.isArray(list) ? list : ((list as any).items || (list as any).data || []);
    const seen = new Set(pstate.items.map((p: any) => p.code));
    const fresh = arr.filter((p: any) => p?.code && !seen.has(p.code));
    pstate.items = pstate.items.concat(fresh);
    pstate.exhausted = arr.length < 50; // last page is short → nothing beyond
    if (arr.length) pstate.page++;
    renderPublicProblems();
    setPstat(pstate.exhausted
      ? `${pstate.items.length} problems · end of list`
      : `${pstate.items.length} loaded · page ${pstate.page - 1} — scroll for more`);
    void ensureTopics();
  } catch (e) { if (alive()) setPstat("error — " + humanError(e)); }
  finally { if (generation === publicRequest) pstate.loading = false; }
}

async function relaunchPublic() {
  if (S.contest !== null) return;
  resetPublic();
  $("problems").replaceChildren();
  await loadProblemsPage();
}

async function openProblem(p: any) {
  const gen = bumpView();
  const contestKey = p._join === "contest" ? S.contest : null;
  S.problem = p;
  ($("stmt") as HTMLElement).textContent = "loading…";
  ($("submit") as HTMLButtonElement).disabled = true;
  cphResetFor(null);
  const session = auth.sessionVersion();
  const alive = () => gen === viewGen && session === auth.sessionVersion();
  try {
    const t = auth.accessToken()!;
    const inTauri = "__TAURI__" in window;
    const d: any = p._join === "contest"
      ? await api.contestProblem(t, contestKey!, p.code, inTauri)
      : await api.problem(t, p.code, inTauri);
    if (!alive()) return false;
    // DOMPurify's default export is a FACTORY arrow (root) => createDOMPurify(root)
    // that carries .sanitize as properties. Calling it with HTML spawns a new
    // instance whose "window" is a string — bail-out arrow leaks as text ("c=>Oo(c)").
    // Always go through .sanitize; fall back to a window-bound instance, then to esc().
    const dompurify: any = (DOMPurify as any).default || DOMPurify;
    const sanitize = (html: string): string => {
      try {
        if (typeof dompurify?.sanitize === "function") return String(dompurify.sanitize(html));
        const inst = typeof dompurify === "function" ? dompurify(window) : dompurify;
        if (typeof inst?.sanitize === "function") return String(inst.sanitize(html));
      } catch { /* fall through to escaped raw */ }
      return `<pre class="muted">${esc(html)}</pre>`;
    };
    const rawStmt: any = d.statement;
    let stmtHtml: string;
    if (typeof rawStmt !== "string" || rawStmt.trim().length === 0) {
      stmtHtml = "<span class=muted>(no statement body)</span>";
    } else if (rawStmt.trim().length < 60 && /[<>{}=()\[\]]/.test(rawStmt.trim())) {
      // short statement that looks like code/debris — show as raw text
      stmtHtml = `<pre class="muted">${esc(rawStmt)}</pre>`;
    } else {
      stmtHtml = sanitize(rawStmt);
    }
    ($("stmt") as HTMLElement).innerHTML = stmtHtml;
    // lane 5 (pass #9): per-view — every fresh problem starts rendered, regardless of
    // whatever was toggled while reading a different problem.
    mathRendered = true;
    void paintStatementMath(); // basic KaTeX pass; raw stays one click away
    showView("#v-solve");
    const langs: string[] = d.allowed_languages || [];
    const sel = $("lang") as HTMLSelectElement;
    if (langs.length) sel.innerHTML = langs.map((l) => `<option>${esc(l)}</option>`).join("");
    const prev = (d as any).latest_submission_id;
    if ((d as any).has_submission && prev != null) {
      ($("vmsg") as HTMLElement).className = "muted";
      ($("vmsg") as HTMLElement).textContent = `previous #${prev} — fetching verdict…`;
      poll(Number(prev), 0);
    } else {
      ($("vmsg") as HTMLElement).textContent = "";
    }
    // editor starts truly empty, no stub content.
    // language default: last-used pref wins ONLY if this problem accepts it,
    // otherwise default to the first ACCEPTED language — never a non-accepted one.
    const accepted: string[] = langs.length
      ? langs
      : Array.from(sel.options).map((o) => o.value || o.text);
    const pref: string = (() => { try { return localStorage.getItem("delcc-lang-pref") || ""; } catch { return ""; } })();
    const first: string = pref && accepted.includes(pref) ? pref : (accepted[0] || sel.value);
    await initEditor(first, alive);
    if (!alive()) return false;
    if (first) sel.value = first;
    // the context that produced the statement on screen is the only thing submit acts on
    submitCtx = { problem: p, contest: contestKey, part: S.part, join: p._join === "contest" ? "contest" : "public" };
    ($("submit") as HTMLButtonElement).disabled = false;
    cphResetFor(p.code);
    return true;
  } catch (e) {
    if (alive()) { $("stmt").textContent = humanError(e); showView("#v-solve"); }
    return false;
  }
}

async function onSubmit() {
  const m = $("vmsg"); m.className = "muted"; m.textContent = "submitting…";
  const src = getEditorValue();
  if (!src.trim()) { m.className = "err"; m.textContent = "422 — empty source. write something first."; return; }
  // F09: submit acts on the context that produced the statement on screen, not on
  // whatever the globals hold right now.
  const ctx = submitCtx;
  if (!ctx || S.problem !== ctx.problem) {
    m.className = "err";
    m.textContent = "the problem changed while loading — open it again, then submit.";
    return;
  }
  const generation = viewGen, session = auth.sessionVersion();
  const alive = () => generation === viewGen && session === auth.sessionVersion() && submitCtx === ctx && S.problem === ctx.problem;
  try {
    const t = auth.accessToken()!;
    const lang = ($("lang") as HTMLSelectElement).value;
    let sub;
    if (ctx.join === "contest")
      sub = await api.submitContest(t, ctx.contest!, ctx.problem.code, lang, src, ctx.part);
    else
      sub = await api.submitPublic(t, ctx.problem.code, lang, src);
    if (!alive()) return;
    m.textContent = "submitted #" + sub.submission_id + " — judging…";
    poll(sub.submission_id, 0, ctx);
  } catch (e) {
    if (!alive()) return;
    if (e instanceof ApiError && (e as ApiError).status === 409
        && ctx.join === "contest" && ctx.contest) {
      m.textContent = humanError(e) + " — looking for the existing submission…";
      try {
        const t = auth.accessToken()!;
        const list = await api.contestProblemSubmissions(t, ctx.contest, ctx.problem.code);
        if (!alive()) return;
        const arr = Array.isArray(list) ? list : ((list as any).items || (list as any).data || []);
        const latest = arr[arr.length - 1] ?? arr[0];
        const id = latest?.submission_id ?? latest?.contest_submission_id ?? latest?.id;
        if (id != null) {
          m.textContent = `existing #${id} — judging…`;
          poll(id, 0, ctx);
          return;
        }
      } catch (e2) { if (!alive()) return; m.className = "err"; m.textContent = humanError(e2); return; }
    }
    m.className = "err"; m.textContent = humanError(e);
  }
}

const VERDICT: Record<string, string> = {
  QU: "Queued", W: "Waiting", P: "Pending", G: "Grading", J: "Judging",
  AC: "Accepted", WA: "Wrong Answer", TLE: "Time Limit", MLE: "Memory Limit",
  OLE: "Output Limit", RTE: "Runtime Error", CE: "Compile Error",
  IR: "Invalid", IE: "Internal Error", AB: "Aborted", PD: "Pending",
  SC: "Short Circuited", D: "Done",
};
const plain = (code: unknown) => {
  const c = String(code ?? "").trim();
  return c ? `${VERDICT[c] ?? c} (${c})` : "";
};

// one live poll at a time: opening another problem / logging out cancels the old loop.
// stream-first / poll-fallback lives in lib/verdict.ts; this only paints.
function paintVerdict(id: number, s: any, via: string, terminal: boolean) {
  const m = $("vmsg");
  const st = String(s.status || ""), disp = String(s.status_display || s.result || "");
  if (!terminal) {
    const tc = s.current_testcase != null ? ` · test ${s.current_testcase}` : "";
    m.className = "muted";
    m.textContent = `#${id} · ${plain(st) || plain(disp) || "Judging"}${tc} — waiting on the judge…${via === "stream" ? " · live" : ""}`;
    return;
  }
  const meta = [s.points != null ? `${s.points}pts` : "", s.time ?? "", s.memory ?? ""].filter(Boolean).join(" · ");
  m.className = /^(AC|Accepted)/i.test(disp || st) ? "ok" : "";
  m.textContent = `#${id} · ${plain(disp) || plain(st)}${meta ? " · " + meta : ""}`.trim();
}
function poll(id: number, _n = 0, original: typeof submitCtx = submitCtx) {
  const context = original ?? { problem: S.problem, contest: S.contest, part: S.part, join: S.problem?._join === "contest" ? "contest" : "public" };
  const generation = viewGen, session = auth.sessionVersion();
  const alive = () => generation === viewGen && session === auth.sessionVersion() && S.problem === context.problem;
  if (!alive()) return;
  cancelWatch?.();
  const m = $("vmsg");
  const inContest = context.join === "contest";
  cancelWatch = watchVerdict({
    id,
    contestKey: inContest ? context.contest : null,
    participationId: inContest ? context.part : null,
    token: () => alive() ? auth.accessToken() : null,
    onState: (state, via, terminal) => { if (alive()) paintVerdict(id, state, via, terminal); },
    onTimeout: () => { if (alive()) { m.className = "muted"; m.textContent = `#${id} · still judging after 2m — reopen the problem to re-check.`; } },
    onError: (e) => { if (alive()) { m.className = "err"; m.textContent = humanError(e); } },
  });
}

// Store failures must remain retryable before either application shell starts.
// Keep the original DOM intact: tmath still needs #sig and #updateBanner at boot.
let localStoreInitialization: Promise<Profile[]> | null = null;
function waitForStoreRetry(error: unknown): Promise<void> {
  return new Promise(resolve => {
    const dialog = document.createElement("dialog");
    dialog.setAttribute("aria-labelledby", "local-store-retry-title");
    dialog.style.cssText = "max-width:560px;padding:24px;border:1px solid #555;border-radius:8px;background:#171717;color:#eee;font:14px/1.6 system-ui,sans-serif";
    const title = document.createElement("h2");
    title.id = "local-store-retry-title";
    title.textContent = "Unable to restore local accounts";
    const message = document.createElement("p");
    message.textContent = "Check that local account storage is available, then retry initialization. Your profiles will not be reset.";
    const detail = document.createElement("pre");
    detail.style.whiteSpace = "pre-wrap";
    detail.textContent = humanError(error);
    const retry = document.createElement("button");
    retry.type = "button";
    retry.textContent = "Retry initialization";
    retry.onclick = () => { retry.disabled = true; dialog.close(); dialog.remove(); resolve(); };
    dialog.addEventListener("cancel", event => event.preventDefault());
    dialog.append(title, message, detail, retry);
    document.body.append(dialog);
    dialog.showModal();
    retry.focus();
  });
}
function initializeLocalStores(): Promise<Profile[]> {
  if (!localStoreInitialization) {
    localStoreInitialization = (async () => {
      for (;;) {
        try { await auth.initAuthStore(); return await initProfiles(); }
        catch (error) { await waitForStoreRetry(error); }
      }
    })();
  }
  return localStoreInitialization;
}

// boot: learn the compile-time layout (friends can't opt into WIP by accident),
// then the newest official client version, then resume any stored session.
void (async () => {
  try { S.layout = (await getLayout()) as "baseplate" | "wip" | "tmath"; } catch { S.layout = "tmath"; }
  // pass #78: the token/profile stores move to the DPAPI secure store before anything
  // reads them (idempotent; plain-browser dev keeps the documented localStorage fallback)
  profiles = await initializeLocalStores();
  if (S.layout === "tmath") {
    const { bootTmath } = await import("./tmath");
    // pass #62: a boot rejection used to be a SILENT BLANK PAGE (He's "couldn't draw
    // UI" report) — paint the failure so it is at least visible and reportable.
    try { await bootTmath(); } catch (e) {
      const app = document.getElementById("app");
      if (app) app.innerHTML = `<main style="margin:8vh auto;max-width:640px;font:14px/1.6 system-ui,sans-serif;color:#eee"><h1 style="font-size:18px">delcc failed to start</h1><pre style="white-space:pre-wrap;background:#111;padding:12px;border-radius:8px">${esc(String(e instanceof Error ? (e.stack ?? e.message) : e))}</pre><p style="color:#888">Report this to the maintainer — the UI never mounted.</p></main>`;
      document.title = "delcc — boot failure";
      throw e;
    }
    return;
  }
  // one-time, silent — nothing to prompt for, see lib/vault.ts
  if (await vault.migrateProfiles(profiles)) saveProfiles(profiles);
  // locked / dead profiles never ride a stored session in
  const ap = activeProfile();
  if (ap?.locked || ap?.needsReauth) auth.seed(null);
  render();
  const v = await syncClientVersion();
  const sig = document.querySelector("#sig .muted");
  if (sig) sig.textContent += ` · client v${v}`;
  void checkUpdateBanner();
  // legacy path: stored session, no profile resumed it
  if (auth.getToken() && !authedId) {
    try { await auth.silentRefresh(); } catch { /* transient — stored token stays, next call retries */ }
    if (auth.accessToken()) { showView("#v-contests"); void loadContests(); }
    else render();
  }
})();


// ---------- update banner: informational only, server-feed check vs delcc's own version lives elsewhere ----------
function paintUpdateBanner(notice: NonNullable<Awaited<ReturnType<typeof checkForUpdate>>>) {
  const el = $("updateBanner") as HTMLElement | null;
  const textEl = $("updateBannerText") as HTMLElement | null;
  if (!el || !textEl) { console.warn("[updater] banner elements missing — skipping"); return; }
  const dev = !("installer_url" in notice.manifest);
  const verb = notice.version ? `v${notice.version}` : "(version missing from feed)";
  const was = notice.prevVersion ? `v${notice.prevVersion}` : "(unknown previous)";
  textEl.textContent = dev
    ? `server now requires client ${verb} (was ${was}) — no installer on this channel.`
    : `tmath's official client moved to ${verb} (was ${was}). delcc already talks to the server fine — this is informational only.`;
  const openBtn = $("updateOpenInstaller") as HTMLButtonElement | null;
  if (openBtn) {
    openBtn.hidden = dev;
    if (!dev) {
      openBtn.onclick = async () => {
        const m = notice.manifest as import("./lib/api").ClientReleaseManifest;
        openBtn.disabled = true;
        try { await openExternal(m.installer_url); void recordDownload(m.platform, m.release_id); }
        finally { openBtn.disabled = false; }
      };
    }
  }
  el.hidden = false;
}
($("updateDismiss") as HTMLButtonElement).onclick = () => { ($("updateBanner") as HTMLElement).hidden = true; };
async function checkUpdateBanner() {
  try {
    const notice = await checkForUpdate();
    if (notice) paintUpdateBanner(notice);
  } catch { /* best-effort — never blocks boot, never forces anything */ }
}

// ---------- CPH: local compile/run panel (both-lane solve view) ----------
interface CphUiState {
  problemCode: string | null;
  cases: cph.CphCase[];
  results: Map<string, cph.CphCaseResult>;
  running: boolean;
  generation: number;
  revision: number;
  pendingSave: { code: string; cases: cph.CphCase[]; timer?: number } | null;
  unsaved: Map<string, cph.CphCase[]>;
}
const cphUi: CphUiState = {
  problemCode: null, cases: [], results: new Map(), running: false, generation: 0,
  revision: 0, pendingSave: null, unsaved: new Map(),
};
const CASE_LIMIT = 40;
const CASE_TEXT_LIMIT = 100_000;

function paintCaseSave() {
  const status = $("cphCaseSave");
  if (!status) return;
  const failed = cphUi.problemCode !== null && cphUi.unsaved.has(cphUi.problemCode);
  status.hidden = !failed;
  status.textContent = failed ? "Couldn't save these cases. Changes are available until the app closes." : "";
}

function flushCaseSave() {
  const pending = cphUi.pendingSave;
  if (!pending) return;
  clearTimeout(pending.timer);
  cphUi.pendingSave = null;
  if (cph.saveCases(pending.code, pending.cases)) cphUi.unsaved.delete(pending.code);
  else cphUi.unsaved.set(pending.code, pending.cases);
  paintCaseSave();
}

function saveLegacyCases(debounce = false) {
  const { problemCode: code, cases, pendingSave } = cphUi;
  if (!code) return;
  clearTimeout(pendingSave?.timer);
  cphUi.pendingSave = { code, cases };
  if (debounce) cphUi.pendingSave.timer = window.setTimeout(flushCaseSave, 400);
  else flushCaseSave();
}

function clearCaseResults() {
  cphUi.revision++;
  cphUi.results.clear();
  $("cphCases")?.querySelectorAll("[data-case-result]").forEach(result => result.remove());
  $("cphCompileLog").hidden = true;
  $("cphMockOut").hidden = true;
}

function cphResetFor(problemCode: string | null) {
  if (cphUi.pendingSave) flushCaseSave();
  cancelLegacyRun?.();
  cphUi.generation++;
  cphUi.problemCode = problemCode;
  cphUi.cases = problemCode ? (cphUi.unsaved?.get(problemCode) ?? cph.loadCases(problemCode)) : [];
  cphUi.results = new Map();
  ($("cphCompileLog") as HTMLElement).hidden = true;
  ($("cphMockOut") as HTMLElement).hidden = true; // stale mock verdict from the old problem
  $("cphImportStatus").textContent = "";
  cphImportState = { page: 1, remaining: [], exhausted: false, active: false };
  if (!problemCode) $("cphPanel").hidden = true;
  void paintCphStatus();
  renderCphCases();
}

function cphCurrentLangKey(): string {
  return cph.cphLangKey(($("lang") as HTMLSelectElement)?.value || "");
}

async function paintCphStatus() {
  const el = $("cphStatus"); if (!el) return;
  const runBtn = $("cphRunAll") as HTMLButtonElement | null;
  const lk = cphCurrentLangKey();
  const generation = cphUi.generation;
  if (cphUi.running) { el.textContent = "CPH: compiling / running…"; if (runBtn) runBtn.disabled = true; return; }
  if (!cph.cphSupported(lk)) {
    el.textContent = "CPH: language not supported here yet.";
    if (runBtn) runBtn.disabled = true;
    return;
  }
  el.textContent = "CPH: checking for a local toolchain…";
  let chains: cph.CphToolchain[];
  try { chains = await cph.detectOnce(); } catch (e) {
    if (generation !== cphUi.generation || lk !== cphCurrentLangKey()) return;
    el.textContent = "CPH: " + humanError(e); if (runBtn) runBtn.disabled = true; return;
  }
  if (generation !== cphUi.generation || lk !== cphCurrentLangKey()) return;
  if (cphUi.running) { el.textContent = "CPH: compiling / running…"; if (runBtn) runBtn.disabled = true; return; }
  if (!chains.length && !("__TAURI_INTERNALS__" in window)) {
    el.textContent = "CPH: needs the desktop shell (no local process access in a plain browser).";
    if (runBtn) runBtn.disabled = true;
    return;
  }
  const tc = cph.toolchainFor(lk);
  if (!tc) {
    el.textContent = `CPH: no ${lk} compiler/interpreter found on PATH.`;
    if (runBtn) runBtn.disabled = true;
    return;
  }
  el.textContent = `CPH: ${tc.label} ready (${tc.version}).`;
  if (runBtn) runBtn.disabled = cphUi.running;
}

function renderCphCases() {
  const host = $("cphCases") as HTMLElement | null; if (!host) return;
  const limitPlaceholder = ($("cphLimit") as HTMLInputElement)?.value || "2000";
  host.innerHTML = cphUi.cases.map((c, i) => {
    const r = cphUi.results.get(c.id);
    const cls = r ? (r.verdict === "AC" ? "ok" : r.verdict === "RAN" ? "" : "err") : "";
    const badge = r ? `<span data-case-result class="pill ${cls}">${esc(r.verdict)}${r.verdict !== "RAN" || r.time_ms != null ? ` · ${r.time_ms}ms` : ""}</span>` : "";
    const showOutput = r && r.verdict !== "AC";
    return `<div class="cph-case" data-id="${esc(c.id)}">
      <div class="row"><b>TC ${i + 1}</b> ${badge}<button data-rm="${esc(c.id)}">remove</button></div>
      <div class="row">
        <label class="muted"><input type="checkbox" data-en="${esc(c.id)}" ${c.enabled !== false ? "checked" : ""}> included in Mock Submit</label>
        <label class="muted"><input type="checkbox" data-score-expected="${esc(c.id)}"${c.expected != null ? " checked" : ""}${cphUi.running ? " disabled" : ""}> check output (checked blank means no output)</label>
        <label class="muted" title="overrides the panel limit for this case only">
          <input type="number" min="100" max="10000" step="100" data-tl="${esc(c.id)}" placeholder="${esc(limitPlaceholder)}"
                 value="${esc(c.timeLimitMs ?? "")}" style="width:64px;"> ms
        </label>
      </div>
      <div class="row">
        <textarea data-field="input" data-id="${esc(c.id)}" maxlength="${CASE_TEXT_LIMIT}" placeholder="stdin">${esc(c.input)}</textarea>
        <textarea data-field="expected" data-id="${esc(c.id)}" maxlength="${CASE_TEXT_LIMIT}" placeholder="expected output"${c.expected == null || cphUi.running ? " disabled" : ""}>${esc(c.expected ?? "")}</textarea>
      </div>
      ${showOutput ? `<pre data-case-result class="cph-out ${cls}">stdout:\n${esc(r!.stdout)}${r!.stderr ? `\nstderr:\n${esc(r!.stderr)}` : ""}</pre>` : ""}
    </div>`;
  }).join("") || `<div class="muted">no test cases yet — add one and paste the sample input (+ expected output, optional).</div>`;

  host.querySelectorAll("button[data-rm]").forEach((b) => (b as HTMLElement).onclick = () => {
    const id = (b as HTMLElement).dataset.rm!;
    cphUi.cases = cphUi.cases.filter((c) => c.id !== id);
    clearCaseResults();
    saveLegacyCases();
    renderCphCases();
  });
  host.querySelectorAll("input[data-tl]").forEach((inp) => (inp as HTMLElement).oninput = () => {
    const el = inp as HTMLInputElement;
    const id = el.dataset.tl!;
    const c = cphUi.cases.find((x) => x.id === id);
    if (!c) return;
    const n = Math.round(+el.value);
    c.timeLimitMs = el.value.trim() === "" || !Number.isFinite(n) ? undefined : Math.min(10000, Math.max(100, n));
    clearCaseResults();
    saveLegacyCases(true);
  });
  host.querySelectorAll("textarea[data-field]").forEach((ta) => (ta as HTMLElement).oninput = () => {
    const el = ta as HTMLTextAreaElement;
    const id = el.dataset.id!, field = el.dataset.field as "input" | "expected";
    const c = cphUi.cases.find((x) => x.id === id);
    if (!c) return;
    if (field === "expected" && c.expected == null) return;
    if (el.value.length > CASE_TEXT_LIMIT) { el.value = c[field] ?? ""; return; }
    c[field] = el.value;
    clearCaseResults();
    saveLegacyCases(true);
  });
  host.querySelectorAll("input[data-score-expected]").forEach((cb) => (cb as HTMLInputElement).onchange = () => {
    if (cphUi.running) return;
    const el = cb as HTMLInputElement;
    const c = cphUi.cases.find(x => x.id === el.dataset.scoreExpected);
    if (!c) return;
    c.expected = el.checked ? (c.expected ?? "") : null;
    clearCaseResults(); saveLegacyCases(true); renderCphCases();
  });
  host.querySelectorAll("input[data-en]").forEach((cb) => (cb as HTMLElement).onchange = () => {
    const el = cb as HTMLInputElement;
    const c = cphUi.cases.find((x) => x.id === el.dataset.en!);
    if (!c) return;
    c.enabled = el.checked;
    clearCaseResults();
    saveLegacyCases();
    paintCphIncludedCount();
  });
  paintCphIncludedCount();
}

// how many cases Mock Submit would touch right now
function paintCphIncludedCount() {
  const el = $("cphCaseCount"); if (!el) return;
  const n = cphUi.cases.filter((c) => c.enabled !== false).length;
  el.textContent = `${n}/${cphUi.cases.length} case(s) included in Mock Submit · limit ${CASE_LIMIT}`;
  el.hidden = cphUi.cases.length === 0;
  const add = $("cphAddCase") as HTMLButtonElement;
  add.disabled = !cphUi.problemCode || cphUi.cases.length >= CASE_LIMIT;
  paintCaseSave();
  paintCphImportButtons();
}

// shared runner core: compiles + runs `cases`, paints per-case badges, returns the
// response (null on compile failure / error). `silent` lets Mock Submit paint its own
// summary instead of the step-by-step status line.
async function cphExecute(cases: cph.CphCase[], silent: boolean): Promise<cph.CphRunResponse | null> {
  if (cphUi.running || !cphUi.problemCode) return null;
  const mockError = (message: string) => {
    const out = $("cphMockOut") as HTMLElement;
    out.hidden = false; out.className = "err"; out.textContent = "MOCK: " + message;
  };
  const lk = cphCurrentLangKey();
  if (!cph.cphSupported(lk)) {
    if (silent) mockError("language not supported here yet."); else void paintCphStatus();
    return null;
  }
  const tc = cph.toolchainFor(lk);
  if (!tc) {
    if (silent) mockError("no " + lk + " compiler/interpreter found on PATH."); else void paintCphStatus();
    return null;
  }
  const src = getEditorValue();
  if (!src.trim()) {
    if (silent) mockError("editor is empty."); else $("cphStatus").textContent = "CPH: editor is empty.";
    return null;
  }
  const { generation, problemCode, revision } = cphUi;
  const view = viewGen, session = auth.sessionVersion();
  const ownsView = () => generation === cphUi.generation && problemCode === cphUi.problemCode && view === viewGen && session === auth.sessionVersion();
  const alive = () => ownsView() && revision === cphUi.revision;
  const runCases = cases.map(c => ({ ...c }));
  let stopPromise: Promise<unknown> | null = null;
  const cancel = () => { stopPromise ??= cph.stopRun().catch(() => {}); };
  cancelLegacyRun = cancel;
  cphUi.running = true;
  const runBtn = $("cphRunAll") as HTMLButtonElement; runBtn.disabled = true;
  const mockBtn = $("cphMock") as HTMLButtonElement | null; if (mockBtn) mockBtn.disabled = true;
  const logEl = $("cphCompileLog") as HTMLElement; logEl.hidden = true;
  if (!silent) ($("cphStatus") as HTMLElement).textContent = "CPH: compiling / running…";
  const limitRaw = +($("cphLimit") as HTMLInputElement).value || 2000;
  const limit = Math.round(Math.min(10000, Math.max(100, limitRaw)));
  let response: cph.CphRunResponse | null = null;
  try {
    const res = await cph.runAll(lk, src, runCases, limit);
    if (!alive()) return null;
    if (!res.compile_ok) {
      logEl.hidden = false;
      logEl.textContent = res.compile_log || "compile failed (no output captured).";
      if (silent) mockError("compile failed.");
      else ($("cphStatus") as HTMLElement).textContent = "CPH: compile failed.";
    } else {
      // full sweep replaces results; subset sweeps (Mock) merge so untouched badges survive
      if (runCases.length === cphUi.cases.length) {
        cphUi.results = new Map(res.results.map((r) => [r.id, r]));
      } else {
        const merged = new Map(cphUi.results);
        for (const r of res.results) merged.set(r.id, r);
        cphUi.results = merged;
      }
      if (!silent) {
        const ac = res.results.filter((r) => r.verdict === "AC").length;
        const ran = res.results.filter((r) => r.verdict === "RAN").length;
        ($("cphStatus") as HTMLElement).textContent =
          `CPH: ${ac}/${res.results.length - ran} passed${ran ? ` (${ran} without expected output)` : ""}.`;
      }
      response = res;
    }
  } catch (e) {
    if (!alive()) return null;
    const msg = "CPH: " + ((e as Error)?.message || String(e));
    if (!silent) ($("cphStatus") as HTMLElement).textContent = msg;
    else mockError(msg.slice(5));
  } finally {
    if (stopPromise) await stopPromise;
    if (cancelLegacyRun === cancel) cancelLegacyRun = null;
    cphUi.running = false;
    ($("cphMock") as HTMLButtonElement).disabled = false;
    if (alive()) {
      runBtn.disabled = false;
      if (response) renderCphCases();
    } else if (ownsView() && lk === cphCurrentLangKey()) {
      runBtn.disabled = false;
      $("cphStatus").textContent = "CPH: inputs changed during the run. Run again to score them.";
    } else void paintCphStatus();
  }
  return response;
}

async function runCph() {
  if (!cphUi.cases.length) { ($("cphStatus") as HTMLElement).textContent = "CPH: add a test case first."; return; }
  await cphExecute(cphUi.cases, false);
}

// ---------- mock submit: score the ENABLED cases locally, judge-shaped summary ----------
// Never posts anywhere. The summary says mock out loud — the disclosure is the feature.
async function mockSubmit() {
  if (cphUi.running) return;
  const out = $("cphMockOut") as HTMLElement;
  out.hidden = false;
  const enabled = cphUi.cases.filter((c) => c.enabled !== false);
  const scored = enabled.filter((c) => typeof c.expected === "string");
  if (!cphUi.cases.length) { out.hidden = true; await runCph(); return; }
  if (!enabled.length) { out.className = "warn"; out.textContent = "MOCK: no cases included — enable some TCs, or use run all."; return; }
  if (!scored.length) { out.className = "warn"; out.textContent = "MOCK: no included case has an expected output — fill expected fields, or use run all."; return; }

  out.className = "muted";
  out.textContent = "MOCK: compiling / running…";
  const res = await cphExecute(scored, true);
  if (!res) return;
  const byId = new Map(res.results.map((r) => [r.id, r]));
  let pass = 0, worstMs = 0, wa = 0, re = 0, tle = 0;
  for (const c of scored) {
    const r = byId.get(c.id);
    if (!r) continue;
    worstMs = Math.max(worstMs, r.time_ms);
    if (r.verdict === "AC") pass++;
    else if (r.verdict === "WA") wa++;
    else if (r.verdict === "RE") re++;
    else if (r.verdict === "TLE") tle++;
  }
  const bad: string[] = [];
  if (wa) bad.push(`${wa} WA`); if (re) bad.push(`${re} RE`); if (tle) bad.push(`${tle} TLE`);
  const all = pass === scored.length;
  out.className = all ? "ok" : "err";
  out.textContent =
    `MOCK: ${all ? "AC" : "not AC"} — ${pass}/${scored.length} case(s) accepted` +
    (worstMs ? ` · worst ${worstMs}ms` : "") +
    (bad.length ? ` · ${bad.join(", ")}` : "") +
    " · local run — not judged";
}

function wireCph() {
  ($("cphToggle") as HTMLButtonElement).onclick = () => {
    const panel = $("cphPanel") as HTMLElement;
    panel.hidden = !panel.hidden;
    if (!panel.hidden) void paintCphStatus(); // first open: kick off (cached after) toolchain detection
  };
  ($("cphAddCase") as HTMLButtonElement).onclick = () => {
    if (!cphUi.problemCode || cphUi.cases.length >= CASE_LIMIT) return;
    cphUi.cases.push(cph.newCase());
    clearCaseResults();
    saveLegacyCases();
    renderCphCases();
  };
  ($("cphRunAll") as HTMLButtonElement).onclick = () => void runCph();
  ($("cphImport") as HTMLButtonElement).onclick = () => void cphImportCases();
  ($("cphImportMore") as HTMLButtonElement).onclick = () => void cphImportCases();
  ($("cphMock") as HTMLButtonElement).onclick = () => void mockSubmit();
  $("cphLimit").oninput = clearCaseResults;
  renderCphCases();
}
window.addEventListener("pagehide", flushCaseSave);

// ---------- mock harvest: pull I/Os for this problem out of past submissions ----------
// The judge already serves SubmissionCase.input / .output / .answer to viewable
// submissions (GET /submissions/{id} + /cases[], contract-listed). So "past mine"
// is a legitimate read-only source: feed those I/Os into the local runner and
// score offline. Results stay mock — the banner says so, loudly.
function cphNormalizeKey(s: string): string {
  return String(s ?? "").replace(/\r\n/g, "\n").split("\n").map((l) => l.trimEnd()).join("\n").trimEnd();
}

function cphCphKeyFor(c: cph.CphCase): string {
  return JSON.stringify([cphNormalizeKey(c.input), c.expected == null ? null : cphNormalizeKey(c.expected)]);
}

function collectImportedCases(cs: unknown[], pool: cph.CphCase[], seen: Set<string>, limit: number) {
  for (const c of cs) {
    if (pool.length >= limit) break;
    if (!c || typeof c !== "object") continue;
    const row = c as Record<string, unknown>;
    const input = row.input;
    const rawExpected = row.output ?? row.answer;
    if (typeof input !== "string" || input.length > CASE_TEXT_LIMIT) continue;
    if (typeof rawExpected === "string" && rawExpected.length > CASE_TEXT_LIMIT) continue;
    const cand = { ...cph.newCase(), input, expected: typeof rawExpected === "string" ? rawExpected : null };
    const k = cphCphKeyFor(cand);
    if (seen.has(k)) continue;
    seen.add(k);
    pool.push(cand);
  }
}

function appendImportedCases(cases: cph.CphCase[]): number {
  const seen = new Set(cphUi.cases.map(cphCphKeyFor));
  const before = cphUi.cases.length;
  for (const c of cases) {
    if (cphUi.cases.length >= CASE_LIMIT) break;
    const k = cphCphKeyFor(c);
    if (seen.has(k)) continue;
    seen.add(k);
    cphUi.cases.push(c);
  }
  const added = cphUi.cases.length - before;
  if (added) { clearCaseResults(); saveLegacyCases(); renderCphCases(); }
  return added;
}

interface LegacyCaseImport { page: number; remaining: number[]; exhausted: boolean; active: boolean }
const IMPORT_PAGE_SIZE = 20;
const IMPORT_DETAIL_LIMIT = 6;
let cphImportState: LegacyCaseImport = { page: 1, remaining: [], exhausted: false, active: false };

function paintCphImportButtons() {
  const { page, remaining, exhausted, active } = cphImportState;
  const done = exhausted && !remaining.length;
  const available = !!cphUi.problemCode && cphUi.cases.length < CASE_LIMIT && !done;
  const more = $("cphImportMore") as HTMLButtonElement;
  more.hidden = !available || page === 1;
  more.disabled = active;
  const start = $("cphImport") as HTMLButtonElement;
  start.disabled = !available || active;
}

function legacyCaseImportOwner(code: string, state: LegacyCaseImport) {
  const session = auth.sessionVersion(), generation = viewGen, context = submitCtx;
  return () => context !== null && context.problem === S.problem && context.problem.code === code && context === submitCtx
    && session === auth.sessionVersion() && generation === viewGen
    && cphUi.problemCode === code && cphImportState === state;
}

async function cphImportCases() {
  const code = cphUi.problemCode, state = cphImportState;
  const t = auth.accessToken();
  if (!code || !t || state.active || cphUi.cases.length >= CASE_LIMIT || (state.exhausted && !state.remaining.length)) return;
  const alive = legacyCaseImportOwner(code, state);
  if (!alive()) return;
  state.active = true;
  paintCphImportButtons();
  const status = $("cphImportStatus");
  status.textContent = "CPH: loading cases from past submissions…";
  const candidates: cph.CphCase[] = [];
  const seen = new Set(cphUi.cases.map(cphCphKeyFor));
  let attempted = 0, skipped = 0;
  try {
    if (!state.remaining.length) {
      const mine = await api.submissions(t, { problem: code, page: state.page, page_size: IMPORT_PAGE_SIZE });
      if (!alive()) return;
      if (!Array.isArray(mine)) throw new Error("unexpected submissions response");
      state.remaining = mine.slice(0, IMPORT_PAGE_SIZE).filter(row => row?.problem === code)
        .map(row => row.id).filter(id => Number.isSafeInteger(id) && id > 0);
      state.exhausted = mine.length < IMPORT_PAGE_SIZE;
      state.page++;
    }
    while (state.remaining.length && attempted < IMPORT_DETAIL_LIMIT && cphUi.cases.length + candidates.length < CASE_LIMIT) {
      const id = state.remaining[0];
      attempted++;
      try {
        const d = await api.submission(t, id);
        if (!alive()) return;
        if (d?.id !== id || d.problem !== code || d.can_view_detail === false || !Array.isArray(d.cases)) skipped++;
        else collectImportedCases(d.cases, candidates, seen, CASE_LIMIT - cphUi.cases.length);
      } catch (e) {
        if (!alive()) return;
        if (!(e instanceof ApiError) || (e.status !== 403 && e.status !== 404)) throw e;
        skipped++;
      }
      state.remaining.shift();
    }
    const added = appendImportedCases(candidates);
    status.textContent = `CPH: ${added ? `${added} case(s) imported` : "no new importable cases"}`
      + (skipped ? ` · ${skipped} submission(s) unavailable` : "") + " · mock — not judged";
  } catch (e) {
    if (alive()) {
      appendImportedCases(candidates);
      status.textContent = "CPH: import interrupted — " + humanError(e);
    }
  } finally {
    state.active = false;
    if (alive()) paintCphImportButtons();
  }
}

// lane 4: pull one specific submission's cases, from the submissions tab's "→ CPH" link.
async function cphImportFromSubmission(id: number, problemCode: string) {
  const t = auth.accessToken();
  if (!t || !Number.isSafeInteger(id) || id <= 0 || !problemCode) return;
  const session = auth.sessionVersion();
  if (submitCtx?.join !== "public" || submitCtx.problem?.code !== problemCode) {
    if (!await openProblem({ code: problemCode })) return;
  }
  const state = cphImportState;
  const alive = legacyCaseImportOwner(problemCode, state);
  if (session !== auth.sessionVersion() || !alive() || state.active) return;
  showView("#v-solve");
  $("cphPanel").hidden = false;
  const status = $("cphImportStatus");
  if (cphUi.cases.length >= CASE_LIMIT) { status.textContent = `CPH: case limit reached (${CASE_LIMIT}).`; return; }
  state.active = true;
  paintCphImportButtons();
  status.textContent = `CPH: pulling cases from submission #${id}…`;
  try {
    const d = await api.submission(t, id);
    if (!alive()) return;
    if (d?.id !== id || d.problem !== problemCode) throw new Error("submission does not match this problem");
    if (d?.can_view_detail === false) {
      status.textContent = `CPH: submission #${id} detail is locked.`;
      return;
    }
    const candidates: cph.CphCase[] = [];
    const seen = new Set(cphUi.cases.map(cphCphKeyFor));
    collectImportedCases(Array.isArray(d.cases) ? d.cases : [], candidates, seen, CASE_LIMIT - cphUi.cases.length);
    const got = appendImportedCases(candidates);
    status.textContent = got
      ? `CPH: ${got} case(s) pulled from #${id} — mock — not judged.`
      : `CPH: submission #${id} had no new importable cases.`;
  } catch (e) {
    if (alive()) status.textContent = "CPH: " + humanError(e);
  } finally {
    state.active = false;
    if (alive()) paintCphImportButtons();
  }
}

// ---------- statement math: basic KaTeX, raw TeX one click away ----------
// Inline \( … \) and \[ … \] plus $$ … $$ are rendered client-side; the raw source
// stays in each span's title (hover shows it) and the toggle button swaps EVERY
// formula to copyable raw text, so drag-copy gives the original TeX, not glyphs.
type MathSpan = { el: HTMLElement; raw: string; display: boolean };
let stmtMath: MathSpan[] = [];
// pass #9 lane 5 supersedes pass #7's "persist across sessions": a global sticky preference
// and "per view, not pasted onto the next formula" are the same toggle contradicting itself —
// every toggle click would immediately re-persist, so resetting from that same key on each new
// problem is a no-op in practice. Dropped the persistence; mathRendered is per-view only, reset
// to "rendered" on every problem open (see the reset at the top of openProblem's math block).
let mathRendered = true;
let mathAutoSkipped = false; // true while a big statement's KaTeX pass was skipped, not yet rendered
const MATH_SIZE_GUARD = 200_000; // chars of sanitized HTML; long-language statements can be huge

const MATH_DISPLAY_RE = /\\\[([\s\S]+?)\\\]|\$\$([\s\S]+?)\$\$/g;
const MATH_INLINE_RE = /\\\(([\s\S]+?)\\\)/g;
const MATH_HINT = /\\\(|\\\[|\$\$/;

let katexMod: any = null;
async function ensureKatex() {
  if (!katexMod) {
    katexMod = await import("katex");
    await import("katex/dist/katex.min.css");
  }
  return katexMod.default ?? katexMod;
}

function collectMath(root: HTMLElement): void {
  stmtMath = [];
  const skip = (n: Node) => (n as Text).parentElement?.closest("pre, code, kbd");
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const hits: Text[] = [];
  let n = walker.nextNode() as Text | null;
  while (n) {
    const v = n.nodeValue || "";
    if (!skip(n) && MATH_HINT.test(v)) hits.push(n);
    n = walker.nextNode() as Text | null;
  }
  for (const t of hits) {
    const txt = t.nodeValue || "";
    const frag = document.createDocumentFragment();
    let last = 0;
    const matches: { start: number; end: number; raw: string; display: boolean }[] = [];
    for (const [re, display] of [[MATH_DISPLAY_RE, true], [MATH_INLINE_RE, false]] as const) {
      re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = re.exec(txt))) {
        matches.push({ start: m.index, end: m.index + m[0].length, raw: (m[1] ?? m[2] ?? "").trim(), display });
      }
    }
    // Source order, preferring a display match when delimiters overlap.
    matches.sort((a, b) => a.start - b.start || Number(b.display) - Number(a.display));
    for (const { start, end, raw, display } of matches) {
        if (start < last) continue;
        if (start > last) frag.appendChild(document.createTextNode(txt.slice(last, start)));
        const span = document.createElement("span");
        span.className = "dmath" + (display ? " dmath-b" : "");
        span.dataset.raw = raw;
        span.title = raw;
        span.textContent = raw; // fallback so a skipped/pre-KaTeX span is never blank
        frag.appendChild(span);
        stmtMath.push({ el: span, raw, display });
        last = end;
    }
    if (!last) continue;
    if (last < txt.length) frag.appendChild(document.createTextNode(txt.slice(last)));
    if (t.parentElement) t.parentElement.replaceChild(frag, t);
  }
}

async function applyMathMode(): Promise<void> {
  if (!stmtMath.length) return;
  if (!mathRendered) {
    for (const s of stmtMath) s.el.textContent = s.raw; // raw TeX, drag-copyable
    return;
  }
  try {
    const k = await ensureKatex();
    for (const s of stmtMath) {
      try {
        k.render(s.raw, s.el, { displayMode: s.display, throwOnError: false });
        s.el.title = s.raw;
      } catch {
        s.el.textContent = s.raw; // one bad formula never takes the statement down
      }
    }
  } catch {
    for (const s of stmtMath) s.el.textContent = s.raw; // bundle hiccup — stay raw, honest
  }
}

async function paintStatementMath(): Promise<void> {
  const stmt = $("stmt") as HTMLElement;
  const btn = $("mathToggle") as HTMLButtonElement | null;
  if (!stmt) return;
  collectMath(stmt);
  if (btn) btn.hidden = stmtMath.length === 0;
  mathAutoSkipped = false;
  if (!stmtMath.length) return;
  // lane 5 perf guard: a huge statement (long-language problems especially) skips the
  // automatic KaTeX pass — spans already show raw TeX (collectMath's fallback), never
  // blank. The toggle button still renders it on demand, one click, same as always.
  if (stmt.innerHTML.length > MATH_SIZE_GUARD) {
    mathAutoSkipped = true;
    if (btn) btn.textContent = "render math (large statement)";
    return;
  }
  if (btn) btn.textContent = mathRendered ? "math raw" : "math rendered";
  await applyMathMode();
}
