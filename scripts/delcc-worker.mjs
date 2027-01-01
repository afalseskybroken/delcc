#!/usr/bin/env node
// scripts/delcc-worker.mjs — the distributed-compute runner (pass #48).
// delcc's doctrine, worker edition: pull-based, human-gated, locally-capped.
// You run this YOURSELF, on a job file YOU have read, against YOUR toolchain.
// Nothing phones home: input comes from a local file, output lands in a local
// file — the GitHub PR flow (docs/DISTRIBUTED.md) is how results travel.
//
// Usage:
//   node scripts/delcc-worker.mjs <job.json> [--out results.json]
//
// job.json shape:
// {
//   "problem": "A01A00001",            // label only — the worker never talks to the judge
//   "language": "cpp" | "python",
//   "source": "main.cpp",              // path to the source file
//   "cases": [{ "name": "1", "input": "3\n", "expected": "3\n" }],
//   "timeLimitMs": 1000,               // enforced per case by THIS worker, not the requester
//   "compare": "exact"                 // "exact" (line-trimmed) — the only mode for now
// }
//
// The job may contain code written by someone else. Running it is like running it
// in a terminal yourself: unsandboxed. Read the job before you run it. Exit code 0
// means every scored case passed; results.json carries the details for the PR.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { outputPreview } from "./worker-output.mjs";

import { runBounded } from "./worker-process.mjs";

const fail = (msg) => { console.error(`worker: ${msg}`); process.exit(2); };
const [argFile, option, destination, ...extras] = process.argv.slice(2);
if (!argFile || argFile === "--out" || extras.length || (option !== undefined && (option !== "--out" || !destination))) {
  fail("usage: node scripts/delcc-worker.mjs <job.json> [--out results.json]");
}
const outFile = destination ?? "results.json";
let job;
try {
  if (fs.statSync(argFile).size > 16 * 1024 * 1024) fail("job file exceeds 16 MiB");
  job = JSON.parse(fs.readFileSync(argFile, "utf8"));
}
catch (error) { fail(`cannot read job file: ${error.message}`); }
if (!job || typeof job !== "object" || Array.isArray(job)) fail("job.json is not an object");
if (job.language !== "cpp" && job.language !== "python") fail("language must be cpp or python (for now)");
if (!Array.isArray(job.cases) || !job.cases.length) fail("job.cases must be a non-empty array");
if (job.cases.some(c => !c || typeof c !== "object" || Array.isArray(c))) fail("each case must be an object");
if (job.compare != null && job.compare !== "exact") fail("only exact comparison is supported");
if (job.cases.length > 64) fail("job.cases is capped at 64");
for (const c of job.cases) {
  if (c.input != null && (typeof c.input !== "string" || Buffer.byteLength(c.input, "utf8") > 256 * 1024)) fail("case input must be text up to 256 KiB");
  if (c.expected != null && (typeof c.expected !== "string" || Buffer.byteLength(c.expected, "utf8") > 1024 * 1024)) fail("expected output must be text up to 1 MiB");
}
const srcFile = path.resolve(typeof job.source === "string" ? job.source : fail("job.source must be a path"));
if (!fs.existsSync(srcFile)) fail(`source not found: ${srcFile}`);
if (!fs.statSync(srcFile).isFile() || fs.statSync(srcFile).size > 1024 * 1024) fail("source must be a file up to 1 MiB");
const tl = Math.max(100, Math.min(60_000, Number(job.timeLimitMs) || 5000));
const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "delcc-worker-"));

const deadline = Date.now() + 120_000;
let cleanupFailed = false;
const run = async (cmd, args, input, timeoutMs) => {
  if (cleanupFailed) return { kind: "cleanup-error", stderr: "Previous process-tree cleanup did not confirm; case was not started." };
  const remaining = deadline - Date.now();
  if (remaining <= 0) return { kind: "batch-budget", stderr: "The 120 second batch budget is exhausted; case was not started." };
  const result = await runBounded(cmd, args, input, Math.min(timeoutMs, remaining), workDir);
  cleanupFailed ||= result.kind === "cleanup-error";
  return result;
};

const normalize = (s) => String(s ?? "").split(/\r?\n/).map(l => l.replace(/\s+$/g, "")).join("\n").replace(/\n+$/g, "");

const results = { problem: String(job.problem ?? ""), language: job.language, timeLimitMs: tl, toolchain: null, cases: [], startedAt: new Date().toISOString() };

try {
if (job.language === "cpp") {
  const compiler = process.env.CXX || "g++";
  // -static: the operator's machine must not need matching runtime DLLs — the
  // binary is self-contained (dynamic libstdc++ DLL mismatches crash at startup
  // on several MinGW distributions)
  const compile = await run(compiler, ["-O2", "-std=c++17", "-static", "-o", "job-bin", srcFile], "", 120_000);
  if (compile.kind !== "exit" || compile.code !== 0) {
    results.cases.push({ case: "compile", verdict: "CE", detail: outputPreview(compile.stderr || compile.detail || "", 4000, compile.stderrTruncated) });
  } else {
    results.toolchain = `${compiler} (local)`;
    for (const [i, c] of job.cases.entries()) {
      const t0 = Date.now();
      const r = await run(path.join(workDir, process.platform === "win32" ? "job-bin.exe" : "job-bin"), [], String(c.input ?? ""), tl);
      const ms = Date.now() - t0;
      if (r.kind === "timeout") { results.cases.push({ case: c.name ?? String(i + 1), verdict: "TLE", timeMs: ms }); continue; }
      if (r.kind !== "exit") { results.cases.push({ case: c.name ?? String(i + 1), verdict: "RUNERR", detail: r.stderr }); continue; }
      const expected = c.expected == null ? null : normalize(c.expected);
      const got = normalize(r.stdout);
      const verdict = r.code !== 0 ? `RTE(${r.code})` : r.stdoutTruncated || r.stderrTruncated ? "OLE" : expected == null ? "RAN" : got === expected ? "AC" : "WA";
      results.cases.push({ case: c.name ?? String(i + 1), verdict, timeMs: ms,
        output: outputPreview(got, 4000, r.stdoutTruncated), stderr: outputPreview(r.stderr, 2000, r.stderrTruncated),
        stdoutTruncated: r.stdoutTruncated, stderrTruncated: r.stderrTruncated });
    }
  }
} else {
  const interpreter = process.env.PYTHON || "python";
  results.toolchain = `${interpreter} (local)`;
  for (const [i, c] of job.cases.entries()) {
    const t0 = Date.now();
    const r = await run(interpreter, [srcFile], String(c.input ?? ""), tl);
    const ms = Date.now() - t0;
    if (r.kind === "timeout") { results.cases.push({ case: c.name ?? String(i + 1), verdict: "TLE", timeMs: ms }); continue; }
    if (r.kind !== "exit") { results.cases.push({ case: c.name ?? String(i + 1), verdict: "RUNERR", detail: r.stderr }); continue; }
    const expected = c.expected == null ? null : normalize(c.expected);
    const got = normalize(r.stdout);
    const verdict = r.code !== 0 ? `RTE(${r.code})` : r.stdoutTruncated || r.stderrTruncated ? "OLE" : expected == null ? "RAN" : got === expected ? "AC" : "WA";
    results.cases.push({ case: c.name ?? String(i + 1), verdict, timeMs: ms,
      output: outputPreview(got, 4000, r.stdoutTruncated), stderr: outputPreview(r.stderr, 2000, r.stderrTruncated),
      stdoutTruncated: r.stdoutTruncated, stderrTruncated: r.stderrTruncated });
  }
}

const unscored = results.cases.filter(c => c.verdict === "RAN").length;
const scored = results.cases.length - unscored;
const passed = results.cases.filter(c => c.verdict === "AC").length;
results.summary = results.cases[0].verdict === "CE" ? "compilation failed"
  : [scored && `${passed}/${scored} passed`, unscored && `${unscored} unscored`].filter(Boolean).join(", ");
fs.writeFileSync(path.resolve(outFile), JSON.stringify(results, null, 2) + "\n");
} finally { fs.rmSync(workDir, { recursive: true, force: true }); }
console.log(`worker: ${results.summary} — wrote ${path.resolve(outFile)}`);
process.exit(results.cases.every(c => c.verdict === "AC" || c.verdict === "RAN") ? 0 : 1);
