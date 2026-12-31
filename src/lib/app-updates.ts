import { shellInvoke } from "./transport";

const phases = [
  "off",
  "idle",
  "checking",
  "ready",
  "current",
  "error",
  "installFailed",
  "readOnly",
] as const;
export type UpdatePhase = (typeof phases)[number];
export interface AppUpdateStatus {
  enabled: boolean;
  supported: boolean;
  phase: UpdatePhase;
  version: string | null;
}

let status: AppUpdateStatus = { enabled: false, supported: false, phase: "off", version: null };
const listeners = new Set<(value: AppUpdateStatus) => void>();
let checking: Promise<void> | null = null;
let configuration = 0;
let generation = 0;

function publish(value: unknown): AppUpdateStatus {
  if (!value || typeof value !== "object") throw new Error("Invalid update status");
  const next = value as Partial<AppUpdateStatus>;
  if (
    typeof next.enabled !== "boolean" ||
    typeof next.supported !== "boolean" ||
    !next.phase ||
    !phases.includes(next.phase) ||
    (next.version !== null && typeof next.version !== "string")
  )
    throw new Error("Invalid update status");
  status = {
    enabled: next.enabled,
    supported: next.supported,
    phase: next.phase,
    version: next.version,
  };
  generation++;
  listeners.forEach((listener) => listener({ ...status }));
  return { ...status };
}

export function onAppUpdate(listener: (value: AppUpdateStatus) => void): () => void {
  listeners.add(listener);
  listener({ ...status });
  return () => {
    listeners.delete(listener);
  };
}

export async function readAppUpdate(): Promise<AppUpdateStatus> {
  const started = generation;
  const invoke = await shellInvoke();
  if (invoke) {
    const value = await invoke("app_update_status", {});
    if (started === generation) return publish(value);
  }
  return { ...status };
}

export async function configureAppUpdate(enabled: boolean): Promise<void> {
  const invoke = await shellInvoke();
  if (!invoke) throw new Error("Automatic updates require the desktop app");
  const value = await invoke("app_update_configure", { enabled });
  configuration++;
  publish(value);
  if (enabled) void (checking ?? Promise.resolve()).then(() => checkAppUpdate());
}

export function checkAppUpdate(): Promise<void> {
  if (checking) return checking;
  if (status.phase === "ready") return Promise.resolve();
  const started = configuration;
  checking = (async () => {
    const invoke = await shellInvoke();
    if (!invoke || !status.enabled || started !== configuration) return;
    publish({ ...status, phase: "checking" });
    try {
      const value = await invoke("app_update_check", {});
      if (started === configuration) publish(value);
    } catch {
      if (started !== configuration) return;
      await readAppUpdate().catch(() =>
        publish({ ...status, phase: status.enabled ? "error" : "off" }),
      );
    }
  })().finally(() => {
    checking = null;
  });
  return checking;
}

export function startAppUpdates(): () => void {
  let stopped = false;
  // Leave an incomplete install visible until the user explicitly retries.
  const automaticCheck = () => {
    if (!stopped && status.enabled && !["installFailed", "readOnly"].includes(status.phase))
      void checkAppUpdate();
  };
  void readAppUpdate()
    .then(automaticCheck)
    .catch(() => {});
  const timer = window.setInterval(
    () => {
      if (!document.hidden) automaticCheck();
    },
    6 * 60 * 60 * 1000,
  );
  return () => {
    stopped = true;
    window.clearInterval(timer);
  };
}
