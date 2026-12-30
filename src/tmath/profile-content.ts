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
        // for shell-fetched data: URLs by wireAboutImages; a failed fetch degrades to a link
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
      }),
    );
  } catch (e) {
    logError(
      `sanitizeAbout: sanitizer failed — rendering empty (${e instanceof Error ? e.message : String(e)})`,
    );
    return "";
  }
};
// pass #83: About images are fetched by the SHELL (asset_fetch: https-only, public hosts
// per redirect hop, image-only, 2 MiB, no credentials — see main.rs) and swapped in as
// data: URLs, so the webview CSP stays pinned and no third party is contacted by the
// page itself. Memory cache, FIFO-capped; max 8 remote images per pane.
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
export const wireAboutImages = (root: HTMLElement): void => {
  const all = [...root.querySelectorAll("img")];
  // pass #96 (adjudication finding): images beyond the cap used to keep their remote src
  // and break silently under the pinned CSP (img-src has no such hosts). Honesty doctrine:
  // degrade them to links, the same path a failed fetch takes, and say so in the log.
  const overflow = all.slice(IMAGE_CAP);
  for (const img of overflow) {
    const src = img.getAttribute("src") ?? "";
    if (!/^https?:\/\//i.test(src)) continue;
    const a = document.createElement("a");
    a.href = src;
    a.textContent = src;
    a.rel = "noreferrer noopener";
    a.target = "_blank";
    img.replaceWith(a);
  }
  if (overflow.length)
    logInfo(`about images: ${overflow.length} beyond the ${IMAGE_CAP}-image cap rendered as links`);
  for (const img of all.slice(0, IMAGE_CAP)) {
    const src = img.getAttribute("src") ?? "";
    if (!/^https:\/\//i.test(src)) continue;
    if (assetCache.has(src)) {
      // pass #143 (self-sweep F1): LRU, not FIFO — a cache HIT refreshes recency
      // (delete + re-set moves the entry to the eviction tail), so a hot image
      // survives while stale ones go first.
      const du = assetCache.get(src)!;
      assetCache.delete(src);
      assetCache.set(src, du);
      img.src = du;
      continue;
    }
    img.removeAttribute("src");
    img.classList.add("tm-about-img-pending");
    img.alt = img.alt || "image";
    void fetchAsset(src).then((du) => {
      if (!du) {
        const a = document.createElement("a");
        a.href = src;
        a.textContent = src;
        a.rel = "noreferrer noopener";
        a.target = "_blank";
        img.replaceWith(a);
        return;
      }
      cacheAsset(src, du);
      if (!img.isConnected) return;
      img.src = du;
      img.classList.remove("tm-about-img-pending");
    });
  }
};
