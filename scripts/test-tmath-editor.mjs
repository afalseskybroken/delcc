// Real Monaco typing geometry across initial and later webfont loads. All traffic
// stays in an offline Vite fixture; the font bytes are already shipped by delcc.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { launchTestBrowser } from "./test-process.mjs";
import { createServer } from "vite";

const font = readFileSync(new URL("../public/age/JetBrainsMono-Regular.ttf", import.meta.url));
const oldEditor = process.env.DELCC_EDITOR_NEGATIVE_CONTROL
  ? readFileSync(process.env.DELCC_EDITOR_NEGATIVE_CONTROL, "utf8") : null;
const server = await createServer({
  configFile: false,
  server: { host: "127.0.0.1", port: 0 }, logLevel: "error",
  plugins: [{
    name: "editor-font-fixture",
    enforce: "pre",
    transform(code, id) {
      // Private regression control can substitute the original wrapper without
      // modifying production files or the normal CI test's import path.
      if (oldEditor && id.endsWith("/src/tmath/editor.ts")) return oldEditor;
      if (id.endsWith("/src/tmath/editor.ts")) return code + "\nwindow.fixtureMonaco = monaco.editor;";
    },
    configureServer(s) {
      s.middlewares.use("/__editor_font__", (_rq, rs) => {
        rs.setHeader("Content-Type", "font/ttf");
        rs.setHeader("Cache-Control", "no-store");
        rs.end(font);
      });
      s.middlewares.use("/__editor_test__", (_rq, rs) => {
        rs.setHeader("Content-Type", "text/html");
        rs.end('<!doctype html><html><head><meta charset="utf-8"></head><body><div id="app"><div class="tm-shell"><section class="tm-solve-view"><div class="tm-solve"><section class="tm-pane"></section><div class="tm-splitter"></div><section class="tm-pane"><header class="tm-pane-header">main.py</header><div class="tm-editor-container"><div id="editor" class="tm-editor" aria-label="Source"></div></div></section></div></section></div></div></body></html>');
      });
    },
  }],
});
await server.listen();
let browser;
try {
  browser = await launchTestBrowser();
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  await page.route("**/*", r => new URL(r.request().url()).hostname === "127.0.0.1" ? r.continue() : r.abort());
  await page.goto(`${server.resolvedUrls.local[0]}__editor_test__`);
  if (!process.env.DELCC_UNCERTAINTY_ONLY) {
  const boot = () => page.evaluate(async () => {
    await import("/src/app.css");
    await import("/src/tmath/tmath.css");
    await import("/src/tmath/solve.css");
    await import("/src/tmath/solve.ts");
    const [{ createEditor }, prefs] = await Promise.all([
      import("/src/tmath/editor.ts"), import("/src/tmath/preferences.ts"),
    ]);
    document.body.dataset.persona = "tmath";
    document.documentElement.classList.add("dark");
    const fonts = document.fonts;
    const add = fonts.addEventListener.bind(fonts), remove = fonts.removeEventListener.bind(fonts);
    window.fontListeners = new Set();
    fonts.addEventListener = (kind, listener, ...rest) => {
      if (kind === "loadingdone") window.fontListeners.add(listener);
      return add(kind, listener, ...rest);
    };
    fonts.removeEventListener = (kind, listener, ...rest) => {
      if (kind === "loadingdone") window.fontListeners.delete(listener);
      return remove(kind, listener, ...rest);
    };
    window.mountEditorFixture = family => {
      window.editorFixture?.dispose();
      document.getElementById("editor").replaceChildren();
      window.editorFixture = createEditor(document.getElementById("editor"), "", "PY3", {
        ...prefs.loadPreferences(), editorFont: `${family}, monospace`, editorSize: 14,
        minimap: false, wordWrap: false,
      }, () => {});
    };
    window.editorBoundary = column => {
      const line = document.querySelector("#editor .view-line");
      const cursor = document.querySelector("#editor .cursor").getBoundingClientRect();
      const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
      let remaining = column - 1, node;
      while ((node = walker.nextNode())) {
        if (remaining <= node.length) {
          const range = document.createRange();
          range.setStart(node, remaining); range.collapse(true);
          const rendered = range.getBoundingClientRect();
          return { column, cursorX: cursor.x, renderedX: rendered.x,
            delta: cursor.x - rendered.x, advance: rendered.x - line.getBoundingClientRect().x, value: window.editorFixture.getValue() };
        }
        remaining -= node.length;
      }
      throw new Error(`column ${column} missing from rendered editor`);
    };
  });
  try { await boot(); }
  catch (e) {
    if (!/Execution context was destroyed.*navigation|navigation.*Execution context was destroyed/i.test(String(e))) throw e;
    await page.waitForLoadState("domcontentloaded"); await boot();
  }
  const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const geometry = async column => { await settle(); return page.evaluate(c => window.editorBoundary(c), column); };
  const aligned = async (column, label) => {
    const measured = await geometry(column);
    assert.ok(Math.abs(measured.delta) <= 2, `${label}: caret differs from rendered text: ${JSON.stringify(measured)}`);
    console.log(label, JSON.stringify(measured));
    return measured;
  };
  const fontGate = async name => {
    let release, requested;
    let requestTimeout;
    const ready = new Promise((resolve, reject) => {
      requestTimeout = setTimeout(() => reject(new Error(`font request ${name} did not start`)), 15000);
      requested = () => { clearTimeout(requestTimeout); resolve(); };
    });
    const held = new Promise(resolve => { release = resolve; });
    await page.route(`**/__editor_font__?${name}`, async route => { requested(); await held; await route.continue(); });
    return { ready, release };
  };
  const declareFont = name => page.evaluate(n => {
    const style = document.createElement("style");
    // A larger advance guarantees a fallback/real-font difference on Windows
    // and Linux, regardless of the machine's installed default monospace face.
    style.textContent = `@font-face { font-family: "${n}"; src: url("/__editor_font__?${n}") format("truetype"); size-adjust: 160%; font-display: swap; }`;
    document.head.append(style);
  }, name);
  const loaded = async name => {
    const status = await page.evaluate(n => {
      const face = [...document.fonts].find(f => f.family.replaceAll('"', "") === n);
      return face?.status ?? "missing";
    }, name);
    assert.equal(status, "loaded", `${name} must load the actual bundled font, not silently retain fallback`);
  };
  const type = async text => {
    await page.locator("#editor textarea.inputarea").focus();
    await page.keyboard.type(text, { delay: 15 });
    await page.keyboard.press("Escape"); await page.keyboard.press("End");
  };

  const initial = await fontGate("InitialEditorFont");
  await declareFont("InitialEditorFont");
  await page.evaluate(() => window.mountEditorFixture("InitialEditorFont"));
  await initial.ready;
  await type("n = int(input())");
  const initialFallback = await aligned(17, "initial fallback while font is pending");
  initial.release();
  await page.evaluate(() => document.fonts.ready);
  await loaded("InitialEditorFont");
  const initialLoaded = await aligned(17, "initial font loaded");
  assert.ok(initialLoaded.advance > initialFallback.advance * 1.3, "initial font visibly changes rendered character advances");
  assert.equal(await page.evaluate(() => window.editorFixture.getValue()), "n = int(input())");
  await page.keyboard.press("Home");
  for (let i = 0; i < 8; i++) await page.keyboard.press("ArrowRight");
  await aligned(9, "middle of line after font load");
  await page.keyboard.type("value_");
  assert.equal(await page.evaluate(() => window.editorFixture.getValue()), "n = int(value_input())");
  await page.keyboard.press("Control+z");
  assert.equal(await page.evaluate(() => window.editorFixture.getValue()), "n = int(input())", "font refresh preserves undo history");
  await page.keyboard.type("name_");
  await page.evaluate(() => window.editorFixture.setLanguage("CPP20"));
  assert.equal(await page.evaluate(() => window.editorFixture.getValue()), "n = int(name_input())", "changing syntax keeps the document");
  await page.evaluate(() => window.editorFixture.runAction("undo"));
  assert.equal(await page.evaluate(() => window.editorFixture.getValue()), "n = int(input())", "changing syntax preserves undo");
  await page.evaluate(() => {
    window.editorFixture.setLanguage("PY3", "new draft");
    window.editorFixture.runAction("undo");
  });
  assert.equal(await page.evaluate(() => window.editorFixture.getValue()), "new draft", "undo never crosses draft boundaries");

  const later = await fontGate("LaterEditorFont");
  await page.evaluate(() => window.mountEditorFixture("LaterEditorFont"));
  await page.evaluate(() => document.fonts.ready);
  await type("print(1234567890)");
  const laterFallback = await aligned(18, "later font still absent");
  await declareFont("LaterEditorFont");
  await later.ready;
  later.release();
  await page.evaluate(() => document.fonts.ready);
  await loaded("LaterEditorFont");
  const laterLoaded = await aligned(18, "font declared after editor mounted");
  assert.ok(laterLoaded.advance > laterFallback.advance * 1.3, "late font visibly changes rendered character advances");
  await page.keyboard.type(" # more");
  await page.keyboard.press("Escape"); await page.keyboard.press("End");
  await aligned(25, "continued typing after late font");

  const disposal = await fontGate("DisposedEditorFont");
  await declareFont("DisposedEditorFont");
  await page.evaluate(() => window.mountEditorFixture("DisposedEditorFont"));
  await disposal.ready;
  await page.evaluate(() => { window.editorFixture.dispose(); window.editorFixture.dispose(); });
  assert.equal(await page.evaluate(() => window.fontListeners.size), 0, "dispose removes every font listener");
  disposal.release();
  await page.evaluate(() => document.fonts.ready);
  await loaded("DisposedEditorFont");
  await settle();
  await page.evaluate(() => window.mountEditorFixture("monospace"));
  await type("replacement");
  await aligned(12, "replacement after pending font owner's disposal");
  await page.evaluate(() => window.editorFixture.dispose());
  assert.equal(await page.evaluate(() => window.fontListeners.size), 0);
  assert.deepEqual(errors, [], "font completion after disposal must not access a retired editor");
  console.log("Monaco: initial/late font geometry, continued typing, middle edits, undo and disposed pending-font ownership passed.");
  await page.evaluate(async () => {
    const store = new Map();
    window.runRequests = [];
    window.__TAURI_INTERNALS__ = { invoke: async (cmd, payload) => {
      if (cmd === "secure_get") return store.get(payload.name) ?? null;
      if (cmd === "secure_put") {
        if (payload.name === "submission-intents" && window.rotateOnSave) window.fixturePart++;
        store.set(payload.name, payload.plaintext);
        return;
      }
      if (cmd === "cph_detect") return [{ lang_key: "python", binary: "python", label: "Python", version: "3" }];
      if (cmd !== "cph_run") throw Error(cmd);
      const req = payload.req;
      window.runRequests.push(structuredClone(req));
      if (window.runFailure === "bridge") throw Error("fixture unavailable");
      if (window.runFailure) return { compile_ok: window.runFailure !== "compile", compile_log: "fixture log",
        cancelled: window.runFailure === "cancel", sandboxed: false, results: [] };
      const failed = window.runRequests.length === 2;
      return { compile_ok: true, compile_log: "", sandboxed: true, results: req.cases.map(c => ({
        id: c.id, verdict: failed ? "RE" : c.expected ? "AC" : "RAN", stdout: failed ? "" : "24\n",
        stderr: failed ? "Traceback <tag>\n" + "line\n".repeat(80) : "", time_ms: 5, exit_code: failed ? 1 : 0,
      })) };
    }};
    const { mountSolve } = await import("/src/tmath/solve.ts");
    const { savePendingSubmissionIntent } = await import("/src/lib/submission-intents.ts");
    const { loadPreferences, applyPreferences } = await import("/src/tmath/preferences.ts");
    const { api } = await import("/src/lib/api.ts");
    const auth = await import("/src/lib/auth.ts");
    auth.seed({ access_token: "offline-fixture", refresh_token: "offline-fixture" });
    api.contestSubmissionIntent = () => new Promise(resolve => { window.finishLookup = resolve; });
    api.submitContestRecovering = async () => { window.posted = true; return { submission_id: 19 }; };
    window.fixturePart = 5;
    api.submissions = async () => [];
    applyPreferences({ ...loadPreferences(), theme: "dark", locale: "vi-VN" });
    await savePendingSubmissionIntent({ id: crypto.randomUUID(), owner: "tester", participationId: 5,
      contestKey: "contest", problemCode: "A", languageKey: "PY3", source: "print(1)", createdAt: Date.now() });
    await savePendingSubmissionIntent({ id: crypto.randomUUID(), owner: "tester", participationId: 5,
      contestKey: "contest", problemCode: "A", languageKey: "OLD", source: "print(1)", createdAt: Date.now() });
    document.querySelector("#app").innerHTML = '<div class="tm-shell"><main class="tm-content tm-main"></main></div>';
    window.disposeSolve = mountSolve(document.querySelector("main"), {
      code: "A", username: "tester", contestKey: "contest", get participationId() { return window.fixturePart; }, preferences: loadPreferences(),
      onSubmissions() { window.lateRedirect = true; },
      loadDetail: async () => ({ code: "A", name: "Test", statement: "Calculate the sum.",
        time_limit: 1, memory_limit: 65536, io_method: {method: "standard"},
        allowed_languages: ["PY3", "CPP17"], can_submit: true, forbidden_words: "aa aa [x]" })
    });
  });
  const submit = page.locator("[data-submit]");
  await page.waitForSelector("[data-monaco] .monaco-editor");
  assert.equal(await page.locator(".tm-contest-editor-actions [data-language-menu]").count(), 1);
  assert.equal(await page.locator(".tm-contest-editor-actions [data-submit]").count(), 1);
  assert.equal(await page.locator(".tm-contest-editor-actions").evaluate(el => getComputedStyle(el).position), "sticky");
  assert.equal(await submit.innerText(), "Nộp lần mới");
  const changeSource = code => page.evaluate(async code => {
    const editor = window.fixtureMonaco;
    editor.getModels()[0].setValue(code);
    return editor.getModelMarkers({ owner: "forbidden-words" }).map(m => m.startColumn).sort();
  }, code);
  assert.deepEqual(await changeSource("aaa [x]"), [1, 2, 5]);
  assert.ok(await submit.isDisabled());
  assert.ok(await page.locator("[data-forbidden-error]").isVisible());
  assert.ok(await page.locator("[data-io-tab]").evaluateAll(tabs => tabs.every(el => el.scrollHeight <= el.clientHeight + 1)));
  await page.waitForFunction(() => document.querySelector(".squiggly-error"));
  if (process.env.DELCC_UI_SHOTS) await page.screenshot({path: process.env.DELCC_UI_SHOTS + "/solver.png"});
  assert.deepEqual(await changeSource("AA x"), []);
  assert.ok(await submit.isEnabled());
  await page.locator('[data-run="stdin"]').click({timeout: 5000});
  await page.waitForFunction(() => window.runRequests.length === 1);
  assert.equal(await page.evaluate(() => window.runRequests[0].fileIo), undefined);
  await submit.click();
  assert.match(await page.locator("[data-confirm-submit]").innerText(), /biên nhận/);
  await page.locator('[data-confirm="back"]').click();
  const pending = page.locator(".tm-pending-intent-row");
  assert.ok(await pending.filter({hasText:"OLD"}).locator("button").last().isDisabled());
  await pending.filter({hasText:"PY3"}).locator("button").first().click();
  assert.ok(await submit.isDisabled());
  await page.evaluate(async () => {
    window.disposeSolve();
    window.finishLookup({ submission_id: 17 });
    await new Promise(resolve => setTimeout(resolve, 0));
  });
  assert.equal(await page.evaluate(() => !!window.lateRedirect), false);
  assert.deepEqual(errors, []);
  await page.evaluate(async () => {
    const { mountSolve } = await import("/src/tmath/solve.ts");
    const { loadPreferences } = await import("/src/tmath/preferences.ts");
    window.disposeSolve = mountSolve(document.querySelector("main"), {
      code: "JSON02", username: "tester", contestKey: "contest", get participationId() { return window.fixturePart; },
      preferences: loadPreferences(), onSubmissions() { throw Error("unexpected submission"); },
      loadDetail: async () => ({
        code: "JSON02", name: "JSON", time_limit: 1, memory_limit: 65536, allowed_languages: ["PY3"],
        io_method: { method: "file", input: "JSON02.INP", output: "JSON02.OUT" },
        statement: '<div class="tmath-samples" data-tmath-component="samples" data-tmath-version="1"><div class="tmath-sample" data-sample-index="0"><div class="tmath-sample-input"><pre><code>{"scores":[8,4,9,3]}\n</code></pre></div><div class="tmath-sample-output"><pre><code>24\n</code></pre></div></div></div>'
      })
    });
  });
  await page.waitForSelector("[data-monaco] .monaco-editor");
  await changeSource('print(open("JSON02.INP").read())');
  const sample = page.locator(".tm-sample-run");
  const log = page.locator("[data-manual-stdout]");
  await sample.click();
  await page.waitForSelector("[data-manual-stdout] .tm-result-pill.bad", { timeout: 5000 });
  assert.match(await log.textContent(), /^RE\nstderr:\nTraceback <tag>/);
  assert.equal(await log.locator("pre, tag").count(), 0, "one console, escaped stderr");
  assert.ok(await page.locator('[data-run="stdin"]').isEnabled());
  assert.equal(await page.locator("[data-case-select] option").count(), 0);
  await sample.click();
  await page.waitForSelector("[data-manual-stdout] .tm-result-pill.ok");
  assert.match(await log.textContent(), /^AC\n24/);
  await page.locator('[data-io-tab="input"]').click();
  await page.locator("[data-manual-stdin]").fill("manual");
  await page.locator('[data-run="stdin"]').click();
  await page.locator('[data-action="toggle-cph-options"]').click();
  await page.locator("[data-import-samples]").click();
  await page.locator('[data-run="case"]').click();
  await page.locator('[data-run="all"]').click();
  await page.waitForFunction(() => window.runRequests.length === 6);
  const requests = await page.evaluate(() => window.runRequests.slice(1));
  for (const req of requests) assert.deepEqual(req.fileIo, { input: "JSON02.INP", output: "JSON02.OUT" });
  assert.deepEqual(requests.map(req => req.cases[0].input), [0, 1, 2, 3, 4].map(i => i === 2 ? "manual" : '{"scores":[8,4,9,3]}\n'));
  assert.ok(requests[0].cases[0].expected === "24\n");
  assert.ok(await page.locator("[data-case-count].accepted").count());
  for (const failure of ["bridge", "compile", "cancel", "missing"]) {
    await page.evaluate(f => { window.runFailure = f; }, failure);
    await page.locator('[data-run="case"]').click();
    await page.waitForSelector('[data-run="case"]:enabled');
    assert.equal(await page.locator("[data-case-count].accepted").count(), 0);
    assert.doesNotMatch(await page.locator("[data-case-select]").innerText(), /\bAC\b/);
    assert.ok((await log.innerText()).trim());
    if (failure === "compile") assert.equal(await log.innerText(), "fixture log");
    if (failure === "bridge") assert.match(await log.innerText(), /fixture unavailable/);
    assert.ok(await sample.isEnabled());
  }
  await changeSource('print("JSON02.INP JSON02.OUT")');
  await page.evaluate(() => { window.rotateOnSave = true; });
  await submit.click();
  await page.locator('[data-confirm="yes"]').click();
  await page.waitForFunction(() => window.fixturePart > 5 && !document.querySelector("[data-submit]").disabled);
  assert.equal(await page.evaluate(() => !!window.posted), false);
  assert.equal(await page.locator(".tm-pending-intent-row").count(), 0);
  await page.evaluate(() => window.disposeSolve());
  assert.deepEqual(errors, []);
  }
  await page.evaluate(async () => {
    await import("/src/app.css"); await import("/src/tmath/tmath.css");
    const { mountSolve } = await import("/src/tmath/solve.ts");
    const { loadPreferences, applyPreferences } = await import("/src/tmath/preferences.ts");
    const { api, SubmissionOutcomeUncertainError } = await import("/src/lib/api.ts");
    const warnings = await import("/src/lib/submission-uncertainty.ts");
    const auth = await import("/src/lib/auth.ts");
    window.uncertaintyRequests = []; window.uncertaintyRedirects = 0; window.uncertaintyWrites = 0;
    window.uncertaintyStore = new Map(); window.uncertaintyMode = "uncertain";
    window.__TAURI_INTERNALS__ ??= {};
    window.__TAURI_INTERNALS__.invoke = async (command, payload) => {
      if (command === "submission_warning_get") return window.uncertaintyStore.get(payload.name) ?? null;
      if (command === "submission_warning_put") {
        if (payload.name.startsWith("submission-warning-")) {
          window.uncertaintyWrites++;
          if (window.uncertaintyFailWrite) throw Error("fixture warning write failed");
          if (window.uncertaintyHoldWrite) { window.uncertaintyHoldWrite = false; await new Promise(resolve => { window.uncertaintyReleaseWrite = resolve; }); }
        }
        window.uncertaintyStore.set(payload.name, payload.plaintext); return;
      }
      if (command === "cph_detect") return [];
      throw Error("unexpected uncertainty fixture command: " + command);
    };
    const post = async (lane, language, source) => {
      const saved = [...window.uncertaintyStore.entries()].filter(([key]) => key.startsWith("submission-warning-")).map(([,value]) => JSON.parse(value));
      const request = { lane, language, source, saved }; window.uncertaintyRequests.push(request);
      if (window.uncertaintyMode === "hold") return new Promise((resolve, reject) => { window.uncertaintyResolve = resolve; window.uncertaintyReject = reject; });
      if (window.uncertaintyMode === "accepted") return { submission_id: 271 };
      if (window.uncertaintyMode === "invalid") return { detail: "accepted without ID" };
      throw new SubmissionOutcomeUncertainError();
    };
    api.submitPublic = (_token, _code, language, source) => post("public", language, source);
    api.submissions = async () => [];
    api.contestSubmissionIntent = async () => { throw Error("receipt read was invented"); };
    api.retryContestSubmissionIntent = async () => { throw Error("automatic retry was invented"); };
    applyPreferences({ ...loadPreferences(), theme: "dark", locale: "en-US" });
    window.uncertaintyMount = ({ owner = "alice", lane = "public", contest = "c1", code = "UNCERTAINTY-A", replaceSession = true } = {}) => {
      window.disposeSolve?.(); window.editorFixture?.dispose();
      if (replaceSession) auth.seed({ access_token: "offline-" + owner, refresh_token: "offline-" + owner });
      window.uncertaintyScope = { owner, scope: lane === "public" ? "public" : "homework:" + contest, problemCode: code };
      document.querySelector("#app").innerHTML = '<div class="tm-shell"><main class="tm-content tm-main"></main></div>';
      window.disposeSolve = mountSolve(document.querySelector("main"), {
        code, username: owner, contestKey: lane === "public" ? null : contest, participationId: null, preferences: loadPreferences(),
        onSubmissions() { window.uncertaintyRedirects++; },
        ...(lane === "homework" ? { draftScope: "homework:" + contest, submit: (language, source) => post("homework:" + contest, language, source) } : {}),
        loadDetail: async () => ({ code, name: "Uncertainty fixture", statement: "Calculate.", time_limit: 1, memory_limit: 65536,
          io_method: { method: "standard" }, allowed_languages: ["PY3"], can_submit: true }),
      });
    };
    window.uncertaintyRead = () => warnings.readUnreceiptedSubmission(window.uncertaintyScope);
    window.uncertaintyMount();
  });
  const uncertaintyReady = async () => {
    await page.waitForSelector("[data-monaco] .monaco-editor");
    await page.waitForFunction(() => !document.querySelector("[data-submit]").disabled);
    await page.evaluate(() => window.fixtureMonaco.getModels().find(model => !model.isDisposed()).setValue("print(271)"));
  };
  const uncertaintyMount = async options => { await page.evaluate(value => window.uncertaintyMount(value), options); await uncertaintyReady(); };
  const uncertaintyConfirm = async (history = false) => {
    await page.locator("[data-submit]").click();
    const checkbox = page.locator("[data-history-checked]");
    if (await checkbox.count()) {
      assert.ok(await page.locator('[data-confirm="yes"]').isDisabled());
      if (history) await checkbox.check();
    }
    if (history || !await checkbox.count()) await page.locator('[data-confirm="yes"]').click();
  };
  await uncertaintyReady();
  await uncertaintyConfirm();
  await page.waitForSelector("[data-acknowledge-history]:enabled");
  assert.equal(await page.evaluate(() => window.uncertaintyRequests.length), 1);
  assert.equal(await page.evaluate(() => window.uncertaintyRequests[0].saved[0].attempts[0].scope), "public");
  assert.deepEqual(await page.evaluate(() => Object.keys(window.uncertaintyRequests[0].saved[0].attempts[0]).sort()), ["createdAt", "id", "owner", "problemCode", "scope"]);
  await uncertaintyMount({});
  await uncertaintyConfirm();
  assert.ok(await page.locator("[data-history-checked]").count(), "remount restores warning acknowledgement");
  assert.equal(await page.evaluate(() => window.uncertaintyRequests.length), 1);
  await page.locator('[data-confirm="back"]').click();
  for (const options of [{ owner: "bob" }, { lane: "homework", contest: "c1" }, { code: "UNCERTAINTY-B" }]) {
    await uncertaintyMount(options); await page.locator("[data-submit]").click();
    assert.equal(await page.locator("[data-history-checked]").count(), 0, "unrelated owner/lane/problem has no inherited warning");
    await page.locator('[data-confirm="back"]').click();
  }
  await uncertaintyMount({ lane: "homework", contest: "c1" });
  await uncertaintyConfirm(); await page.waitForSelector("[data-acknowledge-history]:enabled");
  await uncertaintyMount({ lane: "homework", contest: "c2" });
  await page.locator("[data-submit]").click(); assert.equal(await page.locator("[data-history-checked]").count(), 0);
  await page.locator('[data-confirm="back"]').click();
  await uncertaintyMount({ lane: "homework", contest: "c1" });
  const requestCount = await page.evaluate(() => window.uncertaintyRequests.length);
  page.once("dialog", dialog => dialog.accept()); await page.locator("[data-acknowledge-history]").click();
  await page.waitForFunction(() => !document.querySelector("[data-acknowledge-history]"));
  assert.equal(await page.evaluate(() => window.uncertaintyRequests.length), requestCount, "history acknowledgement never posts");
  await page.evaluate(() => { window.uncertaintyMode = "hold"; });
  await uncertaintyConfirm(); await page.waitForFunction(n => window.uncertaintyRequests.length === n + 1, requestCount);
  await page.evaluate(() => window.uncertaintyMount({ lane: "homework", contest: "c1", replaceSession: false }));
  await page.waitForSelector("[data-monaco] .monaco-editor");
  await page.waitForSelector("[data-acknowledge-history]:disabled");
  assert.ok(await page.locator("[data-submit]").isDisabled(), "remount cannot resend while the original POST is in flight");
  await page.evaluate(() => window.uncertaintyResolve({ submission_id: 272 }));
  await page.waitForFunction(() => !document.querySelector("[data-submit]").disabled && !document.querySelector("[data-acknowledge-history]"));
  assert.equal(await page.evaluate(() => window.uncertaintyRedirects), 0, "disposed success clears its warning without redirecting the replacement pane");
  await uncertaintyMount({});
  const old = await page.evaluate(async () => (await window.uncertaintyRead()).attempt.id);
  await page.evaluate(() => { window.uncertaintyMode = "uncertain"; });
  const beforeManual = await page.evaluate(() => window.uncertaintyRequests.length);
  await uncertaintyConfirm(true); await page.waitForSelector("[data-acknowledge-history]:enabled");
  assert.equal(await page.evaluate(() => window.uncertaintyRequests.length), beforeManual + 1);
  assert.notEqual(await page.evaluate(async () => (await window.uncertaintyRead()).attempt.id), old, "manual resend records a distinct attempt");
  await uncertaintyMount({ code: "UNCERTAINTY-WRITE" });
  const beforeFail = await page.evaluate(() => window.uncertaintyRequests.length);
  await page.evaluate(() => { window.uncertaintyFailWrite = true; });
  await uncertaintyConfirm();
  await page.waitForFunction(() => document.querySelector("[data-solve-status]").textContent.includes("fixture warning write failed"));
  assert.equal(await page.evaluate(() => window.uncertaintyRequests.length), beforeFail, "failed durable preflight prevents POST");
  await page.evaluate(() => { window.uncertaintyFailWrite = false; });
  await uncertaintyMount({ code: "UNCERTAINTY-STALE" });
  await page.evaluate(() => { window.uncertaintyHoldWrite = true; });
  await uncertaintyConfirm(); await page.waitForFunction(() => !!window.uncertaintyReleaseWrite);
  await page.evaluate(() => { window.disposeSolve(); window.uncertaintyReleaseWrite(); });
  await page.waitForFunction(async () => !(await window.uncertaintyRead()).attempt);
  assert.equal(await page.evaluate(() => window.uncertaintyRequests.length), beforeFail, "disposal during preflight prevents POST and removes its unsent marker");
  await uncertaintyMount({ code: "UNCERTAINTY-SESSION", lane: "homework" });
  await page.evaluate(() => { window.uncertaintyHoldWrite = true; window.uncertaintyReleaseWrite = null; });
  await uncertaintyConfirm(); await page.waitForFunction(() => !!window.uncertaintyReleaseWrite);
  await page.evaluate(async () => {
    const auth = await import("/src/lib/auth.ts");
    auth.seed({ access_token: "replacement-account", refresh_token: "replacement-account" });
    window.uncertaintyReleaseWrite();
  });
  await page.waitForFunction(async () => !(await window.uncertaintyRead()).attempt);
  assert.equal(await page.evaluate(() => window.uncertaintyRequests.length), beforeFail, "account replacement during homework preflight prevents provider POST and clears only its unsent marker");
  await page.evaluate(() => window.disposeSolve());
  assert.deepEqual(errors, []);
  console.log("Public/homework uncertainty: preflight, navigation/remount, scope isolation, history acknowledgement, manual resend and stale ownership passed.");
  if (!process.env.DELCC_UNCERTAINTY_ONLY) {
  console.log("File I/O: statement retry, runtime errors, manual and CPH runs passed.");
  console.log("Contest toolbar, pending receipt warning, literal forbidden words and overlapping markers passed.");
  }
} finally {
  await browser?.close();
  await server.close();
}
