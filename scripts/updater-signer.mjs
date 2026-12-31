// Isolated signer: fetch one locked native CLI package without lifecycle scripts.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const signerDir = path.join(process.env.RUNNER_TEMP ?? root, "delcc-updater-signer");
const bindingName = "cli.linux-x64-gnu.node";
const bindingPath = path.join(signerDir, "package", bindingName);
const lock = JSON.parse(fs.readFileSync(path.join(root, "package-lock.json"), "utf8"));
const pinned = lock.packages["node_modules/@tauri-apps/cli-linux-x64-gnu"];
const manifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

if (process.platform !== "linux" || process.arch !== "x64") throw Error("hosted signing requires Linux x64");
if (process.argv[2] === "prepare") {
  const expectedUrl = "https://registry.npmjs.org/@tauri-apps/cli-linux-x64-gnu/-/cli-linux-x64-gnu-" + pinned.version + ".tgz";
  if (pinned.resolved !== expectedUrl || !/^sha512-[A-Za-z0-9+/]+={0,2}$/.test(pinned.integrity)) throw Error("invalid signer lock entry");
  if (pinned.version !== lock.packages["node_modules/@tauri-apps/cli"].version) throw Error("signer versions disagree");
  const response = await fetch(expectedUrl, { redirect: "error", signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw Error("could not download locked signer");
  const parts = [];
  let size = 0;
  for await (const part of response.body) {
    size += part.length;
    if (size > 32 * 1024 * 1024) throw Error("signer download exceeds bound");
    parts.push(part);
  }
  const bytes = Buffer.concat(parts);
  if ("sha512-" + createHash("sha512").update(bytes).digest("base64") !== pinned.integrity) throw Error("signer integrity mismatch");
  fs.mkdirSync(signerDir, { recursive: true });
  const archive = path.join(signerDir, "signer.tgz");
  fs.writeFileSync(archive, bytes, { flag: "wx" });
  execFileSync("tar", ["-xzf", archive, "-C", signerDir, "package/" + bindingName], { stdio: "inherit" });
  fs.unlinkSync(archive);
  if (!fs.lstatSync(bindingPath).isFile()) throw Error("signer binding missing");
  console.log("Prepared locked Tauri signer " + pinned.version);
} else if (process.argv[2] === "sign") {
  if (!process.env.TAURI_SIGNING_PRIVATE_KEY) throw Error("updater signing key is not configured");
  if (process.env.GITHUB_REF !== "refs/heads/main") throw Error("only main may be signed");
  const out = path.join(root, "out");
  const evidence = JSON.parse(fs.readFileSync(path.join(out, "build-evidence.json"), "utf8"));
  const binary = path.join(out, "delcc.exe");
  const info = fs.lstatSync(binary);
  if (!info.isFile() || info.isSymbolicLink() || info.size > 64 * 1024 * 1024) throw Error("invalid update artifact");
  const bytes = fs.readFileSync(binary);
  const artifact = evidence.artifacts.filter(value => value.path === "out/delcc.exe");
  if (evidence.source.commit !== process.env.GITHUB_SHA || artifact.length !== 1 ||
      createHash("sha256").update(bytes).digest("hex") !== artifact[0].sha256 ||
      !bytes.subarray(0, 2).equals(Buffer.from("MZ"))) throw Error("build inputs disagree");
  const signature = binary + ".sig";
  if (fs.existsSync(signature)) throw Error("unexpected preexisting signature");
  const binding = createRequire(import.meta.url)(bindingPath);
  await new Promise((resolve, reject) => binding.run(
    ["signer", "sign", "--app-version", manifest.version, binary],
    "delcc update signer",
    (error, result) => error ? reject(error) : resolve(result),
  ));
  if (!fs.statSync(signature).size) throw Error("signer produced no signature");
} else throw Error("expected prepare or sign");
