// Check recorded bytes and notice delivery; historical authorship remains unproved.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

export function checkFontProvenance(root, checkDist = false) {
  const read = (name) => JSON.parse(fs.readFileSync(path.join(root, name), "utf8"));
  const inventory = read("docs/font-provenance.json");
  if (
    inventory.schema_version !== 1 ||
    !Array.isArray(inventory.fonts) ||
    !inventory.fonts.length ||
    !Array.isArray(inventory.existing_excalidraw_notices) ||
    !inventory.existing_excalidraw_notices.length ||
    !inventory.restored_notice
  ) {
    throw new Error("Incomplete font provenance inventory");
  }
  const entries = [
    ...inventory.fonts,
    inventory.restored_notice,
    ...inventory.existing_excalidraw_notices,
  ];
  const names = new Set();
  for (const entry of entries) {
    if (
      !entry ||
      typeof entry.path !== "string" ||
      !/^public\/(?:age|excalidraw\/fonts)\/[A-Za-z0-9_./-]+$/.test(entry.path) ||
      entry.path.split("/").some((part) => part === "." || part === ".." || !part) ||
      names.has(entry.path) ||
      !Number.isSafeInteger(entry.bytes) ||
      entry.bytes <= 0 ||
      typeof entry.sha256 !== "string" ||
      !/^[a-f0-9]{64}$/.test(entry.sha256)
    ) {
      throw new Error("Invalid or duplicate font/notice inventory entry");
    }
    names.add(entry.path);
    const locations = [entry.path];
    if (checkDist) locations.push("dist/" + entry.path.slice("public/".length));
    for (const location of locations) {
      const bytes = fs.readFileSync(path.join(root, location));
      if (
        bytes.length !== entry.bytes ||
        createHash("sha256").update(bytes).digest("hex") !== entry.sha256
      ) {
        throw new Error("Font/notice bytes differ from recorded evidence: " + location);
      }
    }
  }
  const notices = new Set(
    [inventory.restored_notice, ...inventory.existing_excalidraw_notices].map(
      (notice) => notice.path,
    ),
  );
  for (const font of inventory.fonts) {
    if (!notices.has(font.adjacent_notice))
      throw new Error("Unrecorded adjacent font notice: " + font.path);
  }
  const archive = inventory.locked_excalidraw_archive;
  const locked = read("package-lock.json").packages?.["node_modules/@excalidraw/excalidraw"];
  if (
    !archive ||
    archive.package !== "@excalidraw/excalidraw" ||
    !locked ||
    typeof archive.version !== "string" ||
    archive.version !== locked.version ||
    typeof archive.integrity !== "string" ||
    !archive.integrity.startsWith("sha512-") ||
    archive.integrity !== locked.integrity ||
    typeof archive.url !== "string" ||
    archive.url !== locked.resolved
  ) {
    throw new Error("Recorded Excalidraw archive differs from the dependency lock");
  }
  return entries.length;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    if (args.length > 1 || (args.length === 1 && args[0] !== "--dist"))
      throw new Error("Only --dist is supported");
    const count = checkFontProvenance(
      fileURLToPath(new URL("../", import.meta.url)),
      args[0] === "--dist",
    );
    console.log(
      `font evidence: ${count} recorded files and locked archive identity match${args.length ? " in source and dist" : " in source"}; historical chains remain open`,
    );
  } catch (error) {
    console.error("font evidence refused: " + error.message);
    process.exitCode = 1;
  }
}
