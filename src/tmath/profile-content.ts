import { loadMedia, mountInertMedia } from "./remote-media";
import DOMPurify from "dompurify";
import { fetchAsset } from "../lib/transport";
import { logError, logInfo } from "../lib/applog";

// Register once: DOMPurify hooks are shared across profile renders.
const purify = DOMPurify;
purify.addHook("uponSanitizeElement", (node, data) => {
  if (data.tagName === "iframe" && node instanceof Element) {
    const src = node.getAttribute("src") ?? "";
    if (!/^https:\/\/(www\.)?(youtube|youtube-nocookie)\.com\/embed\/[A-Za-z0-9_-]+/.test(src))
      node.remove();
  }
});
export const sanitizeAbout = (html: string): string => {
  try {
    return String(
      purify.sanitize(html, {
        // pass #83: img restored (He: isolate, don't cripple) — remote srcs are swapped
        // for shell-fetched data: URLs by mountAbout; a failed fetch degrades to a link
        ALLOWED_TAGS: [
          "p",
          "br",
          "strong",
          "em",
          "b",
          "i",
          "u",
          "ul",
          "ol",
          "li",
          "blockquote",
          "code",
          "pre",
          "a",
          "img",
          "iframe",
          "span",
          "div",
          "center",
          "h1",
          "h2",
          "h3",
          "h4",
          "h5",
          "h6",
          "table",
          "thead",
          "tbody",
          "tr",
          "td",
          "th",
          "font",
          "small",
          "sub",
          "sup",
          "hr",
        ],
        ALLOWED_ATTR: [
          "href",
          "src",
          "alt",
          "title",
          "target",
          "rel",
          "class",
          "loading",
          "allowfullscreen",
          "width",
          "height",
          "color",
          "align",
          "colspan",
          "rowspan",
        ],
        ALLOW_DATA_ATTR: false,
      }),
    );
  } catch (e) {
    logError(
      `sanitizeAbout: sanitizer failed — rendering empty (${e instanceof Error ? e.message : String(e)})`,
    );
    return "";
  }
};
// Remote images use the capped shell bridge. Frames only receive a URL after
// the YouTube allowlist and any per-item load decision.
const assetCache = new Map<string, string>();
const IMAGE_CAP = 8;
// pass #141 (wave-8 W8-L03): the cache used to be COUNT-capped only — sixty near-2 MiB
// data URLs could pin ~160 MiB of characters before anything evicted. Byte-budgeted now
// (~24 MiB of data-URL text, the encoded ≈4/3 of the image bytes), oldest evicted first,
// overwrites accounted. pass #143 (self-sweep F1): hits refresh recency (LRU), so the
// eviction order tracks actual use, not insertion order.
const IMAGE_CACHE_BYTES = 24 * 1024 * 1024;
let assetCacheBytes = 0;
const cacheAsset = (src: string, du: string): void => {
  assetCacheBytes -= assetCache.get(src)?.length ?? 0;
  assetCache.set(src, du);
  assetCacheBytes += du.length;
  while (assetCache.size > 60 || assetCacheBytes > IMAGE_CACHE_BYTES) {
    const oldest = assetCache.keys().next().value as string | undefined;
    if (oldest === undefined) break;
    assetCacheBytes -= assetCache.get(oldest)!.length;
    assetCache.delete(oldest);
  }
};
function fallback(img: HTMLImageElement, src: string) {
  const a = document.createElement("a");
  a.href = src;
  a.textContent = img.alt || src;
  a.rel = "noreferrer noopener";
  a.target = "_blank";
  (img.closest("a") ?? img).replaceWith(a);
}

export function mountAbout(root: HTMLElement, html: string): void {
  mountInertMedia(root, sanitizeAbout(html));
  for (const frame of root.querySelectorAll("iframe")) {
    const source = frame.dataset.imageSrc ?? "";
    frame.removeAttribute("data-image-src");
    if (!URL.canParse(source)) {
      frame.remove();
      continue;
    }
    loadMedia(frame, source, () => {
      frame.src = source;
    });
  }
  const images = [...root.querySelectorAll("img")];
  if (images.length > IMAGE_CAP) logInfo("about images: overflow rendered as links");
  for (const [index, img] of images.entries()) {
    const src = img.dataset.imageSrc ?? "";
    img.removeAttribute("data-image-src");
    if (!/^https?:\/\//i.test(src) || !URL.canParse(src)) {
      img.replaceWith(img.alt);
      continue;
    }
    if (index >= IMAGE_CAP || !/^https:\/\//i.test(src)) {
      fallback(img, src);
      continue;
    }
    loadMedia(img, src, () => loadImage(img, src));
  }
}

function loadImage(img: HTMLImageElement, src: string): void {
  if (assetCache.has(src)) {
    // pass #143 (self-sweep F1): LRU, not FIFO — a cache HIT refreshes recency
    // (delete + re-set moves the entry to the eviction tail), so a hot image
    // survives while stale ones go first.
    const du = assetCache.get(src)!;
    assetCache.delete(src);
    assetCache.set(src, du);
    img.src = du;
    return;
  }
  img.classList.add("tm-about-img-pending");
  img.alt = img.alt || "image";
  void fetchAsset(src).then((du) => {
    if (!du) return fallback(img, src);
    cacheAsset(src, du);
    if (!img.isConnected) return;
    img.src = du;
    img.classList.remove("tm-about-img-pending");
  });
}
