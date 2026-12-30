import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { quietChild } from "./test-process.mjs";
import { fileURLToPath } from "node:url";

export function hashFile(file) {
  const entry = fs.lstatSync(file);
  if (!entry.isFile() || entry.isSymbolicLink()) throw new Error(`not a regular file: ${file}`);
  const hash = createHash("sha256"), buffer = Buffer.alloc(1024 * 1024);
  const fd = fs.openSync(file, "r");
  let bytes = 0;
  try {
    // Windows filesystems can report different path and handle identity fields.
    // The opened handle is authoritative for hashing on that platform.
    const info = fs.fstatSync(fd);
    const pathIdentityChanged = process.platform !== "win32" &&
      (info.ino !== entry.ino || info.dev !== entry.dev);
    if (!info.isFile() || info.size !== entry.size || pathIdentityChanged) {
      throw new Error(`file changed while hashing: ${file}`);
    }
    for (;;) {
      const n = fs.readSync(fd, buffer, 0, buffer.length, null);
      if (!n) break;
      hash.update(buffer.subarray(0, n)); bytes += n;
    }
    const after = fs.fstatSync(fd);
    if (bytes !== info.size || after.size !== info.size || after.mtimeMs !== info.mtimeMs || after.ino !== info.ino || after.dev !== info.dev) {
      throw new Error(`file changed while hashing: ${file}`);
    }
  } finally { fs.closeSync(fd); }
  return { bytes, sha256: hash.digest("hex") };
}

export function validateChecks(value) {
  if (!Array.isArray(value) || value.length === 0 || value.some(x => !x || typeof x.command !== "string" || !x.command.trim() || x.exitCode !== 0)) {
    throw new Error("checks must record actual successful commands and zero exit codes");
  }
  return value.map(({ command, exitCode }) => ({ command, exitCode }));
}

export function writeBuildEvidence(root, output, artifacts, checksFile, toolchainFile) {
  const git = (...args) => execFileSync("git", ["-c", "safe.directory=" + root, ...args], {
    ...quietChild(), cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
  }).replace(/\r?\n$/, "");
  // Git otherwise walks up from an ordinary subdirectory and lists just that subtree.
  if (git("rev-parse", "--show-prefix")) throw new Error("build evidence requires the checkout root");
  // Inspect tracked worktree and index separately. A fresh CI checkout supplies source;
  // untracked build output is not misrepresented as part of the committed source.
  git("diff", "--exit-code", "--quiet");
  git("diff", "--cached", "--exit-code", "--quiet");
  const commit = git("rev-parse", "HEAD"), tree = git("rev-parse", `${commit}^{tree}`);
  if (!/^[0-9a-f]{40}$/.test(commit) || !/^[0-9a-f]{40}$/.test(tree)) throw new Error("invalid Git object identity");
  if (process.env.GITHUB_SHA && process.env.GITHUB_SHA !== commit) throw new Error("checkout differs from workflow source SHA");
  const files = git("ls-files", "-z").split("\0").filter(Boolean).sort();
  if (!files.length) throw new Error("build evidence requires tracked files");
  const source = files.map(name => ({ path: name.replaceAll("\\", "/"), ...hashFile(path.join(root, name)) }));
  if (!Array.isArray(artifacts) || artifacts.length === 0) throw new Error("provide at least one built artifact");
  const products = artifacts.map(name => ({ path: path.relative(root, path.resolve(root, name)).replaceAll("\\", "/"), ...hashFile(path.resolve(root, name)) }));
  const checks = validateChecks(JSON.parse(fs.readFileSync(checksFile, "utf8").replace(/^\uFEFF/, "")));
  const toolchain = { path: path.relative(root, toolchainFile).replaceAll("\\", "/"), ...hashFile(toolchainFile) };
  // Recheck tracked source after reads; this is a local build record, not a signed
  // attestation or an assertion that a separately downloaded binary shares source.
  git("diff", "--exit-code", "--quiet"); git("diff", "--cached", "--exit-code", "--quiet");
  if (git("rev-parse", "HEAD") !== commit) throw new Error("checkout changed while recording evidence");
  const record = {
    schemaVersion: 1, kind: "unsigned-local-build-evidence", createdAt: new Date().toISOString(),
    source: { commit, tree, trackedWorktreeClean: true, trackedFiles: source },
    build: { platform: process.platform, architecture: process.arch, node: process.versions.node, layout: process.env.DELCC_LAYOUT ?? "tmath", featureSelection: "Cargo default features (manual workflow)" },
    workflow: { repository: process.env.GITHUB_REPOSITORY ?? null, runId: process.env.GITHUB_RUN_ID ?? null, runAttempt: process.env.GITHUB_RUN_ATTEMPT ?? null },
    checks, toolchain, artifacts: products,
    limits: ["Unsigned; does not authenticate a publisher.", "Not an independent reproducible-build result.", "Only recorded commands and this job's tracked checkout/artifacts are covered.", "Dependencies are identified by committed locks; this is not an advisory clearance."],
  };
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, JSON.stringify(record, null, 2) + "\n", { flag: "wx" });
  return { commit, trackedFiles: source.length, artifacts: products.length, output };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const root = fileURLToPath(new URL("../", import.meta.url));
    const [output, checks, toolchain, ...artifacts] = process.argv.slice(2);
    if (!output || !checks || !toolchain || !artifacts.length) throw new Error("usage: node scripts/write-build-evidence.mjs OUTPUT CHECKS_JSON TOOLCHAIN_TXT ARTIFACT...");
    console.log(JSON.stringify(writeBuildEvidence(root, path.resolve(output), artifacts, path.resolve(checks), path.resolve(toolchain))));
  } catch (error) { console.error(`build evidence refused: ${error.message}`); process.exitCode = 1; }
}
