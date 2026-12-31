// Profile Markdown is escaped before rendering; generated tags stay outside
// subsequent replacements. Remote images load through the native asset bridge.

// mirrors ui.ts esc — kept local so this module stays dependency-free (testable solo)
const esc = (value: unknown): string =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!,
  );

// the only URL classes that may become href/src (Q01); embeds are stricter still
export const safeUrl = (u: string): boolean => /^https?:\/\//i.test(u);
export const embedOk = (u: string): boolean =>
  /^https:\/\/(www\.)?(youtube|youtube-nocookie)\.com\/embed\/[A-Za-z0-9_-]+/.test(u);

// Raw-HTML subset prepass (pass #22): the web client's About accepts inline HTML next to
// markdown; mdInline escapes first, so real tags must become markdown BEFORE escaping.
// Only exact allowlisted shapes rewrite — attributes beyond src/href are never captured,
// unmatched tags stay as text and get escaped by mdInline. URLs are still gated at emission.
const htmlPass = (s: string): string =>
  s
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<(?:b|strong)>([^<]*)<\/(?:b|strong)>/gi, "**$1**")
    .replace(/<(?:i|em)>([^<]*)<\/(?:i|em)>/gi, "*$1*")
    .replace(/<code>([^<]*)<\/code>/gi, "`$1`")
    .replace(/<img\s[^>]*?src=["']([^"']+)["'][^>]*>/gi, (m, src) =>
      src && !/\s/.test(src) ? `![](${src})` : m,
    )
    .replace(/<a\s[^>]*?href=["']([^"']+)["'][^>]*>([^<]*)<\/a>/gi, (m, href, txt) =>
      href && !/\s/.test(href) ? `[${txt || href}](${href})` : m,
    )
    .replace(/<iframe\s[^>]*?src=["']([^"']+)["'][^>]*>\s*<\/iframe>/gi, (m, src) =>
      embedOk(src) ? `<iframe src="${src}"></iframe>` : m,
    );

const emphasis = (value: string): string =>
  value
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*]+)\*/g, "$1<em>$2</em>")
    .replace(/`([^`]+)`/g, "<code>$1</code>");

export function mdInline(s: string): string {
  // sentinel control chars are ours alone (audit B2): strip any that arrive in raw
  // input so crafted \u0000N\u0000 / \u0001N\u0001 text can never ride the restore
  // passes — restored content is always re-rendered anyway (no injection; this
  // closes the duplication / silent-swallow confusion)
  const src = s.replace(/[\u0000\u0001]/g, "");
  // <center> blocks (audit pass #25, @tungtungtungsahur's profile): no markdown
  // equivalent, so the RAW inner text is shelved behind a \u0001 sentinel before
  // escaping and re-rendered through this same pipeline on restore — inline tags
  // inside the block keep working and nothing inside ever reaches the output raw.
  const centered: string[] = [];
  const preEscaped = htmlPass(src).replace(
    /<center>([\s\S]*?)<\/center>/gi,
    (_m, inner: string) => `\u0001${centered.push(inner) - 1}\u0001`,
  );
  let h = esc(preEscaped);
  const shelved: string[] = [];
  const shelve = (text: string) => `\u0000${shelved.push(text) - 1}\u0000`;
  // Never restore a centered block inside a generated attribute or link label.
  // A rejected construct stays escaped, including its center delimiters.
  const blocked = (m: string) => m.includes("\u0001");
  const inert = (m: string) =>
    shelve(
      m.replace(/\u0001(\d+)\u0001/g, (_, i) =>
        esc("<center>" + centered[Number(i)] + "</center>"),
      ),
    );
  h = h.replace(
    /&lt;iframe\b[^&]*?src=&quot;([^&]*)&quot;[\s\S]*?&gt;\s*&lt;\/iframe&gt;/gi,
    (m, url) =>
      blocked(m)
        ? inert(m)
        : shelve(
            embedOk(url)
              ? `<iframe class="tm-md-embed" src="${url}" title="embed" loading="lazy" allowfullscreen></iframe>`
              : m,
          ),
  );
  // nested image inside a link FIRST (banner SVGs wrapped in a youtu.be link — what the
  // web client renders and the official client butchers). A construct that fails the
  // allow-list is consumed into a sentinel so the later plain passes cannot partially
  // render its inner image/link — the whole thing stays escaped text. Pass #86: the
  // inner image renders again as a real <img> inside the outer link (the src is swapped
  // for a shell-fetched data URL by wireAboutImages; the webview CSP blocks the raw src).
  h = h.replace(
    /\[!\[([^\]]*)\]\(((?:[^()\s]|\([^()\s]*\))+)\)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g,
    (m, alt, img, url) =>
      blocked(m)
        ? inert(m)
        : safeUrl(img) && safeUrl(url)
          ? shelve(
              `<a href="${url}" target="_blank" rel="noopener noreferrer"><img src="${img}" alt="${alt || "image"}" loading="lazy"></a>`,
            )
          : shelve(m),
  );
  h = h.replace(/!\[([^\]]*)\]\(([^)\s]+)\)/g, (m, alt, url) =>
    blocked(m)
      ? inert(m)
      : embedOk(url)
        ? shelve(
            `<iframe class="tm-md-embed" src="${url}" title="${alt || "embed"}" loading="lazy" allowfullscreen></iframe>`,
          )
        : safeUrl(url)
          ? shelve(`<img src="${url}" alt="${alt || "image"}" loading="lazy">`)
          : shelve(m),
  );
  h = h.replace(/\[([^\]]*)\]\(([^)\s]+)\)/g, (m, txt, url) =>
    blocked(m)
      ? inert(m)
      : safeUrl(url)
        ? shelve(
            `<a href="${url}" target="_blank" rel="noopener noreferrer">${emphasis(txt || url)}</a>`,
          )
        : shelve(m),
  );
  h = emphasis(h);
  // ATX headings (pass #52): a line starting with 1-6 '#' + one space is a heading.
  // Runs LAST, on the fully rendered line, so links/bold inside headings keep working
  // (the web client renders them; our About pane showed the raw '#' before). `#tag`
  // without a space is NOT a heading. Everything else keeps the exact legacy
  // line-for-line <br> behavior; block headings carry no <br> around them.
  const out: string[] = [];
  let prevBlock = false;
  for (const line of h.split(/\r?\n/)) {
    const m = /^ {0,3}(#{1,6}) (.+)$/.exec(line); // CommonMark: up to 3 leading spaces
    if (m) {
      out.push(`<h${m[1].length}>${m[2]}</h${m[1].length}>`);
      prevBlock = true;
      continue;
    }
    if (out.length && !prevBlock) out.push("<br>");
    out.push(line);
    prevBlock = false;
  }
  // Restore generated tags only after block formatting, which must not inspect
  // newlines inside an image label or an embed attribute. Centered source runs
  // the same escape-first pipeline; each recursion consumes a center pair.
  return out
    .join("")
    .replace(/\u0000(\d+)\u0000/g, (_m, i) => shelved[Number(i)] ?? "")
    .replace(
      /\u0001(\d+)\u0001/g,
      (_m, i) => `<div class="tm-md-center">${mdInline(centered[Number(i)] ?? "")}</div>`,
    );
}
