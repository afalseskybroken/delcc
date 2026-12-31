import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import ts from "typescript";

function harness(handler) {
  const calls = [];
  const timers = new Map();
  let timerId = 0;
  const exports = {};
  const source = ts.transpileModule(
    fs.readFileSync(new URL("../src/lib/app-updates.ts", import.meta.url), "utf8"),
    {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    },
  ).outputText;
  const context = {
    exports,
    require: () => ({
      shellInvoke: async () => async (command, args) => {
        calls.push({ command, args });
        return handler(command, args);
      },
    }),
    document: { hidden: false },
    window: {
      setInterval: (callback) => {
        timers.set(++timerId, callback);
        return timerId;
      },
      clearInterval: (id) => timers.delete(id),
    },
  };
  vm.runInNewContext(source, context);
  return { api: exports, calls, timers };
}
const disabled = () => ({ enabled: false, supported: true, phase: "off", version: null });
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

test("disabled boot reads local preference without checking the release feed", async () => {
  const h = harness(() => disabled());
  const stop = h.api.startAppUpdates();
  await settle();
  assert.deepEqual(
    h.calls.map((call) => call.command),
    ["app_update_status"],
  );
  assert.equal(h.timers.size, 1);
  stop();
  assert.equal(h.timers.size, 0);
});

test("opt-in starts a download and concurrent checks share one request", async () => {
  let resolveCheck;
  const h = harness((command, args) => {
    if (command === "app_update_configure")
      return { ...disabled(), enabled: args.enabled, phase: "idle" };
    if (command === "app_update_check")
      return new Promise((resolve) => {
        resolveCheck = resolve;
      });
    return disabled();
  });
  await h.api.configureAppUpdate(true);
  await settle();
  const a = h.api.checkAppUpdate();
  const b = h.api.checkAppUpdate();
  assert.equal(a, b);
  assert.equal(h.calls.filter((call) => call.command === "app_update_check").length, 1);
  resolveCheck({ ...disabled(), enabled: true, phase: "ready", version: "v0.3.64a-alpha" });
  await a;
});

test("a rejected preference save does not enable automatic updates", async () => {
  const h = harness((command) => {
    if (command === "app_update_configure") throw new Error("disk full");
    return disabled();
  });
  await h.api.readAppUpdate();
  await assert.rejects(h.api.configureAppUpdate(true));
  await h.api.checkAppUpdate();
  assert.equal(
    h.calls.some((call) => call.command === "app_update_check"),
    false,
  );
});

test("unsubscribed views receive no later status and invalid native data is rejected", async () => {
  const h = harness(() => ({ enabled: "true" }));
  let painted = 0;
  const stop = h.api.onAppUpdate(() => {
    painted++;
  });
  assert.equal(painted, 1);
  stop();
  await assert.rejects(h.api.readAppUpdate(), /Invalid update status/);
  assert.equal(painted, 1);
});

test("a delayed initial status cannot undo a later saved opt-in", async () => {
  let resolveRead;
  const h = harness((command, args) => {
    if (command === "app_update_status")
      return new Promise((resolve) => {
        resolveRead = resolve;
      });
    return { ...disabled(), enabled: args.enabled ?? true, phase: "idle" };
  });
  const initial = h.api.readAppUpdate();
  await settle();
  await h.api.configureAppUpdate(true);
  await settle();
  resolveRead(disabled());
  const result = await initial;
  assert.equal(result.enabled, true);
});

test("a delayed ready response cannot re-enable updates after opt-out", async () => {
  let resolveCheck;
  const h = harness((command, args) => {
    if (command === "app_update_check")
      return new Promise((resolve) => {
        resolveCheck = resolve;
      });
    return { ...disabled(), enabled: args.enabled, phase: args.enabled ? "idle" : "off" };
  });
  let latest;
  h.api.onAppUpdate((value) => {
    latest = value;
  });
  await h.api.configureAppUpdate(true);
  await settle();
  const active = h.api.checkAppUpdate();
  await h.api.configureAppUpdate(false);
  resolveCheck({ ...disabled(), enabled: true, phase: "ready", version: "v0.3.64a-alpha" });
  await active;
  assert.equal(latest.enabled, false);
  assert.equal(latest.phase, "off");
});

for (const phase of ["installFailed", "readOnly"]) {
  test(phase + " survives startup and the timer until manual retry", async () => {
    const h = harness((command) => ({
      ...disabled(),
      enabled: true,
      phase: command === "app_update_check" ? "current" : phase,
    }));
    const stop = h.api.startAppUpdates();
    await settle();
    for (const tick of h.timers.values()) tick();
    await settle();
    assert.deepEqual(
      h.calls.map((call) => call.command),
      ["app_update_status"],
    );
    let status;
    h.api.onAppUpdate((value) => {
      status = value;
    });
    assert.equal(status.phase, phase);
    await h.api.checkAppUpdate();
    assert.equal(status.phase, "current");
    stop();
  });
}
