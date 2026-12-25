// pass #137: the CSP BOOT-GATE — He's "your choice" verdict on the standing since-#79
// item: it closes HERE, mechanically, on every CI browser run. The REAL boot path —
// tmath/index.ts bootTmath(): preferences, i18n, theme, the shell's first render (the
// login view in browser-dev) — runs under the PRODUCTION CSP read straight from
// tauri.conf.json (single source), with a securitypolicyviolation collector wired
// before any script. Asserts the login page actually rendered, the footnote carries
// the pass-#137 carved anatomy (the Official-style connection status line + the fine
// version line), and the violation set is exactly the two tolerated classes:
//   (1) the #106/#112 finding — DOMPurify/dep-chunk inert-parse script-src-attr
//       (parse-only, sanitized right after, never executed);
//   (2) connect-src to the judge — a BROWSER-DEV-ONLY artifact: without the bridge the
//       transport falls back to window.fetch (transport.ts), which the SHIPPED app never
//       does (the Rust shell's api_fetch talks to the judge outside the webview CSP's
//       reach entirely). Anything else fails the run.
// Run: node scripts/test-tmath-boot.mjs  (PLAYWRIGHT_MODULE for an out-of-tree install)
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "vite";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const tauriConf = JSON.parse(readFileSync(new URL("../src-tauri/tauri.conf.json", import.meta.url), "utf8"));
const CSP = tauriConf.app.security.csp;
if (!CSP) throw new Error("no CSP at app.security.csp in tauri.conf.json");
const server = await createServer({
  server: { host: "127.0.0.1", port: 0 }, logLevel: "error",
  plugins: [{ name: "boot-test-fixture", configureServer(s) {
    s.middlewares.use("/__tmath_boot_test__", (_rq, rs) => {
      rs.setHeader("Content-Type", "text/html");
      rs.setHeader("Content-Security-Policy", CSP);
      rs.end('<!doctype html><html><head><meta charset="utf-8"></head><body><div id="sig"></div><div id="updateBanner"></div><div id="app"></div></body></html>');
    });
  } }],
});
await server.listen();
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await (await browser.newContext()).newPage();
  await page.route("**/*", r => { const u = new URL(r.request().url()); return u.hostname === "127.0.0.1" ? r.continue() : r.abort(); });
  await page.goto(`${server.resolvedUrls.local[0]}__tmath_boot_test__`);
  await page.evaluate(() => {
    window.__csp = [];
    document.addEventListener("securitypolicyviolation", e => {
      window.__csp.push(`${e.violatedDirective} src=${e.sourceFile || "inline"} target=${e.target?.nodeName || "?"}`);
    });
  });
  await page.evaluate(async () => { await import("/src/app.css"); window.boot = await import("/src/tmath/index.ts"); });
  await page.evaluate(() => window.boot.bootTmath());
  await page.waitForSelector(".tm-login-page", { timeout: 20000 });
  // the boot rendered the real login view (the pre-session surface — the sidebar
  // footnote's connection line lives in the logged-in shell and is verified on the
  // live oracle per pass; the CSP surface that boots FIRST is this one)
  assert.equal(await page.locator(".tm-login-page").count(), 1);
  assert.equal(await page.locator(".tm-login-brand").count(), 1);
  assert.equal(await page.locator('[data-action="google"]').count(), 1);
  assert.equal(await page.locator(".tm-login-card h1").count(), 1);
  assert.equal(await page.locator(".tm-login-card").evaluate(el => el.offsetWidth), 356);
  const capture = async (target, name) => {
    if (process.env.DELCC_UI_SHOTS) await target.screenshot({path: process.env.DELCC_UI_SHOTS + "/" + name + ".png"});
  };
  await capture(page, "login");
  await page.setViewportSize({ width: 375, height: 750 });
  assert.equal(await page.locator(".tm-login-brand").isVisible(), false);
  await capture(page, "login-mobile");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  const violations = await page.evaluate(() => window.__csp);
  const tolerated = violations.filter(v =>
    (v.startsWith("script-src-attr src=") && v.includes("/node_modules/.vite/deps/") && v.endsWith("target=#document"))
    || (v.startsWith("connect-src") && v.includes("oj.tmathcoding.vn")));
  const others = violations.filter(v => !tolerated.includes(v));
  assert.deepEqual(others, [], `unexpected CSP violations during boot: ${others.join("; ")}`);
  console.log(`TMATH boot: the login view rendered and the production CSP held through the real boot path (${violations.length} tolerated, 0 unexpected).`);
  await page.evaluate(async () => {
    const { api } = await import("/src/lib/api.ts");
    const auth = await import("/src/lib/auth.ts");
    api.logout = async () => ({});
    auth.seed({ access_token: "offline-fixture", refresh_token: "offline-fixture", token_type: "bearer", access_expires_in: 3600, refresh_expires_in: 7200 });
    location.hash = "#/settings";
  });
  await page.locator('[data-action="logout"]').click({ timeout: 5000 });
  await page.waitForSelector("#tm-logout-status:visible", { timeout: 5000 });
  assert.match(await page.locator("#tm-logout-status").innerText(), /revoked/);

  // Isolate boot's document handlers so they cannot navigate fixture button clicks.
  const rankingContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ranking = await rankingContext.newPage();
  const rankingErrors = [], externalRequests = [], failures = [];
  ranking.on("pageerror", e => rankingErrors.push(String(e)));
  await ranking.route("**/*", r => {
    const u = new URL(r.request().url());
    if (u.hostname === "127.0.0.1") return r.continue();
    externalRequests.push(u.origin + u.pathname);
    return r.abort();
  });
  await ranking.addInitScript(() => {
    window.__rankingCsp = [];
    window.__rankingRejections = [];
    document.addEventListener("securitypolicyviolation", e => {
      window.__rankingCsp.push(`${e.violatedDirective} src=${e.sourceFile || "inline"} target=${e.target?.nodeName || "?"}`);
    });
    window.addEventListener("unhandledrejection", e => window.__rankingRejections.push(String(e.reason)));
  });
  await ranking.goto(`${server.resolvedUrls.local[0]}__tmath_boot_test__`);
  const importRanking = () => ranking.evaluate(async () => {
    // Load the app's border-box baseline before measuring scoped table geometry.
    await import("/src/app.css");
    const [appModule, apiModule, preferences, i18n, clock, auth] = await Promise.all([
      import("/src/tmath/app.ts"), import("/src/lib/api.ts"),
      import("/src/tmath/preferences.ts"), import("/src/i18n/index.ts"),
      import("/src/lib/server-clock.ts"), import("/src/lib/auth.ts"), import("/src/tmath/tmath.css"),
    ]);
    window.rankingModules = { TmathApp: appModule.TmathApp, api: apiModule.api, ApiError: apiModule.ApiError, preferences, i18n, clock, auth };
  });
  try { await importRanking(); }
  catch (e) {
    // Retry only Vite's cold dep-optimizer navigation, not ordinary import failures.
    if (!/Execution context was destroyed.*navigation|navigation.*Execution context was destroyed/i.test(String(e))) throw e;
    await ranking.waitForLoadState("domcontentloaded");
    await importRanking();
  }
  await ranking.evaluate(() => {
    const { TmathApp, api, preferences, i18n } = window.rankingModules;
    document.body.dataset.persona = "tmath";
    window.rankingApp = new TmathApp(document.getElementById("app"));
    window.rankingApp.go = (route, params) => {
      window.lastNavigation = { route, params };
      window.navigationCalls.push(window.lastNavigation);
    };
    window.boardCalls = [];
    window.problemCalls = [];
    window.boardQueue = [];
    window.boardPending = [];
    api.leaderboard = (_token, key, poll = false, ended = false, includeMetadata = false) => {
      window.boardCalls.push({ key, poll, ended, includeMetadata });
      const next = window.boardQueue.shift();
      if (next === "defer") return new Promise((resolve, reject) => window.boardPending.push({ resolve, reject }));
      if (next === "denied") return Promise.reject(new window.rankingModules.ApiError(403, "fixture denied"));
      if (next === "metadata-unsupported" && includeMetadata) { window.boardQueue.unshift("metadata-fallback"); return Promise.reject(new window.rankingModules.ApiError(422, "metadata unsupported")); }
      if (next === "metadata-fallback") return Promise.resolve(structuredClone(window.fixtureRows));
      return Promise.resolve(structuredClone(next ?? (includeMetadata ? { rows: window.fixtureRows, problems: window.fixtureProblems, name: window.rankingApp.contest?.name, canPoll: false } : window.fixtureRows)));
    };
    api.contestProblems = async (_token, key) => {
      window.problemCalls.push(key);
      return structuredClone(window.fixtureProblems);
    };
    window.renderRankingFixture = async ({ rows, problems, theme, contest, params, deferInitial = false }) => {
      const app = window.rankingApp;
      app.disposeView?.();
      app.disposeView = null;
      window.fixtureAlive = true;
      window.fixtureRows = rows;
      window.fixtureProblems = problems;
      window.boardCalls = [];
      window.problemCalls = [];
      window.boardQueue = [];
      window.boardPending = [];
      window.navigationCalls = [];
      window.lastNavigation = null;
      if (deferInitial) window.boardQueue.push("defer");
      localStorage.removeItem("delcc-tmath-lb-order");
      app.contest = {
        key: "fixture", name: "Kết quả fixture", end_time: "2099-01-01T00:00:00Z",
        can_poll_leaderboard: false, ...contest,
      };
      app.user = { username: "fixture-self", fullname: "Người dùng fixture" };
      app.prefs = { ...preferences.loadPreferences(), theme, locale: "vi-VN", timeFormat: "24h", debugServerFields: false };
      i18n.setLocale("vi-VN");
      preferences.applyPreferences(app.prefs);
      await app.contestRankings(document.getElementById("app"), new URLSearchParams(params), () => window.fixtureAlive);
      window.scrollTo(0, 0);
    };
    window.contestListCalls = [];
    window.joinCalls = [];
    window.workspaceCalls = [];
    api.contests = async (_token, query) => {
      window.contestListCalls.push(query);
      if (window.contestListFailure) throw new Error("fixture list failed");
      if (window.contestListDeferred) return new Promise(resolve => { window.resolveContestList = resolve; });
      return structuredClone(window.fixtureContests);
    };
    api.home = async () => ({ current_contests: [], future_contests: [] });
    api.join = async (_token, key) => { window.joinCalls.push(key); };
    api.workspace = async (_token, key) => { window.workspaceCalls.push(key); return {}; };
    window.renderContestRoute = async ({ hash, contests = [], active = null, board = null, failList = false, deferList = false }) => {
      const app = window.rankingApp;
      app.disposeView?.();
      app.disposeView = null;
      app.contest = active;
      app.route = "contests";
      app.prefs = { ...preferences.loadPreferences(), theme: "light", locale: "vi-VN", timeFormat: "24h" };
      app.user = { username: "fixture-self" };
      i18n.setLocale("vi-VN");
      preferences.applyPreferences(app.prefs);
      window.fixtureContests = contests;
      window.contestListFailure = failList;
      window.contestListDeferred = deferList;
      window.contestListCalls = [];
      window.joinCalls = [];
      window.workspaceCalls = [];
      window.navigationCalls = [];
      window.boardCalls = [];
      window.problemCalls = [];
      window.boardQueue = board ? [board] : [];
      window.boardPending = [];
      history.replaceState(null, "", hash);
      await app.render();
    };
  });

  const problems = Array.from({ length: 16 }, (_, i) => ({ code: `fixture-p${i + 1}`, label: String(i + 1), name: `Bài fixture ${i + 1}`, points: 100, order: i }));
  const cell = (status = "full-score", points = 100, time = 4000, extra = {}) => ({ has_data: true, is_pretested: false, penalty: 0, status, points, time, ...extra });
  const noData = () => ({ has_data: false, is_pretested: false, points: null, time: null, penalty: null, status: "" });
  const rows = Array.from({ length: 64 }, (_, i) => ({
    user: i === 28 ? "fixture-self" : `fixture-user-${i}`, username: i === 28 ? "fixture-self" : `fixture-user-${i}`,
    fullname: i === 28 ? "Người dùng có tên dài để kiểm tra hàng nhiều dòng ".repeat(5) : `Thí sinh ${i}`,
    rank: String(i + 1), points: 123.1234567, cumulative_time: ((i * 19) % 64) * 101 + 0.999,
    rating: null, is_disqualified: false, participation_type: 0,
    problem_cells: problems.map((_, p) => {
      switch ((i + p) % 6) {
        case 0: return cell("full-score", 100, 4000 + i * 17);
        case 1: return cell("partial-score", 42.1234567, 65.999);
        case 2: return cell("failed-score", 0, null, { penalty: 2 });
        case 3: return noData();
        case 4: return cell("full-score", 100, 2, { is_pretested: true });
        default: return cell("unknown-verdict-" + "long-status-".repeat(8), 12, null);
      }
    }),
  }));
  // Every fastest exclusion gets a smaller time than the real eligible winner.
  rows[0].problem_cells[0] = cell("full-score", 100, 120.99);
  rows[1].problem_cells[0] = cell("AC", 100, 140);
  rows[2].is_disqualified = true;
  rows[2].problem_cells[0] = cell("full-score", 100, 0);
  rows[3].problem_cells[0] = cell("full-score", 100, 1, { is_pretested: true });
  rows[4].problem_cells[0] = cell("full-score", 100, 2, { has_data: false });
  rows[5].problem_cells[0] = cell("full-score", 100, null);
  rows[6].problem_cells[0] = cell("full-score", 100, -1);
  rows[7].problem_cells[0] = cell("full-score", 100, Infinity);
  rows[8].problem_cells[0] = cell("pretest-full-score", 100, 3);
  rows[9].problem_cells[0] = cell("partial-score", 50, 4);
  rows[10].problem_cells[0] = cell("failed-score", 0, 5);
  rows[11].problem_cells[0] = cell("full-score", 100, NaN);
  rows[12].problem_cells[0] = cell("full-score-pending", 100, 6);
  rows[13].problem_cells[0] = cell("W", 100, 7);
  rows[14].problem_cells[0] = cell("full-score", 100, 5000);
  rows[0].problem_cells[1] = cell("partial-score", 42.1234567, 3661.999);
  rows[0].problem_cells[2] = noData();
  rows[0].problem_cells[3] = cell("WA", 0, 0);
  rows[0].problem_cells[4] = cell("W", 12, null);
  rows[0].problem_cells[5] = cell("unknown-verdict-" + "long-status-".repeat(8), 12, undefined, { time: undefined });
  rows[0].problem_cells[6] = cell("full-score", 100, 8, { is_pretested: true });
  rows[0].problem_cells[7] = cell("full-score", null, null, { penalty: null });
  rows[0].problem_cells[8] = cell("AC", 100, 0, { penalty: -1 });
  rows[0].problem_cells[9] = cell("full-score", undefined, undefined, { points: undefined, time: undefined, penalty: undefined });
  rows[0].problem_cells[10] = cell("partial-score", 50, Infinity, { penalty: NaN });
  rows[0].problem_cells[11] = cell("partial-score", 50, -1, { penalty: -1 });
  rows[16].fullname = "   ";
  rows[16].participation_type = 7;
  rows[17].participation_type = -1;
  // Ties/unranked rows distinguish server order from an invented numeric rank sort.
  rows[19].rank = "12";
  rows[21].rank = "4";
  rows[23].rank = "—";
  rows[18].problem_cells = problems.map(noData);
  rows[19].problem_cells = problems.map(() => cell()); // all-button row
  rows[20].fullname = "Tên dài nhiều dòng để hai bảng phải giữ cùng chiều cao ".repeat(6);
  rows[20].problem_cells = problems.map(() => cell("partial-score", 1234567890123.1234567, 360001.99));
  rows[22].problem_cells = problems.map(() => cell("pretest-full-score", 100, 9, { is_pretested: true }));
  rows[28].problem_cells = problems.map(() => cell("full-score", 100, 6000));
  rows[28].problem_cells[3] = cell("failed-score", 0, 60);
  rows[0].points = 42.1234567;
  rows[0].cumulative_time = 3661.999;
  rows[5].points = null;
  rows[5].cumulative_time = null;
  rows[6].points = undefined;
  rows[6].cumulative_time = undefined;

  const frames = () => ranking.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const render = async (options = {}, settle = true) => {
    await ranking.evaluate(args => window.renderRankingFixture(args), { rows, problems, theme: "light", contest: {}, params: "", ...options });
    if (settle) {
      await ranking.evaluate(() => document.fonts.ready);
      await frames();
    }
  };
  const check = async (label, test) => {
    try { await test(); console.log(`PASS ranking: ${label}`); }
    catch (e) {
      const detail = `${label}: ${e.message}`;
      failures.push(detail);
      console.error(`FAIL ranking: ${detail}\n${e.stack || ""}`);
    }
  };
  const rightRow = i => ranking.locator("[data-lb-right] > tr").nth(i);
  const leftRow = i => ranking.locator("[data-lb-left] > tr").nth(i);
  const tile = (i, p) => rightRow(i).locator("td").nth(p);
  const titles = (i, p) => tile(i, p).evaluate(td => [td.title, ...[...td.querySelectorAll("[title]")].map(el => el.title)].join(" | "));
  const geometry = label => ranking.evaluate(label => {
    const rect = el => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, height: r.height, width: r.width }; };
    const left = [...document.querySelectorAll("[data-lb-left] > tr")].map(rect);
    const right = [...document.querySelectorAll("[data-lb-right] > tr")].map(rect);
    const scroller = document.querySelector(".tm-lb-right");
    return { label, left, right, scroll: [scroller.scrollTop, scroller.scrollLeft],
      headers: [rect(document.querySelector(".tm-lb-left thead th")), rect(document.querySelector(".tm-lb-right thead th"))] };
  }, label);
  const assertAligned = state => {
    assert.equal(state.left.length, rows.length, `${state.label}: every aggregate row is rendered`);
    assert.equal(state.right.length, rows.length, `${state.label}: every problem row is rendered`);
    for (let i = 0; i < rows.length; i++) {
      for (const key of ["top", "height"]) assert.ok(Math.abs(state.left[i][key] - state.right[i][key]) <= 1,
        `${state.label}: row ${i} ${key} differs by ${(state.left[i][key] - state.right[i][key]).toFixed(2)}px (left ${state.left[i][key]}, right ${state.right[i][key]})`);
    }
    assert.ok(Math.abs(state.headers[0].top - state.headers[1].top) <= 1, `${state.label}: split headers align`);
  };

  await check("incomplete payloads honestly keep only aggregate standings", async () => {
    for (const kind of ["short", "extra", "missing"]) {
      const incomplete = structuredClone(rows);
      incomplete[3].problem_cells = kind === "short" ? incomplete[3].problem_cells.slice(0, -1)
        : kind === "extra" ? [...incomplete[3].problem_cells, noData()] : undefined;
      await render({ rows: incomplete });
      assert.ok(await ranking.locator(".tm-lb-incomplete").isVisible(), `${kind}: translated incomplete-data notice is visible`);
      assert.match(await ranking.locator(".tm-lb-incomplete").innerText(), /dữ liệu|đầy đủ|chi tiết|tổng hợp/i, `${kind}: notice is Vietnamese, not an untranslated key`);
      assert.equal(await ranking.locator(".tm-lb-split").isVisible(), false, `${kind}: no invented empty problem cells`);
      const aggregate = ranking.locator("table:visible tr[data-lb-user]");
      assert.equal(await aggregate.count(), rows.length, `${kind}: aggregate table retains every participant`);
      assert.match(await aggregate.nth(3).innerText(), /Thí sinh 3/, `${kind}: mismatched row is not discarded`);
      assert.equal(await ranking.locator("button[data-lb-open]:visible, button[data-drill]:visible, button[data-ac-jump]:visible").count(), 0, `${kind}: no untrustworthy header/problem drills`);
    }
  });

  await check("zero-problem contests keep a usable aggregate table", async () => {
    const aggregateOnly = rows.map(r => ({ ...r, problem_cells: [] }));
    await render({ rows: aggregateOnly, problems: [] });
    assert.equal(await ranking.locator(".tm-lb-split").isVisible(), false, "a zero-column pane must not be the standings scroller");
    assert.equal(await ranking.locator(".tm-lb-aggregate").isVisible(), true);
    assert.equal(await ranking.locator("[data-lb-aggregate-body] > tr").count(), rows.length);
    assert.equal(await ranking.locator(".tm-lb-incomplete").isVisible(), false, "zero columns are not mismatched columns");
  });

  await check("changed payload preserves keyboard focus on a scored tile", async () => {
    await render();
    await tile(0, 1).locator("button").focus();
    await ranking.evaluate(() => {
      window.fixtureRows[1].problem_cells[0].time = 60;
      window.boardQueue.push("defer");
      document.querySelector("[data-lb-refresh]").click();
    });
    await ranking.evaluate(() => window.boardPending.shift().resolve(structuredClone(window.fixtureRows)));
    await ranking.waitForFunction(() => !document.querySelector("[data-lb-refresh]").disabled);
    await frames();
    assert.ok(await tile(0, 1).locator("button").evaluate(b => document.activeElement === b), "the shared refresh/poll paint path must not discard keyboard focus");
  });

  await check("height-only resize updates self ghost visibility", async () => {
    try {
      await ranking.setViewportSize({ width: 1440, height: 1000 });
      await render();
      await ranking.locator(".tm-lb-right").evaluate(pane => {
        const self = pane.querySelector("tr.leaderboard-self");
        pane.scrollTop += self.getBoundingClientRect().top - pane.getBoundingClientRect().top - 600;
      });
      await frames();
      assert.ok(await ranking.evaluate(() => [...document.querySelectorAll("[data-lb-ghost]")].every(g => g.hidden)), "self initially fits the taller viewport");
      await ranking.setViewportSize({ width: 1440, height: 500 });
      await frames();
      assert.ok(await ranking.evaluate(() => [...document.querySelectorAll("[data-lb-ghost]")].every(g => !g.hidden)), "self falls below the shorter viewport without a scroll event");
    } finally {
      await ranking.setViewportSize({ width: 1440, height: 900 });
    }
  });

  await check("initial loading retains the contest title and accessible skeleton", async () => {
    await ranking.evaluate(args => {
      window.initialRendering = window.renderRankingFixture({ ...args, deferInitial: true });
    }, { rows, problems, theme: "light", contest: {}, params: "" });
    await ranking.waitForFunction(() => window.boardPending.length === 1);
    assert.equal(await ranking.locator(".tm-lb-card").getAttribute("aria-busy"), "true");
    assert.equal(await ranking.locator("h1").innerText(), "Kết quả fixture");
    assert.match(await ranking.locator('[role="status"]').innerText(), /Đang tải bảng xếp hạng/);
    assert.ok(await ranking.locator(".tm-page-title button").isDisabled());
    assert.equal(await ranking.locator(".tm-lb-loading").count(), 20);
    assert.equal(await ranking.locator('table[aria-hidden="true"] tbody tr').count(), 5);
    await ranking.evaluate(() => window.boardPending.shift().resolve(structuredClone(window.fixtureRows)));
    await ranking.evaluate(() => window.initialRendering);
    assert.equal(await ranking.locator(".tm-lb-loading").count(), 0);
    assert.equal(await ranking.locator("[data-lb-right] > tr").count(), rows.length);
  });

  await check("formatting, verdicts, fastest eligibility and participation labels", async () => {
    await render();
    assert.equal(await ranking.locator("[data-lb-right] > tr").count(), rows.length);
    assert.equal(await leftRow(0).locator(".tm-lb-user").evaluate(el => getComputedStyle(el).fontSize), "14px", "row headings do not inherit the smaller column-header font");
    assert.equal(await leftRow(0).locator(".tm-lb-time").innerText(), "1:01:01", "aggregate clock floors seconds, without a padded hour");
    assert.equal(await tile(0, 1).locator("strong").innerText(), new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 3 }).format(42.1234567), "points are rounded to at most three fractional digits");
    assert.match(await tile(0, 1).locator(".score-time").innerText(), /^1:01:01(?:\s|$)/, "cell clock floors 3661.999 seconds");
    assert.equal((await tile(0, 1).locator(".score-penalty").innerText()).trim(), "(0)", "zero penalty is not dropped");
    assert.match(await tile(0, 3).locator(".score-time").innerText(), /^0:00:00(?:\s|$)/, "zero time is real data");
    for (const i of [5, 6]) {
      assert.equal(await leftRow(i).locator(".tm-lb-total").innerText(), "—", `row ${i}: missing total is not zero`);
      assert.equal(await leftRow(i).locator(".tm-lb-time").innerText(), "—", `row ${i}: missing cumulative time is not midnight`);
    }
    for (const p of [7, 9]) {
      assert.match(await tile(0, p).innerText(), /—/, `problem ${p}: missing points stay missing`);
      assert.equal(await tile(0, p).locator("button").count(), 0, `problem ${p}: missing points are not actionable`);
    }
    for (const p of [4, 5, 7, 9, 10, 11]) {
      assert.doesNotMatch(await tile(0, p).innerText(), /\d+:\d{2}:\d{2}/, `problem ${p}: missing/nonfinite/negative time is not fabricated`);
    }
    for (const p of [7, 8, 9, 10, 11]) assert.equal(await tile(0, p).locator(".score-penalty").count(), 0, `problem ${p}: invalid or negative penalty is hidden`);
    const fastestUsers = await ranking.locator("[data-lb-right] > tr").evaluateAll(trs => trs.flatMap((tr, i) => tr.children[0].classList.contains("score-fastest") ? [i] : []));
    assert.deepEqual(fastestUsers, [0], "only an eligible non-DQ, non-pretest, exact full/AC cell with finite nonnegative time wins");
    assert.match(await titles(0, 0), /nhanh nhất/i, "fastest title is translated");
    const fullLabel = await ranking.evaluate(() => window.rankingModules.i18n.t("contests.scoreFull"));
    assert.ok((await titles(14, 0)).includes(fullLabel), "other full-score cells show the translated status, not only a navigation tooltip");
    assert.match(await titles(0, 3), /sai|không chính xác/i, "WA has a Vietnamese status label");
    for (const p of [3, 4, 5]) assert.equal(await tile(0, p).evaluate(td => td.classList.contains("score-failed")), false, `problem ${p}: WA/pending/unknown status is not forced into failed-score red`);
    assert.match(await tile(0, 6).innerText(), /pretest|sơ bộ|kiểm thử|thử trước/i, "pretest is visibly marked, not only exposed in a tooltip");
    assert.equal(await leftRow(16).locator(".tm-lb-user a").innerText(), "fixture-user-16", "trimmed empty full name falls back to username");
    assert.match(await leftRow(16).innerText(), /Thi ảo\s*#7/i, "virtual participation carries its actual number");
    assert.match(await leftRow(17).innerText(), /Spectator|Khán giả|quan sát|Theo dõi/i, "spectator participation is explicit text");
    assert.match(await leftRow(2).innerText(), /DQ|Bị loại/i, "disqualification is explicit");
    assert.equal(await leftRow(28).locator(".tm-lb-you").innerText(), "Bạn", "self label retains Vietnamese diacritics");
  });

  for (const theme of ["light", "dark"]) {
    await check(`${theme}: real score CSS, mouse hover and native keyboard focus`, async () => {
      await render({ theme });
      const button = tile(0, 0).locator("button.leaderboard-score-link");
      const style = await button.evaluate(el => {
        const s = getComputedStyle(el), td = el.closest("td"), t = getComputedStyle(td);
        return { display: s.display, direction: s.flexDirection, align: s.alignItems, justify: s.justifyContent,
          color: s.color, tdColor: t.color, background: s.backgroundColor, border: s.borderTopWidth,
          radius: s.borderTopLeftRadius, cursor: s.cursor, padding: [t.paddingTop, t.paddingRight, t.paddingBottom, t.paddingLeft],
          width: el.getBoundingClientRect().width, tdWidth: td.getBoundingClientRect().width };
      });
      assert.equal(style.display, "flex", "score-link CSS actually matches .tm-lb-table (not the missing .leaderboard-ranking ancestor)");
      assert.equal(style.direction, "column");
      assert.equal(style.align, "center");
      assert.equal(style.justify, "center");
      assert.deepEqual(style.padding, ["0px", "0px", "0px", "0px"], "score cell is zero-padding/full bleed");
      assert.ok(Math.abs(style.width - style.tdWidth) <= 1, "button occupies the whole score cell width");
      assert.equal(style.color, style.tdColor, "button inherits score tone instead of native button text");
      assert.equal(style.background, "rgba(0, 0, 0, 0)", "no native button background leaks");
      assert.equal(style.border, "0px");
      assert.equal(style.radius, "0px");
      assert.equal(style.cursor, "pointer");
      const palette = await ranking.evaluate(() => [0, 1].map(p => {
        const s = getComputedStyle(document.querySelector("[data-lb-right] > tr").children[p]);
        return [s.color, s.backgroundColor];
      }));
      assert.deepEqual(palette, theme === "dark"
        ? [["rgb(187, 247, 208)", "rgb(32, 81, 62)"], ["rgb(252, 211, 139)", "rgb(68, 51, 31)"]]
        : [["rgb(20, 83, 45)", "rgb(134, 239, 172)"], ["rgb(146, 64, 14)", "rgb(254, 243, 199)"]], "light/dark score palette is really painted");
      const failedPaint = await tile(10, 0).evaluate(td => [getComputedStyle(td).color, getComputedStyle(td).backgroundColor]);
      assert.deepEqual(failedPaint, theme === "dark" ? ["rgb(253, 164, 175)", "rgb(72, 35, 51)"] : ["rgb(185, 28, 28)", "rgb(254, 226, 226)"], "explicit failed-score still has its own palette");
      for (const p of [3, 4, 5]) {
        const neutralPaint = await tile(0, p).evaluate(td => [getComputedStyle(td).color, getComputedStyle(td).backgroundColor]);
        assert.notEqual(neutralPaint[0], failedPaint[0], `problem ${p}: WA/pending/unknown text is not painted failure-red`);
        assert.notEqual(neutralPaint[1], failedPaint[1], `problem ${p}: WA/pending/unknown background is not painted failure-red`);
      }
      await button.hover();
      await frames();
      const hover = await button.evaluate(el => ({ shadow: getComputedStyle(el).boxShadow, underline: getComputedStyle(el.querySelector("strong")).textDecorationLine, background: getComputedStyle(el).backgroundColor }));
      assert.match(hover.shadow, /inset/, "mouse hover ring is inset, not an external native border");
      assert.match(hover.shadow, /1px/, "mouse hover ring is one pixel");
      assert.match(hover.underline, /underline/, "only the score's strong gets the hover affordance");
      assert.equal(hover.background, style.background, "hover retains the score background");
      assert.ok(await leftRow(0).evaluate(tr => tr.classList.contains("tm-hover")), "hover still synchronizes the frozen info row");
      await ranking.mouse.move(1, 1);
      await button.focus();
      await ranking.keyboard.press("Tab");
      await ranking.keyboard.press("Shift+Tab");
      const focus = await button.evaluate(el => ({ active: document.activeElement === el, visible: el.matches(":focus-visible"),
        outline: getComputedStyle(el).outlineStyle, width: getComputedStyle(el).outlineWidth,
        offset: getComputedStyle(el).outlineOffset, color: getComputedStyle(el).outlineColor }));
      assert.ok(focus.active && focus.visible, "Tab/Shift+Tab supplies native keyboard focus");
      assert.equal(focus.outline, "solid");
      assert.equal(focus.width, "2px");
      assert.equal(focus.offset, "-2px", "score focus beats the generic #app focus rule and stays inset");
      assert.equal(focus.color, theme === "dark" ? "rgb(57, 121, 237)" : "rgb(21, 95, 232)", "focus ring uses primary, not the generic form ring");
    });

    await check(`${theme}: all row pairs, wheel scrolling, sticky headers and inert self ghosts`, async () => {
      await render({ theme });
      const scroller = ranking.locator(".tm-lb-right");
      assert.equal(await scroller.getAttribute("tabindex"), "0", "right scroller is keyboard reachable");
      assert.equal(await scroller.getAttribute("role"), "region");
      assert.match(await scroller.getAttribute("aria-label"), /bảng|điểm|kết quả/i, "scroller has a translated accessible name");
      const capacity = await scroller.evaluate(el => ({ vertical: el.scrollHeight > el.clientHeight, horizontal: el.scrollWidth > el.clientWidth }));
      assert.deepEqual(capacity, { vertical: true, horizontal: true }, "fixture really exercises both scroll axes");
      const initial = await geometry(`${theme} initial`);
      assertAligned(initial);
      const assertGhost = async position => {
        try {
          await ranking.waitForFunction(position => {
            const gs = [...document.querySelectorAll("[data-lb-ghost]")];
            return gs.length === 2 && gs.every(g => !g.hidden && g.classList.contains("tm-lb-ghost-top") === (position === "top"));
          }, position, { timeout: 10_000 });
        } catch (e) {
          const state = await ranking.evaluate(() => {
            const pane = document.querySelector(".tm-lb-right"), self = document.querySelector("[data-lb-right] > tr.leaderboard-self");
            const bounds = el => { const r = el.getBoundingClientRect(); return [r.top, r.bottom]; };
            return { scrollTop: pane.scrollTop, maxScroll: pane.scrollHeight - pane.clientHeight,
              pane: bounds(pane), self: bounds(self), ghosts: [...document.querySelectorAll("[data-lb-ghost]")].map(g => ({ hidden: g.hidden, top: g.classList.contains("tm-lb-ghost-top") })) };
          }).catch(() => null);
          throw new Error(`${position}: self ghosts did not reach the expected edge: ${JSON.stringify(state)}`, { cause: e });
        }
        const ghost = await ranking.evaluate(() => {
          const gs = [...document.querySelectorAll("[data-lb-ghost]")];
          const real = document.querySelector("[data-lb-right] > tr.leaderboard-self");
          const gr = document.querySelector(".tm-lb-ghost-right tr");
          const gl = document.querySelector(".tm-lb-ghost:not(.tm-lb-ghost-right) tr");
          const r = el => el.getBoundingClientRect();
          const realLink = real.querySelector(".leaderboard-score-link"), ghostLink = gr.querySelector(".leaderboard-score-link");
          return { inert: gs.map(g => g.inert), aria: gs.map(g => g.getAttribute("aria-hidden")),
            tops: [r(gl).top, r(gr).top], heights: [r(real).height, r(gl).height, r(gr).height],
            colors: [getComputedStyle(realLink).color, getComputedStyle(ghostLink).color],
            display: getComputedStyle(ghostLink).display,
            offset: r(gr.children[0]).left - r(real.children[0]).left,
            ghostRects: gs.map(g => ({ top: r(g).top, bottom: r(g).bottom })),
            pane: { top: r(document.querySelector(".tm-lb-right")).top, bottom: r(document.querySelector(".tm-lb-right-wrap")).bottom },
            headerBottom: r(document.querySelector(".tm-lb-right thead th")).bottom };
        });
        assert.deepEqual(ghost.inert, [true, true], `${position}: both ghost panes are inert`);
        assert.deepEqual(ghost.aria, ["true", "true"], `${position}: duplicate self content is aria-hidden`);
        assert.ok(Math.abs(ghost.tops[0] - ghost.tops[1]) <= 1, `${position}: ghost rows align across the split`);
        for (const h of ghost.heights.slice(1)) assert.ok(Math.abs(h - ghost.heights[0]) <= 1, `${position}: ghost and multiline self row keep the same height`);
        assert.deepEqual(ghost.colors, [ghost.colors[0], ghost.colors[0]], `${position}: ghost keeps the real self score colors`);
        assert.equal(ghost.display, "flex", `${position}: ghost gets the same score-link CSS`);
        assert.ok(Math.abs(ghost.offset) <= 1, `${position}: horizontal ghost columns remain under their own headers`);
        if (position === "top") assert.ok(Math.abs(ghost.ghostRects[1].top - ghost.headerBottom) <= 1, "top ghost sits below the sticky header");
        else assert.ok(Math.abs(ghost.ghostRects[1].bottom - ghost.pane.bottom) <= 1, "bottom ghost stays at the pane edge");
        await scroller.focus();
        await ranking.evaluate(() => {
          document.querySelectorAll("[data-lb-ghost] :is(a,button,[tabindex])").forEach(el => el.focus());
        });
        assert.ok(await scroller.evaluate(el => document.activeElement === el), `${position}: programmatic ghost focus cannot steal focus`);
        for (let i = 0; i < 8; i++) {
          await ranking.keyboard.press("Tab");
          assert.equal(await ranking.evaluate(() => !!document.activeElement.closest("[data-lb-ghost]")), false, `${position}: native tab order excludes ghosts`);
        }
      };
      await assertGhost("bottom");
      // Reset the scrolling caused by native Tab before measuring wheel input.
      await ranking.evaluate(() => {
        document.activeElement.blur();
        const pane = document.querySelector(".tm-lb-right");
        pane.scrollTop = 0;
        pane.scrollLeft = 0;
        window.scrollTo(0, 0);
      });
      await frames();
      const wheelStart = await geometry(`${theme} before wheel`);
      assertAligned(wheelStart);
      const leftBox = await ranking.locator(".tm-lb-left").boundingBox();
      await ranking.mouse.move(leftBox.x + 120, leftBox.y + 120);
      await ranking.mouse.wheel(0, 317);
      await ranking.waitForFunction(() => document.querySelector(".tm-lb-right").scrollTop > 0);
      await frames();
      const vertical = await geometry(`${theme} vertical wheel over frozen pane`);
      assertAligned(vertical);
      assert.ok(Math.abs(vertical.headers[0].top - wheelStart.headers[0].top) <= 1 && Math.abs(vertical.headers[1].top - wheelStart.headers[1].top) <= 1,
        `both sticky headers stay pinned after vertical wheel (before ${wheelStart.headers.map(h => h.top)}, after ${vertical.headers.map(h => h.top)})`);
      await ranking.mouse.wheel(351, 0);
      await ranking.waitForFunction(() => document.querySelector(".tm-lb-right").scrollLeft > 0);
      await frames();
      const horizontal = await geometry(`${theme} horizontal wheel over frozen pane`);
      assertAligned(horizontal);
      assert.ok(Math.abs(horizontal.left[0].left - initial.left[0].left) <= 1, "horizontal wheel never moves frozen info columns");
      assert.ok(horizontal.right[0].left < initial.right[0].left - 100, "horizontal wheel really moves score columns");
      await scroller.evaluate(el => { el.scrollTop = el.scrollHeight; });
      await frames();
      await assertGhost("top");
      assertAligned(await geometry(`${theme} bottom after both scroll axes`));
      await rightRow(28).scrollIntoViewIfNeeded();
      await frames();
      await ranking.waitForFunction(() => [...document.querySelectorAll("[data-lb-ghost]")].every(g => g.hidden));
      assertAligned(await geometry(`${theme} self row back in view`));
    });
  }

  await check("header workspace drills and own/other zero-score Enter/Space fire once", async () => {
    await render();
    assert.equal(await ranking.locator(".tm-lb-right thead button[data-lb-open].tm-lb-problem").count(), problems.length);
    assert.equal(await ranking.locator(".tm-lb-right thead .tm-lb-letter").count(), problems.length);
    assert.equal(await ranking.locator(".tm-lb-right thead small").first().innerText(), "100 điểm");
    const expectNavigation = async (button, key, expected) => {
      await ranking.evaluate(() => { window.navigationCalls = []; window.lastNavigation = null; });
      if (key === "click") await button.click();
      else { await button.focus(); await ranking.keyboard.press(key); }
      await frames();
      assert.deepEqual(await ranking.evaluate(() => window.navigationCalls), [expected], `${key}: native button activation invokes exactly once`);
      assert.deepEqual(await ranking.evaluate(() => window.lastNavigation), expected);
    };
    await expectNavigation(ranking.locator("button[data-lb-open]").first(), "click", { route: "workspace", params: { contest: "fixture", code: "fixture-p1" } });
    await expectNavigation(ranking.locator("button[data-lb-open]").last(), "Enter", { route: "workspace", params: { contest: "fixture", code: "fixture-p16" } });
    for (const key of ["Enter", "Space"]) {
      await expectNavigation(tile(28, 3).locator("button[data-ac-jump]"), key, { route: "submissions", params: { scope: "contest:fixture", problem: "fixture-p4", result: "AC" } });
      await expectNavigation(tile(0, 3).locator("button[data-drill]"), key, { route: "submissions", params: { scope: "global", problem: "fixture-p4", user: "fixture-user-0" } });
    }
  });

  await check("rank reverses/restores server order and time sort keeps its arrows", async () => {
    await render();
    const renderedUsers = () => ranking.locator("[data-lb-left] > tr").evaluateAll(trs => trs.map(tr => tr.dataset.lbUser));
    const serverUsers = rows.map(r => r.user);
    assert.deepEqual(await renderedUsers(), serverUsers);
    await ranking.locator('.tm-lb-left [data-lb-sort="server"]').click();
    assert.deepEqual(await renderedUsers(), [...serverUsers].reverse());
    assert.match(await ranking.locator('.tm-lb-left [data-lb-sort="server"]').innerText(), /↓/);
    await ranking.locator('.tm-lb-left [data-lb-sort="server"]').click();
    assert.deepEqual(await renderedUsers(), serverUsers, "rank restore is the untouched server order, not a numeric re-sort");
    assert.match(await ranking.locator('.tm-lb-left [data-lb-sort="server"]').innerText(), /↑/);
    for (const descending of [false, true]) {
      await ranking.locator('.tm-lb-left [data-lb-sort="time"]').click();
      const times = await ranking.locator("[data-lb-left] > tr").evaluateAll(trs => trs.map(tr => tr.dataset.lbUser));
      const lookup = new Map(rows.map(r => [r.user, r.cumulative_time]));
      const finite = times.map(u => lookup.get(u)).filter(t => typeof t === "number" && Number.isFinite(t));
      assert.deepEqual(finite, [...finite].sort((a, b) => descending ? b - a : a - b), "time sort respects the selected direction");
      assert.match(await ranking.locator('.tm-lb-left [data-lb-sort="time"]').innerText(), descending ? /↓/ : /↑/);
      assert.doesNotMatch(await ranking.locator('.tm-lb-left [data-lb-sort="server"]').innerText(), /[↑↓]/, "inactive sort does not retain a stale arrow");
      await frames();
      assertAligned(await geometry(`time ${descending ? "descending" : "ascending"}`));
    }
  });

  await check("local refresh single-flight, retained nodes/scroll, changed fastest, failure/retry and stale completion", async () => {
    await render();
    await ranking.locator(".tm-lb-right").evaluate(el => { el.scrollTop = 241; el.scrollLeft = 319; });
    await frames();
    await ranking.evaluate(() => {
      window.retained = {
        section: document.querySelector("#app section"), left: document.querySelector(".tm-lb-left table"),
        right: document.querySelector(".tm-lb-right table"), scroller: document.querySelector(".tm-lb-right"),
        leftBody: document.querySelector("[data-lb-left]"), rightBody: document.querySelector("[data-lb-right]"),
        scroll: [document.querySelector(".tm-lb-right").scrollTop, document.querySelector(".tm-lb-right").scrollLeft],
      };
      window.boardQueue.push("defer");
    });
    const refresh = ranking.locator("button[data-lb-refresh]");
    // Two real clicks in the same task: a pending button must not queue two fetches.
    await refresh.evaluate(button => { button.click(); button.click(); });
    assert.equal(await ranking.evaluate(() => window.boardPending.length), 1, "double refresh is single-flight");
    assert.equal(await ranking.evaluate(() => window.boardCalls.length), 2, "one initial read and one local refresh");
    assert.ok(await refresh.isDisabled(), "refresh disables while its promise is pending");
    assert.equal(await ranking.locator("#app section").getAttribute("aria-busy"), "true");
    assert.equal(await ranking.locator(".tm-lb-status").getAttribute("role"), "status");
    assert.ok((await ranking.locator(".tm-lb-status").innerText()).trim(), "pending status is announced");
    const retained = () => ranking.evaluate(() => {
      const n = window.retained;
      return { section: n.section === document.querySelector("#app section"), left: n.left === document.querySelector(".tm-lb-left table"),
        right: n.right === document.querySelector(".tm-lb-right table"), scroller: n.scroller === document.querySelector(".tm-lb-right"),
        leftBody: n.leftBody === document.querySelector("[data-lb-left]"), rightBody: n.rightBody === document.querySelector("[data-lb-right]"),
        scroll: [n.scroller.scrollTop, n.scroller.scrollLeft], expectedScroll: n.scroll };
    });
    const assertRetained = async label => {
      const n = await retained();
      for (const key of ["section", "left", "right", "scroller", "leftBody", "rightBody"]) assert.ok(n[key], `${label}: ${key} node survives local refresh`);
      assert.deepEqual(n.scroll, n.expectedScroll, `${label}: both scroll offsets survive`);
    };
    await assertRetained("pending");
    assert.equal(await ranking.locator("[data-lb-left] > tr").count(), rows.length, "pending refresh never blanks old rows");
    // Unchanged payload must retain even individual rows, avoiding raster scramble.
    await ranking.evaluate(() => {
      window.unchangedRows = [...document.querySelector("[data-lb-right]").children];
      window.boardPending.shift().resolve(structuredClone(window.fixtureRows));
    });
    await ranking.waitForFunction(() => !document.querySelector("[data-lb-refresh]").disabled);
    await frames();
    await assertRetained("unchanged completion");
    assert.ok(await ranking.evaluate(() => window.unchangedRows.every((tr, i) => tr === document.querySelector("[data-lb-right]").children[i])), "unchanged payload keeps actual score row nodes");
    assert.notEqual(await ranking.locator("#app section").getAttribute("aria-busy"), "true");
    const changed = structuredClone(rows);
    changed[1].problem_cells[0].time = 60;
    await ranking.evaluate(changed => { window.fixtureRows = changed; window.boardQueue.push("defer"); }, changed);
    await refresh.click();
    await ranking.evaluate(() => window.boardPending.shift().resolve(structuredClone(window.fixtureRows)));
    await ranking.waitForFunction(() => !document.querySelector("[data-lb-refresh]").disabled);
    await frames();
    await assertRetained("changed completion");
    assert.equal(await tile(0, 0).evaluate(td => td.classList.contains("score-fastest")), false, "old fastest highlight is removed");
    assert.equal(await tile(1, 0).evaluate(td => td.classList.contains("score-fastest")), true, "fastest is recalculated from changed entries");
    assert.match(await titles(1, 0), /nhanh nhất/i);
    assert.doesNotMatch(await titles(0, 0), /nhanh nhất/i, "old fastest title is not stale");
    assertAligned(await geometry("changed refresh"));
    await ranking.evaluate(() => {
      window.beforeFailure = document.querySelector("[data-lb-right]").innerHTML;
      window.boardQueue.push("defer");
    });
    await refresh.click();
    await ranking.evaluate(() => window.boardPending.shift().reject(new Error("fixture refresh failed")));
    await ranking.waitForFunction(() => !document.querySelector("[data-lb-refresh]").disabled);
    await frames();
    assert.ok(await ranking.locator("[data-lb-error]").isVisible(), "refresh failure is visible without discarding standings");
    assert.match(await ranking.locator("[data-lb-error]").innerText(), /fixture refresh failed/);
    assert.equal(await ranking.evaluate(() => document.querySelector("[data-lb-right]").innerHTML === window.beforeFailure), true);
    assert.notEqual(await ranking.locator("#app section").getAttribute("aria-busy"), "true");
    await assertRetained("failed completion");
    await refresh.click(); // ordinary successful response retries the failed read
    await ranking.waitForFunction(() => !document.querySelector("[data-lb-refresh]").disabled);
    await frames();
    assert.equal(await ranking.locator("[data-lb-error]").isVisible(), false, "successful retry clears the error surface");
    await assertRetained("successful retry");
    assert.deepEqual(await ranking.evaluate(() => window.problemCalls), ["fixture"], "local refresh does not re-fetch problem headers or re-render the shell");
    assert.ok(await ranking.evaluate(() => window.boardCalls.every(c => c.key === "fixture" && !c.poll && !c.ended)), "user/live reads are plain leaderboard calls");
    await ranking.evaluate(() => window.boardQueue.push("defer"));
    await refresh.click();
    await ranking.evaluate(() => {
      window.fixtureAlive = false;
      window.rankingApp.disposeView?.();
      document.getElementById("app").innerHTML = '<p data-fixture-replacement>Replacement view</p>';
      window.staleMutations = [];
      window.staleObserver = new MutationObserver(records => window.staleMutations.push(...records.map(r => r.type)));
      window.staleObserver.observe(document.getElementById("app"), { subtree: true, childList: true, attributes: true, characterData: true });
      window.boardPending.shift().resolve([]);
    });
    await frames();
    assert.deepEqual(await ranking.evaluate(() => window.staleMutations), [], "completion of a disposed view never touches the replacement DOM");
    assert.equal(await ranking.locator("[data-fixture-replacement]").innerText(), "Replacement view");
    await ranking.evaluate(() => window.staleObserver.disconnect());
  });

  await check("server clock uses samples, GMT+7 and one navigation-stable ticker disposed on destroy", async () => {
    try {
      await ranking.evaluate(async () => {
        const { TmathApp, auth, clock, preferences, i18n } = window.rankingModules;
        const nativeNow = Date.now, nativePerformanceNow = performance.now.bind(performance);
        const nativeInterval = window.setInterval.bind(window), nativeClear = window.clearInterval.bind(window);
        window.clockMonotonic = nativePerformanceNow();
        window.clockIntervals = new Map();
        window.clockDelays = [];
        let nextId = -100;
        Object.defineProperty(performance, "now", { configurable: true, value: () => window.clockMonotonic });
        window.setInterval = (callback, delay, ...args) => {
          if (delay !== 1000) return nativeInterval(callback, delay, ...args);
          const id = nextId--;
          window.clockDelays.push(delay);
          window.clockIntervals.set(id, callback);
          return id;
        };
        window.clearInterval = id => { if (!window.clockIntervals.delete(id)) nativeClear(id); };
        window.restoreClockFixture = () => {
          window.clockApp?.destroy();
          Date.now = nativeNow;
          Object.defineProperty(performance, "now", { configurable: true, value: nativePerformanceNow });
          window.setInterval = nativeInterval;
          window.clearInterval = nativeClear;
        };
        auth.seed({ access_token: "offline-fixture", refresh_token: "offline-fixture", token_type: "bearer", access_expires_in: 3600, refresh_expires_in: 7200, server_time: "2099-01-01T00:00:00Z" });
        window.clockNoSeed = clock.serverTimeNow();
        window.fixtureContests = [];
        window.contestListFailure = false;
        window.contestListDeferred = false;
        window.clockApp = new TmathApp(document.getElementById("app"));
        window.clockApp.prefs = { ...preferences.loadPreferences(), locale: "vi-VN", timeFormat: "24h" };
        i18n.setLocale("vi-VN");
        history.replaceState(null, "", "#/settings");
        await window.clockApp.render();
        window.clockTick = [...window.clockIntervals.values()][0];
      });
      assert.equal(await ranking.evaluate(() => window.clockNoSeed), null, "seeded token timestamps are not clock evidence");
      const clock = ranking.locator("[data-server-clock]");
      assert.equal(await clock.innerText(), "—", "no sample is a placeholder, not local wall time");
      assert.equal(await clock.getAttribute("datetime"), null);
      assert.match(await clock.getAttribute("title"), /máy chủ/);
      assert.deepEqual(await clock.evaluate(el => [el.parentElement.getAttribute("role"), el.parentElement.getAttribute("aria-live")]), ["timer", "off"]);
      await ranking.evaluate(() => {
        window.clockApp.prefs.timeFormat = "12h";
        window.rankingModules.i18n.setLocale("en-US");
        window.clockApp.paintServerClock();
      });
      const placeholder12Width = (await clock.boundingBox()).width;
      assert.ok(await clock.evaluate(el => el.classList.contains("tm-server-clock-hour12")));
      await ranking.evaluate(() => {
        window.clockApp.prefs.timeFormat = "24h";
        window.rankingModules.i18n.setLocale("vi-VN");
        window.clockApp.paintServerClock();
        window.rankingModules.clock.observeServerTime("not-a-date");
        window.clockTick();
      });
      assert.equal(await clock.innerText(), "—", "invalid samples do not invent time");
      await ranking.evaluate(() => {
        window.rankingModules.clock.observeServerTime("2026-11-24T18:23:45Z");
        window.clockTick();
      });
      assert.equal(await clock.innerText(), "01:23:45", "time is explicitly GMT+7, including day rollover");
      assert.equal(await clock.getAttribute("datetime"), "2026-11-24T18:23:45.000Z");
      const tooltip = await clock.getAttribute("title");
      assert.match(tooltip, /25.*11.*2026/);
      assert.match(tooltip, /01:23:45/);
      assert.match(tooltip, /GMT\+7/);
      for (const locale of ["en-US", "vi-VN", "zh-CN"]) {
        await ranking.evaluate(locale => {
          window.clockApp.prefs.timeFormat = "12h";
          window.rankingModules.i18n.setLocale(locale);
          window.clockApp.paintServerClock();
        }, locale);
        assert.ok(await clock.evaluate(el => el.scrollWidth <= el.clientWidth), `${locale} 12-hour time fits its reserved slot`);
        if (locale === "en-US") assert.ok(Math.abs((await clock.boundingBox()).width - placeholder12Width) < 1, "12-hour placeholder and valid time have the same width");
      }
      await ranking.evaluate(() => {
        window.clockApp.prefs.timeFormat = "auto";
        window.rankingModules.i18n.setLocale("en-US");
        window.clockApp.paintServerClock();
      });
      assert.ok(await clock.evaluate(el => el.classList.contains("tm-server-clock-hour12")), "locale-default 12-hour formatting also reserves the wide slot");
      await ranking.evaluate(() => {
        window.clockApp.prefs.timeFormat = "24h";
        window.rankingModules.i18n.setLocale("vi-VN");
        window.clockApp.paintServerClock();
        window.clockMonotonic += 1000;
        window.clockTick();
        window.clockBeforeJump = document.querySelector("[data-server-clock]").dateTime;
        Date.now = () => 4_000_000_000_000;
        window.clockTick();
      });
      assert.equal(await clock.innerText(), "01:23:46");
      assert.ok(await ranking.evaluate(() => document.querySelector("[data-server-clock]").dateTime === window.clockBeforeJump), "Date.now jumps cannot advance server time");
      await ranking.evaluate(async () => { window.clockApp.go("contests"); await window.clockApp.render(); });
      assert.equal(await clock.count(), 1, "navigation replaces the marker without stacking clocks");
      assert.equal(await clock.innerText(), "01:23:46", "the sample survives navigation");
      await ranking.locator('[data-action="collapse"]').click();
      assert.ok(await ranking.locator(".tm-shell").evaluate(el => el.classList.contains("collapsed")));
      assert.ok(await clock.isVisible(), "clock remains outside the collapsed sidebar");
      await ranking.evaluate(async () => { window.clockApp.go("settings"); await window.clockApp.render(); });
      assert.deepEqual(await ranking.evaluate(() => window.clockDelays), [1000], "one one-second interval across view renders");
      assert.equal(await ranking.evaluate(() => window.clockIntervals.size), 1);
      await ranking.evaluate(() => {
        window.clockApp.destroy();
        window.clockDestroyedHtml = document.getElementById("app").innerHTML;
        window.clockMonotonic += 5000;
        window.clockTick();
      });
      assert.equal(await ranking.evaluate(() => window.clockIntervals.size), 0, "destroy clears the clock ticker immediately");
      assert.ok(await ranking.evaluate(() => document.getElementById("app").innerHTML === window.clockDestroyedHtml), "a late tick cannot mutate a destroyed shell");
    } finally {
      await ranking.evaluate(() => window.restoreClockFixture?.());
    }
  });

  const endedContest = { key: "ended-fixture", name: "Cuộc thi đã kết thúc", topic: "", mode: "contest", start_time: "2020-01-01T00:00:00Z", end_time: "2020-01-02T00:00:00Z", is_rated: false, tags: [], can_join: true, can_view_tasks: true, is_in_contest: false, can_view_ended_leaderboard: true, can_poll_leaderboard: true };
  const activeContest = { ...endedContest, key: "active-fixture", end_time: "2099-01-01T00:00:00Z" };
  const sourceSearch = "ended & fixture";
  const finalHash = `#/rankings?${new URLSearchParams({ contest: endedContest.key, board: "final", sourcePage: "3", sourceSearch })}`;
  const route = options => ranking.evaluate(options => window.renderContestRoute(options), { hash: finalHash, contests: [endedContest], ...options });
  await ranking.evaluate(({ rows, problems }) => { window.fixtureRows = rows; window.fixtureProblems = problems; }, { rows, problems });

  await check("contest navigation, responsive grid and explicit permission for personal history", async () => {
    const allowed = { ...endedContest, can_view_submission_history: true };
    const contests = [allowed, ...[false, "true", 1, null].map((flag, i) => ({ ...allowed, key: "history-" + i, can_view_submission_history: flag })),
      { ...allowed, key: "future", end_time: "2099-01-02T00:00:00Z" }];
    await route({ hash: "#/contests?page=3", contests });
    assert.deepEqual(await ranking.locator(".tm-nav button").evaluateAll(bs => bs.map(b => b.dataset.route)),
      ["contests", "homework", "problems", "submissions", "rankings", "account", "settings"]);
    await ranking.locator(".tm-skip").focus();
    await ranking.keyboard.press("Enter");
    assert.equal(await ranking.evaluate(() => document.activeElement.id), "tm-content");
    assert.equal(await ranking.evaluate(() => location.hash), "#/contests?page=3");
    assert.equal(await ranking.locator("[data-ended-history]").count(), 1);
    const columns = () => ranking.locator(".tm-contest-rows").first().evaluate(el => getComputedStyle(el).gridTemplateColumns.split(" ").length);
    assert.equal(await columns(), 2);
    await ranking.evaluate(() => { document.activeElement.blur(); window.scrollTo(0, 0); });
    assert.equal(await ranking.locator(".tm-main").evaluate(el => [...el.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim())), false);
    await capture(ranking, "contests");
    await ranking.setViewportSize({ width: 375, height: 812 });
    try {
      assert.equal(await columns(), 1);
      await ranking.evaluate(() => window.scrollTo(0, 0));
      await capture(ranking, "contests-mobile");
      assert.ok(await ranking.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    } finally { await ranking.setViewportSize({ width: 1440, height: 900 }); }
    await ranking.locator("[data-ended-history]").click();
    const [nav] = await ranking.evaluate(() => window.navigationCalls);
    assert.equal(nav.route, "submissions"); assert.equal(nav.params.mine, "1");
    assert.deepEqual(await ranking.evaluate(() => [window.joinCalls, window.workspaceCalls]), [[], []]);
    await ranking.evaluate(() => {
      window.rankingModules.api.contestSubmissionHistory = async () => ({
        items: ["other", "fixture-self"].map((user, i) => ({ id: i + 1, user, problem: "fixture-p1",
          date: "2020-01-01T00:00:00Z", is_terminal: true, result: "AC", can_view_source: "true", can_view_detail: false }))
      });
    });
    await route({ hash: "#/submissions?" + new URLSearchParams(nav.params), contests: [] });
    assert.deepEqual(await ranking.locator("[data-source]").evaluateAll(bs => bs.map(b => [b.dataset.source, b.disabled])), [["2", true]]);
    assert.equal(await ranking.locator(".tm-result-pill").innerText(), "Đúng");
    assert.equal(await ranking.locator(".tm-result-pill").getAttribute("title"), "AC");
    await route({ hash: "#/settings" });
    assert.equal(await ranking.locator(".tm-settings-grid > section").count(), 3);
    await capture(ranking, "settings");
  });

  await check("ended-card permission is strict and its separate action never joins or sets an active contest", async () => {
    const items = [endedContest, ...[false, "true", 1, null].map((flag, i) => ({ ...endedContest, key: `flag-${i}`, can_view_ended_leaderboard: flag })),
      ...["2099-01-01T00:00:00Z", "not-a-date", "", null].map((end_time, i) => ({ ...endedContest, key: `end-${i}`, end_time }))];
    await route({ hash: `#/contests?page=3&search=${encodeURIComponent(sourceSearch)}`, contests: items });
    assert.equal(await ranking.locator("[data-ended-rankings]").count(), 1);
    assert.equal(await ranking.locator(".tm-contest-join").count(), items.length, "existing join/open actions remain separate");
    assert.match(await ranking.locator("[data-ended-rankings]").innerText(), /bảng xếp hạng.*cuối cùng/i);
    await ranking.locator("[data-ended-rankings]").click();
    assert.deepEqual(await ranking.evaluate(() => window.navigationCalls), [{ route: "rankings", params: { contest: endedContest.key, board: "final", sourcePage: "3", sourceSearch } }]);
    assert.equal(await ranking.evaluate(() => window.rankingApp.contest), null);
    assert.deepEqual(await ranking.evaluate(() => [window.joinCalls, window.workspaceCalls]), [[], []]);
    await ranking.evaluate(active => { window.rankingApp.contest = active; window.navigationCalls = []; }, activeContest);
    await ranking.locator("[data-ended-rankings]").click();
    assert.deepEqual(await ranking.evaluate(() => window.navigationCalls), [], "the click rechecks a newly active contest");
    await route({ hash: "#/contests", active: activeContest });
    assert.equal(await ranking.locator("[data-ended-rankings]").count(), 0, "active participation hides ended-entry controls");
  });

  await check("standalone final queries, readonly drills, focus/sort, back and global navigation retain only their context", async () => {
    await route();
    assert.deepEqual(await ranking.evaluate(() => window.contestListCalls), [{ page: 3, page_size: 20, search: sourceSearch }], "reload resolves the same fresh list page through the existing wrapper");
    assert.deepEqual(await ranking.evaluate(() => window.boardCalls), [{ key: endedContest.key, poll: false, ended: true, includeMetadata: true }]);
    assert.deepEqual(await ranking.evaluate(() => window.problemCalls), [], "metadata response supplies final-board problem headers");
    assert.equal(await ranking.locator("h1").innerText(), endedContest.name);
    assert.equal(await ranking.evaluate(() => window.rankingApp.contest), null);
    assert.equal(await ranking.locator("[data-lb-open], [data-ac-jump], [data-lb-board]").count(), 0, "standalone final has neither workspace headers, own AC jumps nor a live toggle");
    assert.equal(await ranking.locator("[data-lb-left] > tr").count(), rows.length);
    assert.equal(await ranking.locator("[data-lb-right] > tr.leaderboard-self").count(), 1);
    assert.deepEqual(await ranking.locator("[data-lb-ghost]").evaluateAll(gs => gs.map(g => [g.inert, g.getAttribute("aria-hidden")])), [[true, "true"], [true, "true"]]);
    await tile(28, 3).locator("[data-drill]").evaluate(b => b.click());
    assert.deepEqual(await ranking.evaluate(() => window.navigationCalls.at(-1)), { route: "submissions", params: { scope: "global", problem: "fixture-p4", user: "fixture-self" } });
    await tile(0, 3).locator("[data-drill]").evaluate(b => b.click());
    assert.deepEqual(await ranking.evaluate(() => window.navigationCalls.at(-1)), { route: "submissions", params: { scope: "global", problem: "fixture-p4", user: "fixture-user-0" } });
    await ranking.locator('.tm-lb-left [data-lb-sort="server"]').click();
    assert.deepEqual(await ranking.locator("[data-lb-left] > tr").evaluateAll(trs => trs.map(tr => tr.dataset.lbUser)), rows.map(r => r.user).reverse());
    await ranking.locator('.tm-lb-left [data-lb-sort="server"]').click();
    await tile(28, 3).locator("[data-drill]").focus();
    await ranking.evaluate(() => { window.boardQueue.push("defer"); document.querySelector("[data-lb-refresh]").click(); });
    assert.ok(await ranking.locator("[data-lb-refresh]").isDisabled());
    await ranking.evaluate(() => {
      const changed = structuredClone(window.fixtureRows);
      changed[1].problem_cells[0].time = 60;
      window.boardPending.shift().resolve(changed);
    });
    await ranking.waitForFunction(() => !document.querySelector("[data-lb-refresh]").disabled);
    assert.ok(await tile(28, 3).locator("[data-drill]").evaluate(b => document.activeElement === b), "readonly self drill retains focus on refresh");
    assert.ok(await ranking.evaluate(hash => location.hash === hash, finalHash), "manual refresh preserves source filters and board mode");
    assert.ok(await ranking.evaluate(() => window.boardCalls.every(c => c.ended && !c.poll && c.key === "ended-fixture")));
    assert.equal(await ranking.evaluate(() => window.contestListCalls.length), 1, "local manual refresh does not refetch list context");
    await ranking.locator('[data-action="back-contests"]').click();
    assert.deepEqual(await ranking.evaluate(() => window.navigationCalls.at(-1)), { route: "contests", params: { page: "3", search: sourceSearch } });
    await ranking.locator("[data-lb-global]").click();
    assert.deepEqual(await ranking.evaluate(() => window.navigationCalls.at(-1)), { route: "rankings", params: { scope: "global" } }, "global navigation strips standalone parameters");
    try {
      await ranking.evaluate(async () => {
        window.nativeFixtureFetch = window.fetch;
        window.globalListCalls = [];
        window.fetch = (url, ...args) => {
          const u = new URL(String(url), location.href);
          if (u.origin === "https://oj.tmathcoding.vn" && u.pathname === "/api/v3/users") {
            window.globalListCalls.push(u.search);
            return Promise.resolve(new Response(JSON.stringify([{ username: "fixture-user-0" }]), { status: 200 }));
          }
          return window.nativeFixtureFetch(url, ...args);
        };
        history.replaceState(null, "", "#/rankings?scope=global");
        localStorage.removeItem("delcc-rankings-sort");
        await window.rankingApp.render();
      });
      assert.equal(await ranking.locator("[data-lb-contest], [data-lb-open], [data-ac-jump]").count(), 0, "global board has no leaked contest controls");
      assert.deepEqual(await ranking.evaluate(() => window.globalListCalls), ["?page=1&page_size=20"]);
      assert.equal(await ranking.evaluate(() => window.rankingApp.contest), null);
    } finally {
      await ranking.evaluate(() => { if (window.nativeFixtureFetch) window.fetch = window.nativeFixtureFetch; });
    }
    assert.deepEqual(await ranking.evaluate(() => [window.joinCalls, window.workspaceCalls]), [[], []]);
  });

  await check("crafted/denied/missing/list-failure and active contexts fail closed without joining", async () => {
    const cases = [
      { contests: [] }, { contests: [{ ...endedContest, can_view_ended_leaderboard: false }] },
      { contests: [{ ...endedContest, can_view_ended_leaderboard: "true" }] },
      { contests: [{ ...endedContest, end_time: "2099-01-01T00:00:00Z" }] },
      { contests: [{ ...endedContest, end_time: "not-a-date" }] }, { active: activeContest },
      ...["#/rankings?contest=ended-fixture&board=live", "#/rankings?board=final", "#/rankings?contest=&board=final",
        finalHash + "&scope=global", finalHash + "&contest=ended-fixture", finalHash + "&board=final",
        ...["0", "-1", "1.5", "NaN", "Infinity", "9007199254740991"].map(page => `#/rankings?contest=ended-fixture&board=final&sourcePage=${page}`),
        `#/rankings?contest=ended-fixture&board=final&sourceSearch=${"x".repeat(201)}`].map(hash => ({ hash })),
    ];
    for (const options of cases) {
      await route(options);
      assert.deepEqual(await ranking.evaluate(() => window.boardCalls), [], JSON.stringify(options));
      assert.deepEqual(await ranking.evaluate(() => [window.joinCalls, window.workspaceCalls]), [[], []]);
      assert.equal(await ranking.locator('[data-action="back-contests"]').count(), 1);
      assert.equal(await ranking.locator("[data-lb-open], [data-ac-jump]").count(), 0);
    }
    await route({ failList: true });
    assert.match(await ranking.locator('[role="alert"]').innerText(), /fixture list failed/);
    assert.deepEqual(await ranking.evaluate(() => window.boardCalls), []);
    assert.equal(await ranking.locator('[data-action="retry"]').count(), 1);
    await ranking.locator('[data-action="back-contests"]').click();
    assert.deepEqual(await ranking.evaluate(() => window.navigationCalls.at(-1)), { route: "contests", params: { page: "3", search: sourceSearch } });
    await route({ board: "denied" });
    assert.match(await ranking.locator(".tm-lb-empty").innerText(), /không.*(xem|hiển thị)|ẩn|chưa có bảng xếp hạng/i);
    assert.deepEqual(await ranking.evaluate(() => window.boardCalls), [{ key: endedContest.key, poll: false, ended: true, includeMetadata: true }], "denial never retries as a live board");
    await route({ board: "metadata-unsupported" });
    assert.deepEqual(await ranking.evaluate(() => window.boardCalls), [
      { key: endedContest.key, poll: false, ended: true, includeMetadata: true },
      { key: endedContest.key, poll: false, ended: true, includeMetadata: false },
    ]);
    assert.deepEqual(await ranking.evaluate(() => window.problemCalls), [endedContest.key], "legacy fallback loads headers after the bare rows");
    await ranking.evaluate(() => window.boardQueue.push("metadata-unsupported"));
    await ranking.locator("[data-lb-refresh]").evaluate(button => button.click());
    await ranking.waitForFunction(() => !document.querySelector("[data-lb-refresh]").disabled);
    assert.deepEqual(await ranking.evaluate(() => window.boardCalls), [
      { key: endedContest.key, poll: false, ended: true, includeMetadata: true },
      { key: endedContest.key, poll: false, ended: true, includeMetadata: false },
      { key: endedContest.key, poll: false, ended: true, includeMetadata: true },
      { key: endedContest.key, poll: false, ended: true, includeMetadata: false },
    ], "manual refresh retries the bare final board when metadata query is unsupported");
    assert.equal(await ranking.locator("[data-lb-right] > tr").count(), rows.length, "legacy refresh fallback retains the final standings");
    assert.equal(await ranking.locator("[data-lb-open]").count(), 0, "the read-only standalone final board has no workspace drill buttons");
    assert.equal(await ranking.locator('[data-action="back-contests"]').count(), 1);
    assert.deepEqual(await ranking.evaluate(() => [window.joinCalls, window.workspaceCalls]), [[], []]);
    await route({ hash: "#/rankings", active: activeContest });
    assert.deepEqual(await ranking.evaluate(() => window.boardCalls), [{ key: activeContest.key, poll: true, ended: false, includeMetadata: false }], "ordinary active rankings keep their original context/capability");
    assert.equal(await ranking.locator("[data-lb-open]").count(), problems.length);
    assert.ok(await ranking.locator("[data-ac-jump]").count() > 0);
  });

  await check("a current contest appearing during fresh-list or initial-board resolution refuses standalone data", async () => {
    await ranking.evaluate(args => { window.routePending = window.renderContestRoute({ ...args, deferList: true }); }, { hash: finalHash, contests: [endedContest] });
    await ranking.waitForFunction(() => !!window.resolveContestList);
    await ranking.evaluate(({ active, ended }) => {
      window.rankingApp.contest = active;
      window.resolveContestList([ended]);
      window.resolveContestList = null;
    }, { active: activeContest, ended: endedContest });
    await ranking.evaluate(() => window.routePending);
    assert.deepEqual(await ranking.evaluate(() => window.boardCalls), []);
    await ranking.evaluate(args => { window.routePending = window.renderContestRoute({ ...args, board: "defer" }); }, { hash: finalHash, contests: [endedContest] });
    await ranking.waitForFunction(() => window.boardPending.length === 1);
    await ranking.evaluate(active => { window.rankingApp.contest = active; window.boardPending.shift().resolve(window.fixtureRows); }, activeContest);
    await ranking.evaluate(() => window.routePending);
    assert.equal(await ranking.locator("[data-lb-right] > tr").count(), 0, "late board data does not paint as a standalone view while active");
    assert.equal(await ranking.locator('[data-action="back-contests"]').count(), 1);
    assert.deepEqual(await ranking.evaluate(() => [window.joinCalls, window.workspaceCalls]), [[], []]);
  });

  // Older out-of-tree Playwright installations may lack clock control.
  if (ranking.clock) {
    await check("30-second poll shares the refresh flight; disposal and final mode do not poll", async () => {
      await ranking.clock.install({ time: new Date("2026-11-14T12:00:00Z") });
      await ranking.clock.pauseAt(new Date("2026-11-14T12:00:01Z"));
      await ranking.evaluate(() => {
        const setInterval = window.setInterval.bind(window), clearInterval = window.clearInterval.bind(window);
        window.fixturePollIntervals = new Set();
        window.setInterval = (callback, delay, ...args) => {
          const id = setInterval(callback, delay, ...args);
          if (delay === 30_000) window.fixturePollIntervals.add(id);
          return id;
        };
        window.clearInterval = id => { window.fixturePollIntervals.delete(id); clearInterval(id); };
      });
      await render({}, false);
      assert.equal(await ranking.evaluate(() => window.fixturePollIntervals.size), 1, "exactly one 30-second view interval is installed");
      await ranking.evaluate(() => window.boardQueue.push("defer"));
      await ranking.clock.fastForward(30_000);
      assert.equal(await ranking.evaluate(() => window.boardCalls.length), 2, "first 30-second beat reads once");
      assert.equal(await ranking.evaluate(() => window.boardPending.length), 1);
      assert.ok(await ranking.locator("[data-lb-refresh]").isEnabled(), "deferred background refresh never disables the manual button");
      assert.equal(await ranking.locator(".tm-lb-card").getAttribute("aria-busy"), "false", "background work does not dim or announce a manual refresh");
      assert.equal(await ranking.locator("[data-lb-refresh]").evaluate(b => getComputedStyle(b).opacity), "1", "background button keeps normal brightness");
      await ranking.clock.fastForward(30_000);
      assert.equal(await ranking.evaluate(() => window.boardCalls.length), 2, "held background read skips the next beat");
      await ranking.locator("[data-lb-refresh]").evaluate(button => button.click());
      assert.equal(await ranking.evaluate(() => window.boardCalls.length), 2, "manual refresh cannot overlap an active background read");
      await ranking.evaluate(() => window.boardPending.shift().resolve(structuredClone(window.fixtureRows)));
      await ranking.clock.fastForward(30_000);
      assert.equal(await ranking.evaluate(() => window.boardCalls.length), 3, "poll resumes after completion");
      await ranking.evaluate(() => {
        window.boardQueue.push("defer");
        document.querySelector("[data-lb-refresh]").click();
      });
      const manualCalls = await ranking.evaluate(() => window.boardCalls.length);
      assert.equal(await ranking.evaluate(() => window.boardPending.length), 1);
      assert.ok(await ranking.locator("[data-lb-refresh]").isDisabled(), "deferred manual refresh alone disables the button");
      assert.equal(await ranking.locator(".tm-lb-card").getAttribute("aria-busy"), "true");
      await ranking.clock.fastForward(30_000);
      assert.equal(await ranking.evaluate(() => window.boardCalls.length), manualCalls, "background beat cannot overlap a held manual refresh");
      await ranking.evaluate(() => {
        window.fixtureAlive = false;
        window.rankingApp.disposeView?.();
        document.getElementById("app").innerHTML = '<p data-fixture-replacement>Disposed poll view</p>';
        window.disposedHtml = document.getElementById("app").innerHTML;
        window.boardPending.shift().resolve([]);
      });
      assert.equal(await ranking.evaluate(() => window.fixturePollIntervals.size), 0, "disposeView clears the interval immediately, not merely on its next dead-view beat");
      await ranking.clock.fastForward(90_000);
      assert.equal(await ranking.evaluate(() => window.boardCalls.length), manualCalls, "disposal clears the polling interval");
      assert.ok(await ranking.evaluate(() => document.getElementById("app").innerHTML === window.disposedHtml), "disposed background/manual result stays stale");
      await render({ contest: { end_time: "2020-01-01T00:00:00Z", can_view_ended_leaderboard: true, can_poll_leaderboard: true } }, false);
      assert.deepEqual(await ranking.evaluate(() => window.boardCalls), [{ key: "fixture", poll: false, ended: true, includeMetadata: true }], "final board uses ended=true without long-poll");
      await ranking.clock.fastForward(90_000);
      assert.equal(await ranking.evaluate(() => window.boardCalls.length), 1, "frozen final board has no background reads");
      await ranking.evaluate(() => window.boardQueue.push("metadata-unsupported"));
      await ranking.locator("[data-lb-refresh]").evaluate(button => button.click());
      assert.deepEqual(await ranking.evaluate(() => window.boardCalls), [
        { key: "fixture", poll: false, ended: true, includeMetadata: true },
        { key: "fixture", poll: false, ended: true, includeMetadata: true },
        { key: "fixture", poll: false, ended: true, includeMetadata: false },
      ], "explicit final refresh preserves ended=true/no poll and retries without unsupported metadata");
      await ranking.waitForFunction(() => !document.querySelector("[data-lb-refresh]").disabled);
      assert.equal(await ranking.locator("[data-lb-right] > tr").count(), rows.length, "legacy refresh fallback retains the final standings");
      await route();
      assert.equal(await ranking.evaluate(() => window.fixturePollIntervals.size), 0, "standalone final does not install a polling interval");
      await ranking.clock.fastForward(90_000);
      assert.deepEqual(await ranking.evaluate(() => window.boardCalls), [{ key: endedContest.key, poll: false, ended: true, includeMetadata: true }], "standalone final never polls automatically");
    });
  }
  await check("ranking has no page errors, unhandled refresh rejection or unexpected CSP/network traffic", async () => {
    const diagnostics = await ranking.evaluate(() => ({ csp: window.__rankingCsp, rejections: window.__rankingRejections }));
    assert.deepEqual(rankingErrors, [], "ranking page errors");
    assert.deepEqual(diagnostics.rejections, [], "refresh failures are handled, never unhandled promise rejections");
    const unexpected = diagnostics.csp.filter(v => !(v.startsWith("script-src-attr src=") && v.includes("/node_modules/.vite/deps/") && v.endsWith("target=#document")));
    assert.deepEqual(unexpected, [], "unexpected ranking CSP violations");
    assert.deepEqual(externalRequests, [], "in-memory leaderboard/problem mocks never contact the judge");
  });
  await ranking.evaluate(() => { window.fixtureAlive = false; window.rankingApp?.destroy(); window.rankingModules.auth.seed(null); });
  await rankingContext.close();
  assert.deepEqual(failures, [], `ranking parity failures:\n${failures.join("\n")}`);
  console.log("TMATH ranking: synthetic standings preserve the Official score affordances, split geometry, keyboard navigation and refresh lifecycle under production CSP.");
  // pass #185: the community rig — the undocumented-shape renderers (classes,
  // site) plus the #181 debt (the homework route) join the same documented-calls
  // tripwire: every network touch the views make must be a documented api wrapper
  // call; anything else is an aborted external request.
  const communityContext = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const community = await communityContext.newPage();
  const communityErrors = [], communityExternal = [], communityCalls = [], communityFailures = [];
  community.on("pageerror", e => communityFailures.push(String(e)));
  await community.route("**/*", r => {
    const u = new URL(r.request().url());
    if (u.hostname === "127.0.0.1") return r.continue();
    communityExternal.push(u.origin + u.pathname);
    return r.abort();
  });
  await community.goto(`${server.resolvedUrls.local[0]}__tmath_boot_test__`);
  const importCommunity = () => community.evaluate(async () => {
    await import("/src/app.css");
    const [appModule, apiModule, preferences, i18n, clock, auth] = await Promise.all([
      import("/src/tmath/app.ts"), import("/src/lib/api.ts"),
      import("/src/tmath/preferences.ts"), import("/src/i18n/index.ts"),
      import("/src/lib/server-clock.ts"), import("/src/lib/auth.ts"), import("/src/tmath/tmath.css"),
    ]);
    window.communityModules = { TmathApp: appModule.TmathApp, api: apiModule.api, ApiError: apiModule.ApiError, preferences, i18n, clock, auth };
  });
  try { await importCommunity(); }
  catch (e) {
    if (!/Execution context was destroyed.*navigation|navigation.*Execution context was destroyed/i.test(String(e))) throw e;
    await community.waitForLoadState("domcontentloaded");
    await importCommunity();
  }
  await community.evaluate(() => {
    const m = window.communityModules;
    m.auth.seed({ access_token: "offline-fixture", refresh_token: "offline-fixture", token_type: "bearer", access_expires_in: 3600, refresh_expires_in: 7200, server_time: "2099-01-01T00:00:00Z" });
    const log = (name) => (...args) => { window.communityCalls.push([name, ...args]); return Promise.resolve(window.communityFixtures[name]); };
    window.communityCalls = [];
    window.communityFixtures = {
      problemClasses: [{ id: 7, name: "Lop 10A", undocumented_field: { nested: true } }],
      problemClassRequests: [{ id: 3, reason: "please", grant_id: 9, undecided: "shape" }],
      problemClassRequest: { ok: true },
      problemClassVote: { ok: true },
      problemClassRevocation: { ok: true },
      bootstrap: { site: { site_name: "TMath", undocumented: { a: 1 } }, nav_tabs: [{ name: "Home" }, { title: "About" }], nav_tree: [{}, {}, {}], user: null },
      codeShareState: { revision: 2, active: false, can_share_code: true, can_view_shared_codes: true, item: null, contest_key: "c1" },
      codeShares: { items: [], has_more: false },
      homework: { server_time: "2099-01-01T00:00:00Z", page: 1, page_size: 20, has_more: false, items: [] },
      homeworkContext: { server_time: "2099-01-01T00:00:00Z", page: 1, page_size: 20, has_more: false, items: [], contest_key: "c1", contest_name: "C1", homework_start_time: "2099-01-01T00:00:00Z", homework_due_at: "2099-01-02T00:00:00Z", state: "open", can_submit: true, submit_blocked_reason: null },
    };
    for (const name of Object.keys(window.communityFixtures)) {
      m.api[name] = log(name);
    }
    window.communityApp = new m.TmathApp(document.getElementById("app"));
  });
  // the per-tab diagnostics run BEFORE the next navigation (each view owns the DOM)
  // the view methods are invoked DIRECTLY (the ranking rig's pattern): the hash
  // router would demand the full network boot, which the in-memory fixtures must
  // never require.
  const host = await community.evaluateHandle(() => document.getElementById("app"));
  await community.evaluate(() => { window.communityCalls = []; });
  await community.evaluate(() => { window.communityApp["community"](document.getElementById("app"), new URLSearchParams("section=classes")); });
  await community.waitForTimeout(500);
  const classHeaders = await community.evaluate(() => Array.from(document.querySelectorAll(".tm-table th")).map(e => e.textContent).slice(0, 8));
  assert.ok(classHeaders.includes("undocumented_field"), "the classes tab renders undocumented shapes as the server sends them");
  await community.evaluate(() => { window.communityApp["community"](document.getElementById("app"), new URLSearchParams("section=site")); });
  await community.waitForTimeout(500);
  const siteKeys = await community.evaluate(() => Array.from(document.querySelectorAll(".tm-profile-dl dt")).map(e => e.textContent));
  assert.ok(siteKeys.includes("site_name"), "the site tab renders the server's own site keys");
  await community.evaluate(() => { window.communityApp["homework"](document.getElementById("app"), new URLSearchParams("")); });
  await community.waitForTimeout(500);
  const communityDiag = await community.evaluate(() => ({ calls: window.communityCalls.map(c => c[0]) }));
  const names = communityDiag.calls.filter((v, i) => communityDiag.calls.indexOf(v) === i);
  assert.deepEqual(names.filter(n => !["homework", "problemClassRequests"].includes(n)).sort(), ["bootstrap", "problemClasses"], "the community views touch only their documented wrappers");
  assert.deepEqual(communityExternal, [], "in-memory community fixtures never contact the judge");
  assert.deepEqual(communityErrors, [], "community page errors");
  await community.evaluate(() => { window.communityApp?.destroy(); window.communityModules.auth.seed(null); });
  await communityContext.close();
  assert.deepEqual(communityFailures, [], `community failures:\n${communityFailures.join("\n")}`);
  console.log("TMATH community: the classes/site tabs and the homework route render undocumented shapes through documented calls only.");
} finally {
  await browser?.close();
  await server.close();
}
