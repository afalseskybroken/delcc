// Offline compatibility lock for the narrowly overridden Mermaid -> KaTeX edge.
// Real installed libraries, Vite module resolution and system Chrome; no API calls.
// Conversion validates returned Excalidraw skeletons, not canvas visual parity.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const root = fileURLToPath(new URL("../", import.meta.url));
function packageFor(entry, name) {
  for (let dir = path.dirname(entry);;) {
    const file = path.join(dir, "package.json");
    if (fs.existsSync(file)) {
      const value = JSON.parse(fs.readFileSync(file, "utf8"));
      if (value.name === name) return value;
    }
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error(`package metadata missing: ${name}`);
    dir = parent;
  }
}
const mermaidEntry = require.resolve("mermaid");
const mermaidRequire = createRequire(mermaidEntry);
const installed = {
  mermaid: packageFor(mermaidEntry, "mermaid").version,
  converter: packageFor(require.resolve("@excalidraw/mermaid-to-excalidraw"), "@excalidraw/mermaid-to-excalidraw").version,
  rootKatex: packageFor(require.resolve("katex"), "katex").version,
  mermaidKatex: packageFor(mermaidRequire.resolve("katex"), "katex").version,
};
assert.equal(installed.mermaidKatex, installed.rootKatex, "Mermaid must resolve the root KaTeX override, not a vulnerable nested copy");
const [major, minor, patch] = installed.mermaidKatex.split(".").map(Number);
assert.ok(major > 0 || minor > 18 || (minor === 18 && patch >= 2), "selected KaTeX must be outside this regression's <0.18.2 advisory range");

const base = path.join(root, ".audit-fix-evidence");
fs.mkdirSync(base, { recursive: true });
const cacheDir = fs.mkdtempSync(path.join(base, "mermaid-vite-"));
const fixture = "/__audit_mermaid__", entry = "/__audit_mermaid_entry__.mjs", virtual = "\0audit-mermaid-entry";
const server = await createServer({
  root, configFile: false, cacheDir, logLevel: "error",
  server: { host: "127.0.0.1", port: 0 },
  // Keep this cache/build limited to the libraries under test; do not crawl the
  // application entry or override resolution with a test-only alias/dedupe rule.
  optimizeDeps: { noDiscovery: true, include: ["mermaid", "@excalidraw/mermaid-to-excalidraw", "katex"] },
  plugins: [{
    name: "audit-mermaid-offline-fixture",
    resolveId(id) { if (id === entry) return virtual; },
    load(id) {
      if (id !== virtual) return;
      return `import mermaid from "mermaid";
        import katex from "katex";
        import { parseMermaidToExcalidraw } from "@excalidraw/mermaid-to-excalidraw";
        import "katex/dist/katex.min.css";
        window.__mermaidAudit = { mermaid, katex, parseMermaidToExcalidraw };`;
    },
    configureServer(s) {
      s.middlewares.use(fixture, (_request, response) => {
        response.setHeader("Content-Type", "text/html; charset=utf-8");
        response.end(`<!doctype html><html><head><meta charset="utf-8"><link rel="icon" href="data:,"></head><body><div id="math"></div><script type="module" src="${entry}"></script></body></html>`);
      });
    },
  }],
});
let browser, page, result;
const pageErrors = [], consoleErrors = [], warnings = [], externalRequests = [], badResponses = [];
const within = async (label, task, milliseconds) => {
  let timer;
  try { return await Promise.race([task, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${label} timed out`)), milliseconds); })]); }
  finally { clearTimeout(timer); }
};
try {
  await server.listen();
  const origin = server.resolvedUrls.local[0].replace(/\/$/, "");
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({ serviceWorkers: "block", viewport: { width: 1280, height: 800 } });
  page = await context.newPage();
  page.on("pageerror", error => pageErrors.push(String(error)));
  page.on("console", message => {
    if (message.type() === "error") consoleErrors.push(message.text());
    if (message.type() === "warning") warnings.push(message.text());
  });
  page.on("response", response => {
    if (response.status() >= 400) badResponses.push({ status: response.status(), path: new URL(response.url()).pathname });
  });
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    externalRequests.push(url.origin + url.pathname);
    return route.abort();
  });
  await page.goto(origin + fixture, { waitUntil: "domcontentloaded", timeout: 30000 });
  // An isolated dep cache avoids interference with other browser gates. Wait for
  // actual exports through a possible first dependency-discovery page reload.
  await page.waitForFunction(() => typeof window.__mermaidAudit?.parseMermaidToExcalidraw === "function", null, { timeout: 90000 });
  const mathSource = String.raw`flowchart LR
    A["$$x^2 + \frac{1}{2}$$"] --> B["done"]`;
  result = await within("Mermaid math and conversion", page.evaluate(async ({ mathSource }) => {
    const { mermaid, katex, parseMermaidToExcalidraw } = window.__mermaidAudit;
    mermaid.initialize({ startOnLoad: false, securityLevel: "strict", flowchart: { htmlLabels: true }, suppressErrorRendering: true });
    const rendered = await mermaid.render("audit_flowchart_math", mathSource);
    const host = document.getElementById("math");
    host.innerHTML = rendered.svg;
    await document.fonts.ready;
    const svg = host.querySelector("svg"), rect = svg?.getBoundingClientRect();
    const math = {
      katexNodes: host.querySelectorAll(".katex").length,
      mathmlNodes: host.querySelectorAll("math").length,
      errors: host.querySelectorAll(".katex-error, .error-icon, .error-text").length,
      graphNodes: host.querySelectorAll(".node").length,
      edges: host.querySelectorAll(".flowchart-link").length,
      width: rect?.width ?? 0, height: rect?.height ?? 0,
      literalDelimiter: host.textContent.includes("$$"),
      fractions: host.querySelectorAll("mfrac").length,
    };
    const summarize = converted => {
      if (!converted || !Array.isArray(converted.elements)) throw new Error("converter returned no elements array");
      return {
        count: converted.elements.length,
        shapes: converted.elements.filter(element => ["rectangle", "diamond", "ellipse"].includes(element.type)).length,
        edges: converted.elements.filter(element => ["arrow", "line"].includes(element.type)).length,
        finitePositions: converted.elements.every(element => Number.isFinite(element.x) && Number.isFinite(element.y)),
        labels: converted.elements.map(element => element.text ?? element.label?.text ?? "").filter(Boolean),
      };
    };
    const plain = summarize(await parseMermaidToExcalidraw('flowchart LR\n A["start"] --> B["done"]', { startOnLoad: false }));
    const convertedMath = summarize(await parseMermaidToExcalidraw(mathSource, { startOnLoad: false }));
    return { katexVersion: katex.version, math, plain, convertedMath };
  }, { mathSource }), 45000);
  assert.equal(result.katexVersion, installed.rootKatex, "browser imported expected patched root KaTeX");
  assert.ok(result.math.katexNodes > 0 && result.math.mathmlNodes > 0, "flowchart formula produces actual KaTeX markup and MathML");
  assert.equal(result.math.errors, 0, "no renderer error nodes");
  assert.ok(result.math.graphNodes >= 2 && result.math.edges >= 1, "math diagram retains graph structure");
  assert.ok(result.math.width > 0 && result.math.height > 0, "math SVG has visible layout");
  assert.equal(result.math.literalDelimiter, false, "formula delimiters are consumed");
  // Strict SVG sanitization need not retain the original TeX annotation. Assert
  // the semantic MathML fraction that the user actually receives instead.
  assert.ok(result.math.fractions > 0, "fraction formula survives as a MathML fraction");
  for (const [label, converted] of [["plain", result.plain], ["math", result.convertedMath]]) {
    assert.ok(converted.count >= 3 && converted.shapes >= 2 && converted.edges >= 1, `${label}: converter returns nodes and edge`);
    assert.equal(converted.finitePositions, true, `${label}: converter positions are finite`);
    assert.ok(converted.labels.some(text => text.includes("done")), `${label}: destination label is preserved`);
  }
  assert.deepEqual(externalRequests, [], "no external requests may be attempted");
  assert.deepEqual(pageErrors, [], "no uncaught browser errors");
  assert.deepEqual(consoleErrors, [], "no browser console errors");
  assert.deepEqual(badResponses, [], "no failed local module/font responses");
  console.log("PASS Mermaid offline compatibility: " + JSON.stringify({ installed, ...result, warnings: warnings.length, externalRequests: externalRequests.length }));
} catch (error) {
  console.error("FAIL Mermaid offline compatibility: " + JSON.stringify({ installed, result, pageErrors: pageErrors.slice(-10), consoleErrors: consoleErrors.slice(-10), warnings: warnings.slice(-10), externalRequests, badResponses }));
  throw error;
} finally {
  await browser?.close();
  await server.close();
  fs.rmSync(cacheDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
}
