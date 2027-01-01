import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { createOutputCapture } from "./worker-output.mjs";
import { quietChild } from "./test-process.mjs";

async function killTree(child) {
  if (!child.pid) return true;
  if (process.platform !== "win32") {
    try {
      process.kill(-child.pid, "SIGKILL");
      return true;
    } catch (error) {
      return error.code === "ESRCH";
    }
  }
  const taskkill = path.join(process.env.SystemRoot || "C:/Windows", "System32", "taskkill.exe");
  if (!path.isAbsolute(taskkill) || !fs.existsSync(taskkill)) return false;
  return new Promise((resolve) => {
    const killer = spawn(taskkill, ["/PID", String(child.pid), "/T", "/F"], {
      ...quietChild(),
      stdio: "ignore",
    });
    let done = false;
    const finish = (value) => {
      if (!done) {
        done = true;
        clearTimeout(timer);
        resolve(value);
      }
    };
    const timer = setTimeout(() => {
      killer.kill();
      finish(false);
    }, 5000);
    killer.on("error", () => finish(false));
    killer.on("close", (code) => finish(code === 0));
  });
}

// Timeout cleanup completes before another case can start. On Unix the process
// group is owned; on Windows taskkill handles a still-live parent and its tree.
// This is lifecycle cleanup for trusted code, not a hostile-code boundary.
export function runBounded(cmd, args, input, timeoutMs, cwd) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(cmd, args, {
        ...quietChild(),
        cwd,
        detached: process.platform !== "win32",
        stdio: ["pipe", "pipe", "pipe"],
      });
    } catch (error) {
      resolve({ kind: "spawn-error", stderr: String(error) });
      return;
    }
    const stdout = createOutputCapture(),
      stderr = createOutputCapture();
    let done = false,
      timingOut = false;
    const finish = (value) => {
      if (!done) {
        done = true;
        clearTimeout(timer);
        resolve(value);
      }
    };
    let closeResolve;
    const closed = new Promise((resolve) => {
      closeResolve = resolve;
    });
    child.once("close", () => closeResolve(true));
    const timer = setTimeout(async () => {
      timingOut = true;
      const cleaned = await killTree(child).catch(() => false);
      if (!cleaned) child.kill("SIGKILL");
      child.stdin.destroy();
      child.stdout.destroy();
      child.stderr.destroy();
      let grace;
      await Promise.race([
        closed,
        new Promise((resolve) => {
          grace = setTimeout(resolve, 1000);
        }),
      ]);
      clearTimeout(grace);
      finish(
        cleaned
          ? { kind: "timeout" }
          : {
              kind: "cleanup-error",
              stderr: "Process-tree cleanup did not confirm; remaining cases were not started.",
            },
      );
    }, timeoutMs);
    child.stdout.on("data", (bytes) => stdout.append(bytes));
    child.stderr.on("data", (bytes) => stderr.append(bytes));
    child.on("error", (error) => finish({ kind: "spawn-error", stderr: String(error) }));
    child.on("close", async (code) => {
      if (timingOut || done) return;
      if (process.platform !== "win32") await killTree(child).catch(() => false);
      const out = stdout.result(),
        err = stderr.result();
      finish({
        kind: "exit",
        code,
        stdout: out.text,
        stderr: err.text,
        stdoutTruncated: out.truncated,
        stderrTruncated: err.truncated,
      });
    });
    child.stdin.on("error", () => {});
    child.stdin.end(input ?? "");
  });
}
