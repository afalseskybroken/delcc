import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

// A unique file under the Vite root is served normally without overwriting user files.
export function createProbeHarness(root, html) {
  const name = `probe-harness-${randomUUID()}.html`;
  const file = path.join(root, name);
  const fd = fs.openSync(file, "wx");
  try { fs.writeFileSync(fd, html); } finally { fs.closeSync(fd); }
  const owner = fs.lstatSync(file);
  let removed = false;
  return {
    name,
    remove() {
      if (removed) return;
      try {
        const current = fs.lstatSync(file);
        if (!current.isFile() || current.dev !== owner.dev || current.ino !== owner.ino) {
          throw new Error("probe harness was replaced; refusing to delete it");
        }
        fs.unlinkSync(file);
        removed = true;
      } catch (error) {
        if (error.code === "ENOENT") { removed = true; return; }
        throw error;
      }
    },
  };
}
