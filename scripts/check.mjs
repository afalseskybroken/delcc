// Run the local gate battery sequentially and preserve every child exit status.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { quietChild } from "./test-process.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const options = new Set(process.argv.slice(2));
if ([...options].some((option) => option !== "--native"))
  throw new Error("Only --native is supported");
const npm = process.env.npm_execpath;
if (!npm || !fs.existsSync(npm))
  throw new Error("Run through npm run check or npm run check:native");
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
function run(program, args, cwd = root) {
  console.log("CHECK " + [program, ...args].join(" "));
  const result = spawnSync(program, args, { ...quietChild(), cwd, stdio: "inherit" });
  if (result.error || result.status !== 0) {
    if (result.error) console.error(result.error.message);
    throw Object.assign(new Error("Gate failed"), { exitCode: result.status || 1 });
  }
}
const node = (...args) => run(process.execPath, args);
try {
  node("scripts/check-runtime.mjs");
  node("node_modules/typescript/bin/tsc", "--noEmit");
  node("node_modules/eslint/bin/eslint.js", "src", "--max-warnings=0");
  node(
    "node_modules/prettier/bin/prettier.cjs",
    ...pkg.scripts["format:check"].split(/\s+/).slice(1),
  );
  const rustfmt = pkg.scripts["format:rust:check"].split(/\s+/);
  run(rustfmt[0], rustfmt.slice(1));
  node("--test", "scripts/test-app-updates.mjs");
  for (const file of ["lint-i18n", "lint-versions"]) node("scripts/" + file + ".mjs");
  node("scripts/check-font-provenance.mjs");
  for (const file of [
    "scripts/test-tmath-md.mjs",
    "tools/verify-session-integrity.mjs",
    "scripts/test-audit-shared.mjs",
    "scripts/test-audit-frontend.mjs",
  ])
    node("--experimental-vm-modules", file);
  for (const file of ["security-markup.test", "test-audit-infra"])
    node("--test", "scripts/" + file + ".mjs");
  for (const file of ["test-legacy-ui", "test-settings-ui", "test-audit-frontend-graph"])
    node("scripts/" + file + ".mjs");
  node("node_modules/vite/bin/vite.js", "build");
  node("scripts/test-dist-closure.mjs");
  node("scripts/check-font-provenance.mjs", "--dist");
  for (const file of [
    "test-tmath-statement",
    "test-profile-ui",
    "test-tmath-editor",
    "test-tmath-boot",
    "test-audit-workspace",
    "test-tmath-tools",
    "test-audit-mermaid",
  ])
    node("scripts/" + file + ".mjs");
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "delcc-check-"));
  try {
    const report = path.join(scratch, "npm-audit.json");
    const audit = spawnSync(
      process.execPath,
      [npm, "audit", "--omit=dev", "--audit-level=high", "--json"],
      { ...quietChild(), cwd: root, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 },
    );
    if (audit.error || audit.signal) throw new Error("npm audit did not complete");
    fs.writeFileSync(report, audit.stdout || "");
    node("scripts/check-advisory-policy.mjs", report, String(audit.status ?? 1));
  } finally {
    fs.rmSync(scratch, { recursive: true, force: true });
  }
  node(npm, "audit", "--audit-level=critical");
  if (options.has("--native")) {
    const native = path.join(root, "src-tauri");
    run("cargo", ["audit", "--file", "src-tauri/Cargo.lock"]);
    for (const command of ["build", "test"]) run("cargo", [command, "--locked"], native);
    run("cargo", ["clippy", "--locked", "--all-targets", "--", "-D", "warnings"], native);
  }
  console.log(
    "Local gate battery passed. Toolchain/platform matrices and opt-in native smokes remain separate CI gates.",
  );
} catch (error) {
  console.error(error.message);
  process.exitCode = error.exitCode || 1;
}
