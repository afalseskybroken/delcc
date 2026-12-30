import { shellInvoke } from "../lib/transport";
import { t } from "../i18n";

export function wireProfileLinks(root: HTMLElement): () => void {
  let dialog: HTMLDialogElement | null = null;
  const close = (): void => {
    dialog?.remove();
    dialog = null;
  };
  const click = (event: MouseEvent): void => {
    const link =
      event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
    if (!link || !root.contains(link)) return;
    event.preventDefault();
    event.stopPropagation();
    close();
    const url = link.getAttribute("href") ?? "";
    const panel = document.createElement("dialog");
    dialog = panel;
    panel.className = "tm-card tm-card-body tm-link-dialog";
    const title = document.createElement("h2");
    title.textContent = t("profile.linkTitle");
    const hint = document.createElement("p");
    hint.textContent = t("profile.linkHint");
    const destination = document.createElement("input");
    destination.type = "text";
    destination.readOnly = true;
    destination.value = url;
    destination.setAttribute("aria-label", t("profile.linkTitle"));
    destination.style.width = "100%";
    const result = document.createElement("p");
    result.setAttribute("role", "status");
    const actions = document.createElement("div");
    actions.className = "tm-toolbar";
    const open = document.createElement("button");
    open.type = "button";
    open.className = "tm-button primary";
    open.textContent = t("profile.openLink");
    open.disabled = !url.startsWith("https://");
    open.onclick = async () => {
      open.disabled = true;
      try {
        const invoke = await shellInvoke();
        if (!panel.isConnected) return;
        if (invoke) await invoke("open_profile_url", { url });
        else window.open(url, "_blank", "noopener,noreferrer");
        if (dialog === panel) close();
      } catch {
        if (panel.isConnected) {
          result.textContent = t("common.error");
          open.disabled = false;
        }
      }
    };
    const copy = document.createElement("button");
    copy.type = "button";
    copy.className = "tm-button";
    copy.textContent = t("profile.copyLink");
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(url);
        if (panel.isConnected) result.textContent = t("common.copied");
      } catch {
        destination.focus();
        destination.select();
      }
    };
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "tm-button";
    cancel.textContent = t("tools.close");
    cancel.onclick = close;
    panel.oncancel = () => {
      if (dialog === panel) close();
    };
    actions.append(open, copy, cancel);
    panel.append(title, hint, destination, result, actions);
    document.body.append(panel);
    panel.showModal();
    destination.focus();
  };
  root.addEventListener("click", click);
  return () => {
    root.removeEventListener("click", click);
    close();
  };
}
