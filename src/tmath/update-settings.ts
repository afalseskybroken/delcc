import {
  checkAppUpdate,
  configureAppUpdate,
  onAppUpdate,
  readAppUpdate,
  type AppUpdateStatus,
} from "../lib/app-updates";
import { t, type DictKey } from "../i18n";

export function mountUpdateSettings(root: HTMLElement): () => void {
  const toggle = root.querySelector<HTMLInputElement>("[data-auto-update]")!;
  const message = root.querySelector<HTMLElement>("[data-auto-update-status]")!;
  const check = root.querySelector<HTMLButtonElement>("[data-auto-update-check]")!;
  let disposed = false;
  let saving = false;
  let current: AppUpdateStatus;
  const paint = (value: AppUpdateStatus): void => {
    current = value;
    if (disposed) return;
    toggle.checked = value.enabled;
    toggle.disabled = saving || !value.supported;
    check.disabled = saving || !value.enabled || ["checking", "ready"].includes(value.phase);
    const key: DictKey = !value.supported ? "updates.unsupported" : `updates.${value.phase}`;
    message.textContent = t(key, { version: value.version ?? "" });
  };
  const unsubscribe = onAppUpdate(paint);
  toggle.onchange = async () => {
    saving = true;
    toggle.disabled = true;
    check.disabled = true;
    try {
      await configureAppUpdate(toggle.checked);
    } catch (error) {
      if (!disposed) {
        if (String(error) === "update-change-declined") paint(current);
        else message.textContent = t("updates.saveFailed");
      }
    } finally {
      saving = false;
      if (!disposed) {
        toggle.checked = current.enabled;
        toggle.disabled = !current.supported;
        check.disabled = !current.enabled || ["checking", "ready"].includes(current.phase);
      }
    }
  };
  check.onclick = () => {
    void checkAppUpdate();
  };
  void readAppUpdate().catch(() => {
    if (!disposed) message.textContent = t("updates.error");
  });
  return () => {
    disposed = true;
    unsubscribe();
    toggle.onchange = null;
    check.onclick = null;
  };
}
