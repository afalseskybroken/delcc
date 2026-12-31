import { t } from "../i18n";

export function manualMedia(): boolean {
  return document.documentElement.hasAttribute("data-manual-media");
}

// Consume sanitized markup in an inert template. Even CSP-allowed hosts must
// not receive a request just because a src was briefly in the live document.
export function mountInertMedia(host: HTMLElement, sanitizedHtml: string): void {
  const template = document.createElement("template");
  template.innerHTML = sanitizedHtml;
  for (const media of template.content.querySelectorAll("img,iframe")) {
    const source = media.getAttribute("src") ?? "";
    media.removeAttribute("src");
    media.setAttribute("data-image-src", source);
  }
  host.replaceChildren(template.content);
}

export function loadMedia(element: HTMLElement, source: string, load: () => void): void {
  if (!manualMedia()) return load();
  const button = document.createElement("button");
  button.type = "button";
  button.className = "tm-button tm-load-media";
  button.textContent = t("media.load", { host: new URL(source).host });
  const alt = element.getAttribute("alt");
  if (alt) button.append(": ", alt);
  // Keep the load action separate from the destination of a linked image.
  const original = element.closest("a") ?? element;
  original.replaceWith(button);
  button.addEventListener(
    "click",
    (event) => {
      event.stopPropagation();
      if (!button.isConnected) return;
      button.replaceWith(original);
      load();
    },
    { once: true },
  );
}
