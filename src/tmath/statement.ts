import DOMPurify from "dompurify";
import katex from "katex";
import "katex/dist/katex.min.css";
// Monaco 0.47.0 already ships this MIT-licensed Markdown parser. Keep the
// dependency local and pinned with Monaco; its internal module has no .d.ts.
// @ts-expect-error Monaco's bundled marked module has no declaration file.
import { parse } from "monaco-editor/esm/vs/base/common/marked/marked.js";
import { t } from "../i18n";
import { fetchAsset } from "../lib/transport";
import "./statement.css";

export interface StatementSample { input: string; output: string }
export interface StatementOptions { rawMath?: boolean; onRunSample?: (sample: StatementSample) => void }
export interface StatementResult { samples: StatementSample[]; dispose: () => void }

interface Formula { raw: string; tex: string; display: boolean }
const MATH_SIZE_LIMIT = 200_000;
const MATH_COUNT_LIMIT = 500;
// pass #142 (wave-8 W8-12): the hard parse bound. The full markdown parse used to run
// on ANY statement the judge shipped (the shell caps bodies at 8 MiB — far more than a
// synchronous main-thread parse should ever touch). Beyond STATEMENT_PARSE_CAP the tail
// is cut and a visible notice says so; the math limiting below stays as-is.
const STATEMENT_PARSE_CAP = 1_000_000;
const MATH_EXPRESSION_LIMIT = 8_000;
const MATH_LOOKAHEAD_LIMIT = 32_000;
const STATEMENT_IMAGE_CAP = 8;
const STATEMENT_ASSET_BASE = "https://oj.tmathcoding.vn";
const SAMPLE_CLASSES = new Set([
  "tmath-samples", "tmath-sample", "tmath-sample-input", "tmath-sample-output",
]);
const activeRenders = new WeakMap<HTMLElement, () => void>();
let sequence = 0;

function resolveStatementImage(source: string): string | null {
  const value = source.trim();
  if (!value) return null;
  if (/^data:image\//i.test(value)) return value;
  try {
    const url = new URL(value, STATEMENT_ASSET_BASE);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

function escapedAt(source: string, offset: number): boolean {
  let backslashes = 0;
  while (offset > 0 && source[--offset] === "\\") backslashes++;
  return backslashes % 2 === 1;
}

/** Preserve TeX before Markdown can consume backslashes, underscores or '<'.
 * Code fences, code spans, raw HTML code and HTML attributes are kept verbatim.
 * Placeholders contain no Markdown syntax and are restored only as DOM nodes.
 */
function protectMath(source: string): { markdown: string; prefix: string; formulas: Formula[] } {
  let prefix = `TMATHMATH${++sequence}TOKEN`;
  while (source.includes(prefix)) prefix += "X";
  const formulas: Formula[] = [];
  const chunks: string[] = [];
  const token = /^[ \t]{0,3}(?:`{3,}|~{3,})[^\n]*(?:\n|$)|<(?:pre|code)\b[^>]*>|<!--[\s\S]*?-->|<\/?[A-Za-z][^>"']*(?:(?:"[^"]*"|'[^']*')[^>"']*)*>|`+|\$\$|\\\[|\\\(|\$/gim;
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = token.exec(source))) {
    const start = match.index;
    const value = match[0];
    chunks.push(source.slice(cursor, start));
    let end = token.lastIndex;
    if (/^[ \t]{0,3}(?:`{3,}|~{3,})/.test(value) && (start === 0 || source[start - 1] === "\n")) {
      const fence = value.trimStart().match(/^(`+|~+)/)![0];
      const close = new RegExp(`^[ \\t]{0,3}${fence[0]}{${fence.length},}[ \\t]*(?:\\n|$)`, "gm");
      close.lastIndex = end;
      const closing = close.exec(source);
      end = closing ? close.lastIndex : source.length;
    } else if (/^<(?:pre|code)\b/i.test(value)) {
      const name = value.match(/^<(pre|code)/i)![1];
      const close = new RegExp(`</${name}\\s*>`, "gi");
      close.lastIndex = end;
      const closing = close.exec(source);
      end = closing ? close.lastIndex : source.length;
    } else if (value[0] === "`") {
      const close = new RegExp(`(?<!\x60)\x60{${value.length}}(?!\x60)`, "g");
      close.lastIndex = end;
      const closing = close.exec(source);
      if (closing) end = close.lastIndex;
    } else if (value[0] !== "<" && !escapedAt(source, start)) {
      const right = value === "\\[" ? "\\]" : value === "\\(" ? "\\)" : value;
      const searchEnd = Math.min(source.length, end + MATH_LOOKAHEAD_LIMIT);
      let depth = 0;
      let closing = -1;
      for (let i = end; i < searchEnd; i++) {
        if (depth <= 0 && source.startsWith(right, i) && !escapedAt(source, i)) {
          closing = i;
          break;
        }
        if (source[i] === "\\") i++;
        else if (source[i] === "{") depth++;
        else if (source[i] === "}") depth--;
      }
      if (closing !== -1) {
        end = closing + right.length;
        const index = formulas.push({
          raw: source.slice(start, end),
          tex: source.slice(start + value.length, closing),
          display: value === "$$" || value === "\\[",
        }) - 1;
        chunks.push(`${prefix}${index}END`);
        cursor = end;
        token.lastIndex = end;
        continue;
      }
    }
    chunks.push(source.slice(start, end));
    cursor = end;
    token.lastIndex = end;
  }
  chunks.push(source.slice(cursor));
  return { markdown: chunks.join(""), prefix, formulas };
}

/** TMATH samples v1 is deliberately strict: do not reinterpret arbitrary HTML
 * as executable UI or feed malformed server data into local test cases.
 */
function readSamples(component: HTMLElement): StatementSample[] | null {
  if (component.dataset.tmathVersion !== "1" || !component.children.length) return null;
  const samples: StatementSample[] = [];
  for (const [index, row] of Array.from(component.children).entries()) {
    if (!row.classList.contains("tmath-sample") || (row as HTMLElement).dataset.sampleIndex !== String(index)
      || row.children.length !== 2
      || !row.children[0].matches(".tmath-sample-input")
      || !row.children[1].matches(".tmath-sample-output")) return null;
    const input = row.children[0].querySelector(":scope > pre > code");
    const output = row.children[1].querySelector(":scope > pre > code");
    if (!input || !output) return null;
    samples.push({ input: input.textContent ?? "", output: output.textContent ?? "" });
  }
  return samples;
}

export function renderStatement(host: HTMLElement, rawSource: string, options: StatementOptions = {}): StatementResult {
  activeRenders.get(host)?.();
  host.classList.add("tm-statement");
  // pass #142 (W8-12): the parse bound — a cut statement renders its first megabyte
  // with an honest notice instead of stalling the main thread on a pathological body.
  let source = rawSource;
  const statementTruncated = source.length > STATEMENT_PARSE_CAP;
  if (statementTruncated) source = source.slice(0, STATEMENT_PARSE_CAP) + "\n\n…";
  const protectedMath = protectMath(source);
  const parseMarkdown = parse as (text: string, options: Record<string, unknown>) => string;
  const html = parseMarkdown(protectedMath.markdown, {
    gfm: true, breaks: false, headerIds: false, mangle: false,
  });
  // Same content boundary as the official client: no scripts, event handlers,
  // embedded frames or styles. Images are fetched through the shell's capped
  // asset bridge before a source is placed back into the WebView.
  const sanitizedHtml = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ["p", "br", "h1", "h2", "h3", "h4", "h5", "h6", "strong", "em", "b", "i", "s", "del", "hr", "ul", "ol", "li", "pre", "code", "table", "thead", "tbody", "tr", "td", "th", "blockquote", "sub", "sup", "span", "div", "img"],
    ALLOWED_ATTR: ["class", "data-tmath-component", "data-tmath-version", "data-sample-index", "src", "alt", "title", "width", "height"],
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  });
  // Keep remote sources out of the live DOM. Chromium evaluates an image URL as
  // soon as innerHTML is assigned, before the async shell fetch can replace it.
  host.innerHTML = sanitizedHtml.replace(/(<img\b[^>]*?)\s+src\s*=/gi, "$1 data-image-src=");
  for (const element of host.querySelectorAll<HTMLElement>("[class]")) {
    const classes = Array.from(element.classList).filter(name => SAMPLE_CLASSES.has(name));
    if (classes.length) element.className = classes.join(" ");
    else element.removeAttribute("class");
  }

  const cleanups: Array<() => void> = [];
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const samples: StatementSample[] = [];
  let disposed = false;
  const on = <K extends keyof HTMLElementEventMap>(element: HTMLElement, event: K, listener: (event: HTMLElementEventMap[K]) => void) => {
    element.addEventListener(event, listener);
    cleanups.push(() => element.removeEventListener(event, listener));
  };

  const imageFallback = (image: HTMLImageElement, alt: string): void => {
    if (disposed || !image.isConnected) return;
    const fallback = document.createElement("span");
    fallback.className = "tm-image-fallback";
    fallback.setAttribute("role", "status");
    fallback.textContent = alt || t("problem.imageUnavailable");
    image.replaceWith(fallback);
  };
  const pendingImage = (): HTMLSpanElement => {
    const pending = document.createElement("span");
    pending.className = "tm-image-pending";
    pending.setAttribute("aria-hidden", "true");
    return pending;
  };
  const images = [...host.querySelectorAll<HTMLImageElement>("img")];
  for (const [index, image] of images.entries()) {
    const original = image.getAttribute("data-image-src") ?? "";
    image.removeAttribute("data-image-src");
    const alt = image.alt;
    const source = index < STATEMENT_IMAGE_CAP ? resolveStatementImage(original) : null;
    if (!source) {
      imageFallback(image, alt);
      continue;
    }
    if (source.startsWith("data:image/")) {
      const onError = () => imageFallback(image, alt);
      image.addEventListener("error", onError, { once: true });
      cleanups.push(() => image.removeEventListener("error", onError));
      image.src = source;
      continue;
    }
    const pending = pendingImage();
    image.replaceWith(pending);
    if (!(window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__) {
      pending.className = "tm-image-fallback";
      pending.removeAttribute("aria-hidden");
      pending.setAttribute("role", "status");
      pending.textContent = alt || t("problem.imageUnavailable");
      continue;
    }
    void fetchAsset(source).then(dataUrl => {
      if (disposed || !pending.isConnected) return;
      if (!dataUrl) {
        pending.className = "tm-image-fallback";
        pending.removeAttribute("aria-hidden");
        pending.setAttribute("role", "status");
        pending.textContent = alt || t("problem.imageUnavailable");
        return;
      }
      const loaded = document.createElement("img");
      loaded.alt = alt;
      for (const attr of ["title", "width", "height"]) {
        const value = image.getAttribute(attr);
        if (value) loaded.setAttribute(attr, value);
      }
      const onError = () => imageFallback(loaded, alt);
      loaded.addEventListener("error", onError, { once: true });
      cleanups.push(() => loaded.removeEventListener("error", onError));
      loaded.src = dataUrl;
      pending.replaceWith(loaded);
    }).catch(() => {
      if (!disposed && pending.isConnected) {
        pending.className = "tm-image-fallback";
        pending.removeAttribute("aria-hidden");
        pending.setAttribute("role", "status");
        pending.textContent = alt || t("problem.imageUnavailable");
      }
    });
  }

  for (const component of host.querySelectorAll<HTMLElement>('[data-tmath-component="samples"]')) {
    const parsed = readSamples(component);
    if (!parsed) continue;
    samples.push(...parsed);
    component.classList.add("tm-samples");
    // pass #127 (He: "Inaccurate I/O block compared to official. Rip from it"): the
    // tabbed panels are GONE — official's own presentation is stacked labeled blocks
    // with a floating Copy chip inside each box, every sample visible at once (a
    // contestant should never have to click to see the second case). The boxes are
    // DIVs (not pre) so the generic code-copy wrapper below cannot double-wrap them;
    // the Copy chip mirrors the statement's own copy-button feedback keys.
    component.replaceChildren(...parsed.map((s, i) => {
      const block = document.createElement("div");
      block.className = "tm-sample-block";
      if (parsed.length > 1) {
        const tag = document.createElement("div");
        tag.className = "tm-sample-tag";
        tag.textContent = t("problem.sample", { number: i + 1 });
        block.append(tag);
      }
      for (const [cellIndex, content] of [s.input, s.output].entries()) {
        const cell = document.createElement("div");
        cell.className = "tm-sample-cell";
        const label = document.createElement("div");
        label.className = "tm-sample-label";
        label.textContent = t(cellIndex === 0 ? "problem.input" : "problem.output");
        const box = document.createElement("div");
        box.className = "tm-sample-box";
        // pass #197 (Official 1.1.2 parity): the optional run hook turns each sample into a
        // one-click local run. The sample data is the same strict v1 parse the CPH import
        // already trusts; the callback decides what running means.
        if (cellIndex === 0 && options.onRunSample) {
          const runBtn = document.createElement("button");
          runBtn.type = "button";
          runBtn.className = "tm-sample-run";
          runBtn.textContent = t("problem.runSample");
          runBtn.addEventListener("click", () => options.onRunSample!(s));
          box.append(runBtn);
        }
        const copy = document.createElement("button");
        copy.type = "button";
        copy.className = "tm-sample-copy";
        copy.textContent = t("common.copy");
        copy.setAttribute("aria-label", t("common.copy"));
        copy.setAttribute("aria-live", "polite");
        on(copy, "click", async () => {
          copy.disabled = true;
          try {
            await navigator.clipboard.writeText(content);
            if (disposed) return;
            copy.textContent = t("common.copied");
          } catch {
            if (disposed) return;
            copy.textContent = t("common.copyFailed");
          }
          const timer = setTimeout(() => {
            copy.disabled = false;
            copy.textContent = t("common.copy");
            timers.delete(timer);
          }, 1000);
          timers.add(timer);
        });
        const body = document.createElement("div");
        body.className = "tm-sample-pre";
        body.textContent = content;
        box.append(copy, body);
        cell.append(label, box);
        block.append(cell);
      }
      return block;
    }));
  }

  const limited = source.length > MATH_SIZE_LIMIT || protectedMath.formulas.length > MATH_COUNT_LIMIT;
  const rawMath = options.rawMath || limited;
  const walker = document.createTreeWalker(host, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  // Official statements arrive as HTML, so TeX may contain &lt; or &#92;.
  // A detached textarea decodes character references as text, never as markup.
  const decoder = document.createElement("textarea");
  const decodeEntities = (value: string) => { decoder.innerHTML = value; return decoder.value; };
  let node: Node | null;
  while ((node = walker.nextNode())) {
    if (node.textContent?.includes(protectedMath.prefix)) textNodes.push(node as Text);
  }
  for (const text of textNodes) {
    const value = text.data;
    const fragment = document.createDocumentFragment();
    const pattern = new RegExp(`${protectedMath.prefix}(\\d+)END`, "g");
    let cursor = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(value))) {
      fragment.append(value.slice(cursor, match.index));
      const formula = protectedMath.formulas[Number(match[1])];
      if (!formula) { fragment.append(match[0]); cursor = pattern.lastIndex; continue; }
      const raw = decodeEntities(formula.raw);
      const tex = decodeEntities(formula.tex);
      const span = document.createElement("span");
      span.className = `tm-formula${formula.display ? " tm-formula-display" : ""}`;
      span.title = raw;
      span.textContent = raw;
      if (!rawMath && formula.tex.length <= MATH_EXPRESSION_LIMIT && !text.parentElement?.closest("pre, code")) {
        try {
          katex.render(tex, span, {
            displayMode: formula.display, trust: false, throwOnError: false,
            strict: (code: string) => code === "unknownSymbol" || code === "unicodeTextInMathMode" ? "ignore" : "error",
            maxExpand: 200, maxSize: 10, output: "html",
          });
        } catch { span.textContent = raw; }
      }
      fragment.append(span);
      cursor = pattern.lastIndex;
    }
    fragment.append(value.slice(cursor));
    text.replaceWith(fragment);
  }
  if (limited && !options.rawMath && protectedMath.formulas.length) {
    const notice = document.createElement("p");
    notice.className = "tm-statement-notice";
    notice.setAttribute("role", "status");
    notice.textContent = t("problem.mathLimited");
    host.prepend(notice);
  }
  if (statementTruncated) {
    const notice = document.createElement("p");
    notice.className = "tm-statement-notice";
    notice.setAttribute("role", "status");
    notice.textContent = t("problem.statementTruncated");
    host.prepend(notice);
  }

  for (const [index, table] of Array.from(host.querySelectorAll("table")).entries()) {
    const wrapper = document.createElement("div");
    wrapper.className = "tm-statement-table";
    wrapper.tabIndex = 0;
    wrapper.setAttribute("role", "region");
    wrapper.setAttribute("aria-label", t("problem.table", { number: index + 1 }));
    table.before(wrapper);
    wrapper.append(table);
  }
  for (const pre of host.querySelectorAll("pre")) {
    const wrapper = document.createElement("div");
    wrapper.className = "tm-code-copy-wrapper tm-code-copy";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "tm-copy-button tm-code-copy-button";
    button.textContent = t("common.copy");
    button.setAttribute("aria-label", t("common.copy"));
    button.setAttribute("aria-live", "polite");
    on(button, "click", async () => {
      button.disabled = true;
      try {
        await navigator.clipboard.writeText(pre.textContent ?? "");
        if (disposed) return;
        button.textContent = t("common.copied");
      } catch {
        if (disposed) return;
        button.textContent = t("common.copyFailed");
      }
      const timer = setTimeout(() => {
        button.disabled = false;
        button.textContent = t("common.copy");
        timers.delete(timer);
      }, 1000);
      timers.add(timer);
    });
    pre.before(wrapper);
    wrapper.append(pre, button);
  }

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    cleanups.forEach(cleanup => cleanup());
    timers.forEach(timer => clearTimeout(timer));
    timers.clear();
    if (activeRenders.get(host) === dispose) {
      activeRenders.delete(host);
      host.replaceChildren();
    }
  };
  activeRenders.set(host, dispose);
  return { samples, dispose };
}
