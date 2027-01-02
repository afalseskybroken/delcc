import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync as spawnChildSync } from "node:child_process";
import { quietChild } from "./test-process.mjs";
import { createOutputCapture, outputPreview, OUTPUT_CAP, TRUNCATION_MARK } from "./worker-output.mjs";
import { supportedNode, supportedRuntime, NODE_ENGINES } from "./check-runtime.mjs";
import { assessAdvisories } from "./check-advisory-policy.mjs";
import { createProbeHarness } from "./probe-harness.mjs";
import { runBounded } from "./worker-process.mjs";
import { hashFile, validateChecks, writeBuildEvidence } from "./write-build-evidence.mjs";
import { checkFontProvenance } from "./check-font-provenance.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
function spawnSync(program, args, options = {}) {
  return spawnChildSync(program, args, { ...options, ...quietChild(options.env) });
}

test("unattended children override interactive Git settings without losing fixture overrides", () => {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: "1", GCM_INTERACTIVE: "always", GCM_GUI_PROMPT: "true", PYTHON: "fixture-python" };
  const child = spawnSync(process.execPath, ["-e", `
    const { GIT_TERMINAL_PROMPT, GCM_INTERACTIVE, GCM_GUI_PROMPT, PYTHON } = process.env;
    console.log(JSON.stringify([GIT_TERMINAL_PROMPT, GCM_INTERACTIVE, GCM_GUI_PROMPT, PYTHON]));
  `], { env, encoding: "utf8", timeout: 5000 });
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), ["0", "never", "false", "fixture-python"]);
  assert.equal(env.GCM_INTERACTIVE, "always");
});

const temporary = fn => {
  const base = path.join(root, ".audit-fix-evidence", "tmp");
  fs.mkdirSync(base, { recursive: true });
  const dir = fs.mkdtempSync(path.join(base, "delcc-infra-test-"));
  try { return fn(dir); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
};

test("font evidence checks recorded bytes, delivered notices and locked archive without claiming historical origin", () => temporary(dir => {
  const manifestPath = "docs/font-provenance.json";
  const inventory = JSON.parse(fs.readFileSync(path.join(root, manifestPath), "utf8"));
  const entries = [...inventory.fonts, inventory.restored_notice, ...inventory.existing_excalidraw_notices];
  for (const name of [manifestPath, "package-lock.json", ...entries.map(entry => entry.path)]) {
    const target = path.join(dir, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(root, name), target);
  }
  for (const entry of entries) {
    const delivered = path.join(dir, "dist", entry.path.slice("public/".length));
    fs.mkdirSync(path.dirname(delivered), { recursive: true });
    fs.copyFileSync(path.join(root, entry.path), delivered);
  }
  assert.equal(checkFontProvenance(dir), 10, "the current manifest records four fonts and six notices");
  assert.equal(checkFontProvenance(dir, true), 10);
  const changed = (name, mutate, expected, dist = false) => {
    const target = path.join(dir, name), original = fs.readFileSync(target);
    try {
      mutate(target, original);
      assert.throws(() => checkFontProvenance(dir, dist), expected, name);
    } finally { fs.writeFileSync(target, original); }
    assert.equal(checkFontProvenance(dir, dist), 10, "fixture mutation was fully restored");
  };
  const alterByte = (target, original) => {
    const altered = Buffer.from(original); altered[0] ^= 1; fs.writeFileSync(target, altered);
  };
  changed(inventory.fonts[0].path, alterByte, /bytes differ from recorded evidence/);
  changed(inventory.restored_notice.path, alterByte, /bytes differ from recorded evidence/);
  changed(inventory.restored_notice.path, target => fs.unlinkSync(target), /ENOENT/);
  for (const field of ["version", "integrity", "resolved"]) {
    changed("package-lock.json", (target, original) => {
      const lock = JSON.parse(original.toString("utf8"));
      lock.packages["node_modules/@excalidraw/excalidraw"][field] += "-drift";
      fs.writeFileSync(target, JSON.stringify(lock));
    }, /Recorded Excalidraw archive differs/);
  }
  const deliveredFont = "dist/" + inventory.fonts[0].path.slice("public/".length);
  const deliveredNotice = "dist/" + inventory.restored_notice.path.slice("public/".length);
  changed(deliveredFont, alterByte, /bytes differ from recorded evidence: dist/, true);
  changed(deliveredNotice, alterByte, /bytes differ from recorded evidence: dist/, true);
  changed(deliveredNotice, target => fs.unlinkSync(target), /ENOENT/, true);
  for (const mutate of [
    value => { value.schema_version = 2; },
    value => { value.fonts.push({ ...value.fonts[0] }); },
    value => { value.fonts[0].path = "public/age/../outside.ttf"; },
    value => { value.fonts[0].adjacent_notice = "public/age/unrecorded-notice.txt"; },
    value => { value.fonts[0].adjacent_notice = value.fonts[0].path; },
  ]) {
    changed(manifestPath, (target, original) => {
      const value = JSON.parse(original.toString("utf8")); mutate(value);
      fs.writeFileSync(target, JSON.stringify(value));
    }, /Incomplete font provenance|Invalid or duplicate|Unrecorded adjacent/);
  }
}));

test("font evidence survives fresh Git checkouts with either autocrlf setting", () => temporary(dir => {
  const manifestPath = "docs/font-provenance.json";
  const inventory = JSON.parse(fs.readFileSync(path.join(root, manifestPath), "utf8"));
  const entries = [...inventory.fonts, inventory.restored_notice, ...inventory.existing_excalidraw_notices];
  const files = [".gitattributes", manifestPath, "package-lock.json", "scripts/check-font-provenance.mjs", ...entries.map(entry => entry.path)];
  for (const name of files) {
    const target = path.join(dir, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(root, name), target);
  }
  const git = (args, autocrlf = "false") => {
    const result = spawnSync("git", ["-c", "core.autocrlf=" + autocrlf, "-c", "core.safecrlf=false",
      "-c", "core.hooksPath=" + path.join(dir, "empty-hooks"), ...args], { cwd: dir, encoding: "utf8", timeout: 10000 });
    assert.equal(result.status, 0, result.stderr);
  };
  git(["init", "--quiet", "--template=", "."]);
  git(["add", "--", ...files]);
  git(["-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "-c", "commit.gpgsign=false",
    "commit", "--quiet", "-m", "font checkout fixture"]);
  const checkout = (prefix, autocrlf, expectPass) => {
    git(["checkout-index", "--prefix=" + prefix + "/", "--all"], autocrlf);
    const fresh = path.join(dir, prefix);
    for (const entry of entries) {
      const delivered = path.join(fresh, "dist", entry.path.slice("public/".length));
      fs.mkdirSync(path.dirname(delivered), { recursive: true });
      fs.copyFileSync(path.join(fresh, entry.path), delivered);
    }
    for (const args of [[], ["--dist"]]) {
      const result = spawnSync(process.execPath, [path.join(fresh, "scripts/check-font-provenance.mjs"), ...args],
        { cwd: fresh, encoding: "utf8", timeout: 10000 });
      assert.equal(result.status, expectPass ? 0 : 1, prefix + " " + args.join(" ") + "\n" + result.stdout + result.stderr);
      if (expectPass) assert.match(result.stdout, /10 recorded files and locked archive identity match/);
      else assert.match(result.stderr, /bytes differ from recorded evidence: public.*LICENSE-/);
    }
  };
  checkout("autocrlf-false", "false", true);
  checkout("autocrlf-true", "true", true);
  const attributesPath = path.join(dir, ".gitattributes");
  const rule = "public/excalidraw/fonts/LICENSE-*.txt text eol=crlf";
  const attributes = fs.readFileSync(attributesPath, "utf8");
  assert.ok(attributes.split(String.fromCharCode(10)).some(line => line.trim() === rule), "explicit notice delivery rule is required");
  fs.writeFileSync(attributesPath, attributes.split(String.fromCharCode(10)).filter(line => line.trim() !== rule).join(String.fromCharCode(10)));
  git(["add", "--", ".gitattributes"]);
  checkout("without-notice-rule", "false", false);
}));

test("worker timeout waits for benign parent and descendant cleanup", async () => {
  const base = path.join(root, ".audit-fix-evidence", "tmp");
  fs.mkdirSync(base, { recursive: true });
  const dir = fs.mkdtempSync(path.join(base, "delcc-worker-tree-"));
  const ids = path.join(dir, "owned-pids.json");
  let pids = [];
  const alive = pid => {
    try {
      process.kill(pid, 0);
      if (process.platform === "linux" && /\) Z /.test(fs.readFileSync(`/proc/${pid}/stat`, "utf8"))) return false;
      return true;
    } catch { return false; }
  };
  try {
    const source = `
      const child = require('node:child_process').spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { windowsHide: true, stdio: ['ignore', 'inherit', 'inherit'] });
      require('node:fs').writeFileSync(process.argv[1], JSON.stringify([process.pid, child.pid]));
      setInterval(() => {}, 1000);
    `;
    const result = await runBounded(process.execPath, ["-e", source, ids], "", 1500, dir);
    pids = JSON.parse(fs.readFileSync(ids, "utf8"));
    assert.equal(result.kind, "timeout", result.stderr);
    for (let attempt = 0; attempt < 20 && pids.some(alive); attempt++) await new Promise(resolve => setTimeout(resolve, 50));
    assert.deepEqual(pids.filter(alive), [], "test-owned descendants must not survive a timeout");
  } finally {
    for (const pid of pids) if (alive(pid)) { try { process.kill(pid, "SIGKILL"); } catch {} }
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  }
});

test("A28: capture limits raw bytes and distinguishes exact-cap from overflow", () => {
  for (const n of [7, 8, 9, 80]) {
    const capture = createOutputCapture(8);
    capture.append(Buffer.alloc(Math.min(n, 8), 65));
    if (n > 8) capture.append(Buffer.alloc(n - 8, 66));
    const result = capture.result();
    assert.equal(result.retainedBytes, Math.min(n, 8));
    assert.equal(result.totalBytes, n);
    assert.equal(result.truncated, n > 8);
    assert.equal(outputPreview(result.text, 8, result.truncated).includes(TRUNCATION_MARK), n > 8);
  }
});

test("A28: split UTF-8 is decoded once; truncation does not invent a trailing character", () => {
  const bytes = Buffer.from("🙂éz");
  const capture = createOutputCapture(5);
  for (const byte of bytes) capture.append(Buffer.from([byte]));
  const result = capture.result();
  assert.equal(result.retainedBytes, 5);
  assert.equal(result.text, "🙂");
  assert.equal(result.truncated, true);
  assert.equal(outputPreview("🙂éz", 5), "🙂\n" + TRUNCATION_MARK);
  const complete = createOutputCapture(7);
  for (const byte of bytes) complete.append(Buffer.from([byte]));
  assert.equal(complete.result().text, "🙂éz");
  assert.equal(complete.result().truncated, false);
});

test("A28: result previews retain their own truncation marker", () => {
  assert.equal(outputPreview("abcd", 4), "abcd");
  assert.equal(outputPreview("abcde", 4), "abcd\n" + TRUNCATION_MARK);
  assert.equal(outputPreview("abcd", 4, true), "abcd\n" + TRUNCATION_MARK);
  assert.equal(outputPreview("", 0, true), "\n" + TRUNCATION_MARK);
});

test("PF09: capture and preview preserve a leading BOM across byte boundaries and caps", () => {
  const input = "\uFEFFanswer\n", bytes = Buffer.from(input);
  for (const split of [1, 2, 3, bytes.length]) {
    const capture = createOutputCapture();
    for (let i = 0; i < bytes.length; i += split) capture.append(bytes.subarray(i, i + split));
    assert.equal(capture.result().text, input);
    assert.equal(capture.result().truncated, false);
    assert.equal(outputPreview(capture.result().text, bytes.length), input);
  }
  for (const cap of [0, 1, 2, 3, 4]) {
    const capture = createOutputCapture(cap); capture.append(bytes);
    const expected = cap < 3 ? "" : cap === 3 ? "\uFEFF" : "\uFEFFa";
    assert.equal(capture.result().text, expected);
    assert.equal(outputPreview(input, cap), expected + "\n" + TRUNCATION_MARK);
  }
  const invalid = createOutputCapture(); invalid.append(Buffer.from([0xef, 0xbb]));
  assert.equal(invalid.result().text, "\uFFFD", "complete malformed UTF-8 remains explicit");
  assert.equal(outputPreview("\uFEFF\uFFFD", 20), "\uFEFF\uFFFD");
});

test("PF09: worker judgment distinguishes expected and actual BOM presence", () => temporary(dir => {
  const source = path.join(dir, "fixture.mjs"), output = path.join(dir, "result.json"), job = path.join(dir, "job.json");
  fs.writeFileSync(source, "process.stdin.pipe(process.stdout);");
  const bom = "\uFEFFanswer\n", plain = "answer\n";
  fs.writeFileSync(job, JSON.stringify({ language: "python", source, timeLimitMs: 5000, cases: [
    { input: bom, expected: bom }, { input: bom, expected: plain },
    { input: plain, expected: bom }, { input: plain, expected: plain },
  ] }));
  const run = spawnSync(process.execPath, [path.join(root, "scripts/delcc-worker.mjs"), job, "--out", output], {
    cwd: dir, env: { ...process.env, PYTHON: process.execPath }, encoding: "utf8", timeout: 10000,
  });
  assert.equal(run.status, 1, run.stderr);
  const rows = JSON.parse(fs.readFileSync(output, "utf8")).cases;
  assert.deepEqual(rows.map(row => row.verdict), ["AC", "WA", "WA", "AC"]);
  assert.deepEqual(rows.map(row => row.output.codePointAt(0)), [65279, 65279, 97, 97]);
  assert.ok(rows.every(row => !row.stdoutTruncated));
}));

test("A28: trusted Node fixture exercises worker result serialization without a compiler", () => temporary(dir => {
  const source = path.join(dir, "fixture.mjs"), output = path.join(dir, "result.json"), job = path.join(dir, "job.json");
  fs.writeFileSync(source, `process.stdout.write(Buffer.alloc(${OUTPUT_CAP},65)); process.stdout.write('B'); process.stderr.write('é'.repeat(1100));`);
  fs.writeFileSync(job, JSON.stringify({ language: "python", source, timeLimitMs: 5000, cases: [{ input: "" }] }));
  // Only this owned JavaScript fixture is launched. No descendant/timeout probe runs here.
  const run = spawnSync(process.execPath, [path.join(root, "scripts/delcc-worker.mjs"), job, "--out", output], {
    cwd: dir, env: { ...process.env, PYTHON: process.execPath }, encoding: "utf8", timeout: 10000,
  });
  assert.equal(run.status, 1, run.stderr);
  const row = JSON.parse(fs.readFileSync(output, "utf8")).cases[0];
  assert.equal(row.verdict, "OLE", JSON.stringify(row));
  assert.equal(row.stdoutTruncated, true);
  assert.equal(row.stderrTruncated, false);
  assert.ok(row.output.endsWith(TRUNCATION_MARK));
  assert.ok(row.stderr.endsWith(TRUNCATION_MARK));
  assert.equal(Buffer.byteLength(row.output.split("\n")[0]), 4000);
  assert.equal(Buffer.byteLength(row.stderr.split("\n")[0]), 2000);
}));

test("worker reports unscored runs separately and refuses unsupported job requests", () => temporary(dir => {
  const source = path.join(dir, "fixture.mjs"), output = path.join(dir, "result.json");
  fs.writeFileSync(source, "console.log('answer')");
  function run(cases, options = {}, args = ["--out", output]) {
    fs.writeFileSync(path.join(dir, "job.json"), JSON.stringify({ language: "python", source, cases, ...options }));
    return spawnSync(process.execPath, [path.join(root, "scripts/delcc-worker.mjs"), "job.json", ...args], {
      cwd: dir, env: { ...process.env, PYTHON: process.execPath }, encoding: "utf8", timeout: 10000,
    });
  }
  const unscored = run([{}]);
  assert.equal(unscored.status, 0, unscored.stderr);
  assert.equal(JSON.parse(fs.readFileSync(output, "utf8")).summary, "1 unscored");
  const mixed = run([{}, { expected: "answer" }, { expected: "wrong" }], { compare: "exact" });
  assert.equal(mixed.status, 1, mixed.stderr);
  const report = JSON.parse(fs.readFileSync(output, "utf8"));
  assert.equal(report.summary, "1/2 passed, 1 unscored");
  assert.deepEqual(report.cases.map(row => row.verdict), ["RAN", "AC", "WA"]);
  assert.equal(run([null]).status, 2);
  assert.equal(run([{}], { compare: "numeric" }).status, 2);
  assert.equal(run([{}], {}, ["--out"]).status, 2);
  assert.equal(run(Array.from({length:65},()=>({input:""}))).status, 2);
  assert.equal(run([{input:"é".repeat(150000)}]).status, 2, "input cap counts UTF-8 bytes");
  assert.equal(run([{expected:"é".repeat(600000)}]).status, 2, "expected cap counts UTF-8 bytes");
  assert.deepEqual(JSON.parse(fs.readFileSync(output, "utf8")), report, "invalid input must leave the last report intact");
}));

test("dist closure requires the entry module and catches fallback fonts in merged CSS", () => temporary(dir => {
  const assets = path.join(dir, "dist", "assets"), index = path.join(dir, "dist", "index.html");
  const script = path.join(dir, "scripts", "test-dist-closure.mjs");
  fs.mkdirSync(path.dirname(script)); fs.mkdirSync(assets, { recursive: true });
  fs.copyFileSync(path.join(root, "scripts/test-dist-closure.mjs"), script);
  // Satisfy the historical size floors even when the whole page is missing.
  for (let i = 0; i < 151; i++) fs.writeFileSync(path.join(assets, `${i}.js`), `import './${(i + 1) % 151}.js'`);
  const check = (status, message) => {
    const result = spawnSync(process.execPath, [script], { cwd: dir, encoding: "utf8", timeout: 10000 });
    assert.equal(result.status, status, result.stderr || result.stdout);
    if (message) assert.match(result.stderr, message);
  };
  check(1, /index\.html/);
  fs.writeFileSync(index, '<!-- <script type="module" src="/assets/0.js"></script> -->');
  check(1, /index\.html/);
  fs.writeFileSync(index, '<script type="module" crossorigin src="/assets/0.js"></script>');
  const css = path.join(assets, "index.css");
  fs.writeFileSync(path.join(assets, "KaTeX_Main.woff2"), "fixture");
  fs.writeFileSync(css, "@font-face{src:url('/assets/KaTeX_Main.woff2')}");
  check(0);
  fs.appendFileSync(css, "@font-face{src:url('KaTeX_Main.woff')}");
  check(1, /KaTeX_Main\.woff/);
  fs.writeFileSync(css, "");
  fs.writeFileSync(path.join(assets, "KaTeX_Main.ttf"), "orphan");
  check(1, /KaTeX_Main\.ttf/);
}));

test("A29: all seven version files and both npm lock positions are sensitive", () => temporary(dir => {
  const files = ["package.json", "package-lock.json", "src-tauri/Cargo.toml", "src-tauri/Cargo.lock", "src-tauri/tauri.conf.json", "README.md", "README.vi.md"];
  const originals = new Map(files.map(file => [file, fs.readFileSync(path.join(root, file), "utf8")]));
  fs.mkdirSync(path.join(dir, "scripts"), { recursive: true });
  fs.copyFileSync(path.join(root, "scripts/lint-versions.mjs"), path.join(dir, "scripts/lint-versions.mjs"));
  const restore = () => { for (const [file, text] of originals) { fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }); fs.writeFileSync(path.join(dir, file), text); } };
  const run = () => spawnSync(process.execPath, [path.join(dir, "scripts/lint-versions.mjs")], { encoding: "utf8", timeout: 5000 });
  restore(); const baseline = run(); assert.equal(baseline.status, 0, baseline.stdout + baseline.stderr);
  const jsonVersion = (file, nested = false) => { const value = JSON.parse(originals.get(file)); if (nested) value.packages[""].version = "0.0.0-alpha"; else value.version = "0.0.0-alpha"; return JSON.stringify(value); };
  const mutations = [
    ["package.json", () => jsonVersion("package.json")],
    ["package-lock.json", () => jsonVersion("package-lock.json")],
    ["package-lock.json", () => jsonVersion("package-lock.json", true)],
    ["src-tauri/tauri.conf.json", () => jsonVersion("src-tauri/tauri.conf.json")],
    ["src-tauri/Cargo.toml", () => originals.get("src-tauri/Cargo.toml").replace(/^version\s*=\s*"[^"]+"/m, 'version = "0.0.0-alpha"')],
    ["src-tauri/Cargo.lock", () => originals.get("src-tauri/Cargo.lock").replace(/(name = "delcc-app"\r?\nversion = ")[^"]+/, (_, prefix) => prefix + '0.0.0-alpha')],
    ["README.md", () => originals.get("README.md").replace(/^(## What works \(v)[^)]+/m, (_, prefix) => prefix + '0.0.0a-alpha')],
    ["README.vi.md", () => originals.get("README.vi.md").replace(/^(## [^\n]*\(v)[^)]+/m, (_, prefix) => prefix + '0.0.0a-alpha')],
  ];
  for (const [file, mutate] of mutations) { restore(); const changed = mutate(); assert.notEqual(changed, originals.get(file), file); fs.writeFileSync(path.join(dir, file), changed); assert.equal(run().status, 1, file); }
}));

test("A29: explicit high/critical policy fails unavailable and malformed reports", () => {
  const report = (change = {}) => ({ auditReportVersion: 2, metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0, ...change } } });
  assert.equal(assessAdvisories(report({ low: 8, moderate: 2, total: 10 })).ok, true);
  assert.equal(assessAdvisories(report({ high: 1, total: 1 })).ok, false);
  assert.equal(assessAdvisories(report({ critical: 1, total: 1 })).ok, false);
  assert.equal(assessAdvisories({ error: { code: "SERVICE_UNAVAILABLE" } }, 1).ok, false);
  assert.equal(assessAdvisories({}).ok, false);
  assert.equal(assessAdvisories(report(), 1).ok, false);
  assert.equal(assessAdvisories(report({ total: NaN })).ok, false);
  assert.equal(assessAdvisories(report({ low: 1, total: 0 })).ok, false);
});

test("A30: minimum Node predicate and package metadata agree", () => {
  for (const value of ["20.19.0", "22.0.0", "22.12.0", "23.0.0", "23.1.0", "23.2.0", "not-a-version", "22.13.0-rc.1"]) assert.equal(supportedNode(value), false, value);
  for (const value of ["22.13.0", "22.13.1", "22.99.0", "24.0.0", "25.0.0"]) assert.equal(supportedNode(value), true, value);
  assert.equal(supportedRuntime("22.13.0", null), false);
  assert.equal(supportedRuntime("24.0.0", () => {}), true);
  assert.equal(supportedRuntime("23.2.0", () => {}), false);
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json")));
  const lock = JSON.parse(fs.readFileSync(path.join(root, "package-lock.json")));
  assert.equal(pkg.engines.node, NODE_ENGINES);
  assert.deepEqual(lock.packages[""].engines, pkg.engines);
});

test("A31: unique owned harnesses preserve a preexisting fixed-name file", () => temporary(dir => {
  const original = path.join(dir, "probe-harness.html");
  fs.writeFileSync(original, "user-owned content");
  const first = createProbeHarness(dir, "one"), second = createProbeHarness(dir, "two");
  assert.notEqual(first.name, second.name);
  assert.equal(fs.readFileSync(path.join(dir, first.name), "utf8"), "one");
  first.remove(); first.remove(); second.remove();
  assert.equal(fs.readFileSync(original, "utf8"), "user-owned content");
  assert.deepEqual(fs.readdirSync(dir), ["probe-harness.html"]);
}));

test("RH: build evidence hashes exact bytes and refuses malformed checks", () => temporary(dir => {
  const artifact = path.join(dir, "synthetic.bin");
  fs.writeFileSync(artifact, Buffer.from([0, 1, 2, 255]));
  const first = hashFile(artifact);
  assert.equal(first.bytes, 4);
  assert.match(first.sha256, /^[0-9a-f]{64}$/);
  fs.appendFileSync(artifact, Buffer.from([3]));
  assert.notEqual(hashFile(artifact).sha256, first.sha256);
  assert.throws(() => hashFile(dir), /not a regular file/);
  for (const checks of [[], [{ command: "synthetic", exitCode: 1 }], [{ command: "", exitCode: 0 }], {}]) assert.throws(() => validateChecks(checks));
  assert.deepEqual(validateChecks([{ command: "node synthetic.mjs", exitCode: 0, secret: "discarded fixture" }]), [{ command: "node synthetic.mjs", exitCode: 0 }]);
}));

test("build evidence accepts a clean checkout and refuses a nested source directory", () => temporary(dir => {
  const git = (...args) => {
    const result = spawnSync("git", args, { cwd: dir, encoding: "utf8", timeout: 10000 });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  git("init", "--quiet");
  fs.writeFileSync(path.join(dir, "source.txt"), "tracked");
  git("add", "source.txt");
  git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "-c", "commit.gpgsign=false", "commit", "--quiet", "-m", "fixture");
  const stage = path.join(dir, "stage");
  fs.mkdirSync(stage);
  const output = path.join(stage, "evidence.json"), artifact = path.join(stage, "artifact.txt"), checks = path.join(stage, "checks.json");
  fs.writeFileSync(artifact, "fixture");
  fs.writeFileSync(checks, JSON.stringify([{ command: "fixture", exitCode: 0 }]));
  const originalSha = process.env.GITHUB_SHA;
  try {
    const commit = git("rev-parse", "HEAD");
    process.env.GITHUB_SHA = commit;
    // Even valid checks cannot make a nested directory stand for the entire source tree.
    assert.throws(() => writeBuildEvidence(stage, output, [artifact], checks, artifact), /checkout root/);
    assert.equal(fs.existsSync(output), false);
    const receipt = writeBuildEvidence(dir, output, [artifact], checks, artifact);
    assert.equal(receipt.commit, commit);
    assert.equal(receipt.trackedFiles, 1);
    assert.deepEqual(JSON.parse(fs.readFileSync(output, "utf8")).source, {
      commit, tree: git("rev-parse", "HEAD^{tree}"), trackedWorktreeClean: true,
      trackedFiles: [{ path: "source.txt", ...hashFile(path.join(dir, "source.txt")) }],
    });
  } finally {
    if (originalSha === undefined) delete process.env.GITHUB_SHA;
    else process.env.GITHUB_SHA = originalSha;
  }
}));

test("RH: hashing uses handle timestamps when pathname metadata lags", t => temporary(dir => {
  const artifact = path.join(dir, "synthetic.bin");
  fs.writeFileSync(artifact, Buffer.from([0, 1, 2, 255]));
  const expected = hashFile(artifact), lstat = fs.lstatSync;
  t.mock.method(fs, "lstatSync", (file, ...args) => {
    const info = lstat(file, ...args);
    if (file === artifact) info.mtimeMs -= 1000;
    return info;
  });
  assert.deepEqual(hashFile(artifact), expected, "a stale pathname timestamp is not a content mutation");
}));

test("RH: hashing applies pathname identity checks where supported", t => temporary(dir => {
  const artifact = path.join(dir, "synthetic.bin");
  fs.writeFileSync(artifact, Buffer.from([0, 1, 2, 255]));
  const expected = hashFile(artifact), lstat = fs.lstatSync;
  t.mock.method(fs, "lstatSync", (file, ...args) => {
    const info = lstat(file, ...args);
    if (file === artifact) { info.ino += 1; info.dev += 1; }
    return info;
  });
  if (process.platform === "win32") assert.deepEqual(hashFile(artifact), expected);
  else assert.throws(() => hashFile(artifact), /file changed while hashing/);
}));

test("RH: hashing still refuses growth, truncation and same-size writes during reads", t => temporary(dir => {
  const artifact = path.join(dir, "synthetic.bin"), read = fs.readSync;
  for (const change of ["grow", "truncate", "rewrite"]) {
    fs.writeFileSync(artifact, Buffer.from([0, 1, 2, 255]));
    const before = fs.statSync(artifact);
    let changed = false, hashedFd;
    const mockedRead = t.mock.method(fs, "readSync", (fd, ...args) => {
      hashedFd = fd;
      const n = read(fd, ...args);
      if (!changed && n > 0) {
        changed = true;
        if (change === "grow") fs.appendFileSync(artifact, Buffer.from([3]));
        else if (change === "truncate") fs.truncateSync(artifact, 1);
        else {
          fs.writeFileSync(artifact, Buffer.from([4, 5, 6, 7]));
          // Make this control independent of filesystem clock granularity.
          fs.utimesSync(artifact, before.atime, new Date(before.mtimeMs + 2000));
        }
      }
      return n;
    });
    try {
      assert.throws(() => hashFile(artifact), /file changed while hashing/, change);
      assert.equal(changed, true, change);
      assert.throws(() => fs.fstatSync(hashedFd), { code: "EBADF" }, "failed hashes close the handle");
    } finally { mockedRead.mock.restore(); }
  }
}));

test("RH: runner-dependent build environment is initialized inside a workflow step", () => {
  const workflow = fs.readFileSync(path.join(root, ".github/workflows/build-evidence.yml"), "utf8");
  const job = workflow.slice(workflow.indexOf("  windows-evidence:"));
  const stepsAt = job.indexOf("    steps:");
  assert.ok(stepsAt > 0, "manual build job has steps");
  // GitHub resolves job env before a runner exists; runner context is step-only here.
  assert.doesNotMatch(job.slice(0, stepsAt), /\$\{\{\s*runner\b/);
  const initializer = job.match(/      - name: initialize build environment\r?\n        shell: pwsh\r?\n        run: \|\r?\n((?:          .*(?:\r?\n|$))*)/);
  assert.ok(initializer, "runtime initialization uses the PowerShell step shell");
  assert.match(initializer[1], /Join-Path \$env:RUNNER_TEMP 'delcc-evidence-target'/);
  assert.match(initializer[1], /"CARGO_TARGET_DIR=\$target" \| Out-File -FilePath \$env:GITHUB_ENV -Encoding utf8 -Append/);
  assert.match(initializer[1], /git config[^\r\n]*\r?\n\s+if \(\$LASTEXITCODE -ne 0\)/, "Git failure must stop initialization");
  assert.ok(job.indexOf("name: initialize build environment") < job.indexOf("uses: actions/checkout@"), "source-byte configuration precedes checkout");
});

test("RH: private audit scratch is excluded by the versioned publication rules", () => {
  const rules = fs.readFileSync(path.join(root, ".gitignore"), "utf8").split(/\r?\n/);
  assert.ok(rules.includes("/.audit-fix-evidence/"), "fresh clones must not depend on .git/info/exclude for private receipts and artifacts");
});

test("formatted source and signed fixtures preserve bytes with Windows Git line endings", () => temporary(dir => {
  const attributes = fs.readFileSync(path.join(root, ".gitattributes"), "utf8");
  const source = Buffer.from("line one\nline two\n");
  const files = ["fixture.ts", "fixture.tsx", "fixture.mjs", "fixture.rs", "tests/fixtures/updater-message.txt", "tests/fixtures/updater-message.txt.sig"];
  fs.mkdirSync(path.join(dir, "tests/fixtures"), { recursive: true });
  fs.writeFileSync(path.join(dir, ".gitattributes"), attributes);
  for (const name of files) fs.writeFileSync(path.join(dir, name), source);
  const git = args => {
    const result = spawnSync("git", ["-c", "core.autocrlf=true", ...args], { cwd: dir, encoding: "utf8", timeout: 10000 });
    assert.equal(result.status, 0, result.stderr);
  };
  git(["init", "-q"]);
  git(["add", "."]);
  // A new output directory forces a real checkout; --force alone may reuse
  // an unchanged working file and never exercise checkout conversion.
  git(["checkout-index", "--prefix=checkout/", "--all"]);
  for (const name of files) assert.deepEqual(fs.readFileSync(path.join(dir, "checkout", name)), source, name);
  const rules = ["*.ts text eol=lf", "*.tsx text eol=lf", "*.mjs text eol=lf", "*.rs text eol=lf"];
  const newline = String.fromCharCode(10);
  fs.writeFileSync(path.join(dir, ".gitattributes"), attributes.split(newline).filter(line => !rules.includes(line.trim())).join(newline));
  git(["add", ".gitattributes"]);
  git(["checkout-index", "--prefix=without-source-rules/", "--all"]);
  for (const name of files.slice(0, 4)) assert.notDeepEqual(fs.readFileSync(path.join(dir, "without-source-rules", name)), source, name + " must detect missing LF rules");
  for (const name of files.slice(4)) assert.deepEqual(fs.readFileSync(path.join(dir, "without-source-rules", name)), source, name + " keeps signed-byte exceptions");
}));


test("CI05: workflows running Clippy explicitly install its pinned-toolchain component", () => {
  function requireComponent(raw, jobName) {
    const jobs = raw.replaceAll("\r", "").split(/(?=^  [a-z][\w-]*:\s*$)/m);
    const job = jobs.find(value => value.startsWith(`  ${jobName}:\n`));
    assert.ok(job, `expected ${jobName} job`);
    const setup = job.split(/^      - /m).find(step => step.includes("uses: actions-rust-lang/setup-rust-toolchain@"));
    assert.ok(setup, "pinned Rust setup step must exist");
    const components = setup.match(/^          components:\s*([^\n]*)$/m)?.[1].split(",").map(value => value.trim()) ?? [];
    assert.ok(components.includes("clippy"), `${jobName} must install Clippy for its selected toolchain`);
  }
  for (const [file, job] of [["ci.yml", "rust"], ["ci.yml", "linux-build"], ["build-evidence.yml", "windows-evidence"]]) {
    const raw = fs.readFileSync(path.join(root, ".github/workflows", file), "utf8");
    requireComponent(raw, job);
    const missing = raw.replace(/^          components:[^\r\n]*\r?\n/gm, "");
    assert.notEqual(missing, raw, "negative control must remove explicit installation");
    assert.throws(() => requireComponent(missing, job), /must install Clippy/, "missing component must fail closed");
  }
});

test("CI06: Linux runner executes Rust tests and Clippy across all targets", () => {
  const raw = fs.readFileSync(path.join(root, ".github/workflows/ci.yml"), "utf8").replaceAll("\r", "");
  const jobs = raw.split(/(?=^  [a-z][\w-]*:\s*$)/m);
  const linux = jobs.find(value => value.startsWith("  linux-build:\n"));
  assert.ok(linux, "expected Linux Rust validation job");
  assert.match(linux, /^    runs-on:\s*ubuntu-latest$/m);
  assert.match(linux, /^      - name: cargo test on Linux\n        run: cargo test --locked$/m);
  assert.match(linux, /^      - name: Clippy all targets on Linux\n        run: cargo clippy --locked --all-targets -- -D warnings$/m);
  assert.ok(linux.match(/^          components:\s*([^\n]+)$/m)[1].split(",").includes("rustfmt"));
  assert.match(linux, /^          DELCC_LAYOUT:\s*tmath$/m);
});


test("GDB production smoke is mandatory in both native CI jobs", () => {
  const source = fs.readFileSync(path.join(root, ".github/workflows/ci.yml"), "utf8").replaceAll("\r", "");
  const requireSmoke = raw => {
    const jobs = raw.split(/(?=^  [a-z][\w-]*:\s*$)/m);
    for (const name of ["rust", "linux-build"]) {
      const job = jobs.find(value => value.startsWith(`  ${name}:\n`));
      const step = job?.split(/^      - /m).find(value => value.startsWith("name: GDB start, step, nonzero exit and Stop\n"));
      assert.ok(step, `${name} must run GDB smoke`);
      assert.match(step, /^        timeout-minutes: 3$/m);
      assert.match(step, /^        working-directory: src-tauri$/m);
      assert.match(step, /^          cargo test --locked production_gdb_start_step_nonzero_exit_stop_smoke -- --ignored --test-threads=1$/m);
      assert.doesNotMatch(step, /continue-on-error|\|\| true/);
    }
  };
  requireSmoke(source);
  assert.throws(() => requireSmoke(source.replaceAll("production_gdb_start_step_nonzero_exit_stop_smoke", "not-the-regression")), /production_gdb_start_step/);
});

test("updater signing has its own runner, one locked tool and step-scoped secret", () => {
  const source = fs.readFileSync(path.join(root, ".github/workflows/build-evidence.yml"), "utf8").replaceAll("\r", "");
  const [build, remaining] = source.split("  sign-update:\n");
  const [signing] = remaining.split("  provenance:\n");
  assert.doesNotMatch(build, /secrets\.DELCC_UPDATER_SIGNING_KEY/);
  assert.match(signing, /environment: updater-signing/);
  assert.match(signing, /if: github\.ref == 'refs\/heads\/main'/);
  assert.doesNotMatch(signing, /npm ci|cargo build|npm install/);
  const step = signing.split(/^      - /m).find(value => value.startsWith("name: sign portable update"));
  assert.match(step, /secrets\.DELCC_UPDATER_SIGNING_KEY/);
  assert.match(step, /node scripts\/updater-signer.mjs sign/);
  assert.doesNotMatch(step, /exit 0|continue-on-error/);
});

test("all remote actions are immutable and RustSec gates PRs and evidence builds", () => {
  for (const name of fs.readdirSync(path.join(root, ".github/workflows"))) {
    const raw = fs.readFileSync(path.join(root, ".github/workflows", name), "utf8");
    for (const match of raw.matchAll(/uses:\s*([^\s#]+)/g)) {
      if (match[1].startsWith("./")) continue;
      assert.match(match[1], /^[^@]+@[a-f0-9]{40}$/, name + ": " + match[1]);
    }
  }
  for (const name of ["ci.yml", "build-evidence.yml"]) {
    const raw = fs.readFileSync(path.join(root, ".github/workflows", name), "utf8").replaceAll("\r", "");
    const job = raw.split(/(?=^  [a-z][\w-]*:\s*$)/m).find(value => value.startsWith("  rustsec:\n"));
    assert.ok(job, name + " must require RustSec");
    assert.match(job, /cargo install cargo-audit --version 0\.22\.2 --locked/);
    assert.match(job, /run: cargo audit --file src-tauri\/Cargo\.lock/);
    assert.doesNotMatch(job, /continue-on-error|--ignore|--no-fetch|\|\| true/);
    if (name === "build-evidence.yml") assert.match(raw, /windows-evidence:\n    needs: rustsec/);
  }
});

test("umbrella check preserves a failed gate status and does not start later gates", () => temporary(dir => {
  const scripts = path.join(dir, "scripts");
  fs.mkdirSync(scripts);
  for (const file of ["check.mjs", "test-process.mjs"]) fs.copyFileSync(path.join(root, "scripts", file), path.join(scripts, file));
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({type:"module", scripts:{}}));
  fs.writeFileSync(path.join(scripts, "check-runtime.mjs"), "process.exit(7);");
  const marker = path.join(dir, "must-not-start");
  const types = path.join(dir, "node_modules/typescript/bin");
  fs.mkdirSync(types, { recursive: true });
  fs.writeFileSync(path.join(types, "tsc"), "require('node:fs').writeFileSync(" + JSON.stringify(marker) + ", 'incorrect');");
  const result = spawnSync(process.execPath, [path.join(scripts, "check.mjs")], {cwd:dir,encoding:"utf8",env:{...process.env,npm_execpath:path.join(scripts,"check.mjs")},timeout:5000});
  assert.equal(result.status,7,result.stdout+result.stderr);
  assert.equal(fs.existsSync(marker),false);
}));
