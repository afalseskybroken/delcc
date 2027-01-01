# Third-party notices

delcc ships no official TMath code or assets. It does bundle third-party
open-source libraries, credited here with their licenses.

## The tools panel

- **[Another Graph Editor](https://github.com/anAcc22/another_graph_editor)**
  (MIT) — the graph tab. Since pass #111 AGE is vendored as SOURCE under
  `src/vendor/age/` (upstream commit `c11b36ad704b71831a70ccea43af5f52ff9a62f5`,
  2026-05-27) and transpiled by vite directly — the React components render
  inside delcc's tools panel, no iframe. **A source patch we maintain** —
  [`patches/age-c11b36ad.patch`](../patches/age-c11b36ad.patch) — remaps both
  AGE themes (tailwindcss-themer values, per-key: the neutral surfaces only)
  to delcc's own tokens from `src/lib/scheme.ts` and points the font paths at
  `/age/`, so the embedded editor's chrome matches delcc in light and dark by
  construction — He's pass-#110 ruling: we hold the source, so we change the
  palette there instead of shimming at runtime. The scoped stylesheet
  `src/vendor/age/age.css` is the build artifact of that patched source with
  every selector prefixed `.tm-age-scope`; it carries a clearly-marked delcc
  appendix (pass #113) that overrides upstream's standalone layout — the canvas
  wrapper fills the panel pane instead of floating at half-viewport size, and
  the JetBrainsMono `@font-face` URLs point at the bundled `/age/` fonts.
  The vendoring recipe: clone upstream, `git checkout c11b36ad`, apply the
  patch, build, scope the emitted CSS, copy the font files to `public/age/`,
  and neuter the service-worker registration — the SW file is not shipped;
  Tauri's custom protocol is not a SW host. The same app the official client's
  graph tool embeds — the offline contract holds: everything runs inside the
  panel, nothing is fetched. **Also modified in-tree beyond the recorded patch**
  (pass #142, wave-8 W8-L07 + W8-11 — MIT-compatible delcc changes): the graph
  input parsers ride Set membership + in-place pushes instead of O(n²) scans
  (`parseGraphInput.ts`, both parsers, order and dedup semantics unchanged), and
  `animateGraph`/`GraphCanvas` gained a cancellation return so the 90 FPS render
  loop and its window keydown listener stop on unmount. Later in-tree
  customizations add graph-size limits, resize re-clamping, view transforms and
  zoom/pan input, transformed export, and hidden-canvas lifecycle handling.
  The maintained patch records selected changes, but is not a complete byte-for-byte
  recipe for every current in-tree modification; treat the vendored source as the
  authoritative implementation.
- **[Excalidraw](https://github.com/excalidraw/excalidraw)** (MIT, 0.18.1) — the
  sketch tab (Vẽ nháp), the same library the official client's sketch tool loads.
  Rendered as a React component inside the tools panel (lazy chunk) together
  with its own stylesheet (`@excalidraw/excalidraw/index.css`, pass #113 — the
  component ships its styles, and without the import it renders unstyled),
  fonts served from the bundle — no CDN. The scene persists locally in
  delcc-sketch-scene in localStorage (elements and their referenced image files,
  debounced).
- **The Excalidraw font set** shipped under `public/excalidraw/fonts/` (five
  families: Excalifont, Nunito, Liberation Sans, Cascadia Code, ComicShanns —
  copied from the npm package's font set) has separately sourced notices added
  locally in pass #170. These five complete `LICENSE-*.txt` files are not files
  supplied by the locked npm 0.18.1 archive. Their headers attribute texts
  to the Excalifont page/font metadata, `microsoft/cascadia-code`,
  `liberationfonts/liberation-fonts`, the Google Fonts Nunito family, and
  `shannpersand/comic-shanns` plus the embedded modifier credits. The
  [inventory](font-provenance.json) maps each notice filename to its header's
  source attribution; those header assertions are not newly authenticated
  pinned upstream revisions.
  The retained texts identify OFL-1.1 for Excalifont, Cascadia Code and Nunito,
  and MIT for ComicShanns. Their headers and embedded font metadata are evidence
  to inspect, not independent authentication of every exact binary's terms.
  The Liberation notice's applicability remains unresolved below. The archive
  has OFL-related information in some source maps; absence of standalone
  notices does not mean it contains no licensing information. Vietnamese mirror:
  [THIRD-PARTY-NOTICES.vi.md](THIRD-PARTY-NOTICES.vi.md).
  **THE LIBERATION PROVENANCE NOTE (pass #187, the wave-16 SW-D1 finding):** the
  shipped Liberation binary is version 1.05 whose name-table metadata points at
  the Ascender-2007 era, while the supplied LICENSE-Liberation.txt attributes the
  Google-2010/Red-Hat-2012 releases. Both facts are stated here deliberately: the
  font is byte-identical to the locked npm 0.18.1 dev/prod files and to
  Excalidraw source commit `a2ec2889babf7d2295469c6d90ebe77fae57df84`. The
  adjacent LICENSE-Liberation.txt was added locally from the source named in
  its header; it is absent from that npm archive. Immediate byte identity
  establishes the copied distribution, while the earlier font-author,
  transformation and applicable-license chain remains unverified. Do not
  substitute a different-era license based only on the family name. See the
  [January 2 adjudication](ASSESSMENT-2027-01-02.md) and
  [font evidence inventory](font-provenance.json) for hashes and limits.
- The official client's graph tool loads this same editor by name
  ("Đang mở Another Graph Editor…"); its sketch tab loads Excalidraw
  (also MIT) — delcc's sketch tab runs on that same basis.
- **[@hexcanvas/core + @hexcanvas/element](https://github.com/htcom-code/hexcanvas)**
  (MIT, 0.2.0) — the Bytes & encodings tab's hex view (pass #114). He's ruling:
  a hex editor is a wheel we should not reinvent — this is a framework-free
  `<hexcanvas-editor>` web component (canvas renderer, cursor, selection,
  overwrite/insert editing, undo, search; zero runtime dependencies) used
  unmodified, loaded lazily so it stays out of the main chunk. delcc only
  themes it through the documented `--hexcanvas-*` custom properties and feeds
  it a `MemoryBinaryBuffer`; the "Apply edits" button is delcc's own glue.

## Shared runtime and icon notices

The three bundled `public/age/JetBrainsMono-*.ttf` files identify themselves
in their name tables as JetBrains Mono 2.211, copyright 2020 The JetBrains Mono
Project Authors, under SIL Open Font License 1.1. At the prior review checkpoint,
the checkout lacked complete adjacent font license text. The complete
[OFL text](../public/age/OFL-JetBrainsMono.txt) is now included unchanged from
JetBrains author commit `bb91b14fbbf0c5295165d993983571b9e70eaca8`. All three
fonts match AGE commit `c11b36ad704b71831a70ccea43af5f52ff9a62f5` byte for
byte. The author commit's Regular/Bold files differ, so the earlier
author-distribution/transformation chain remains open. Notice delivery and
immediate copy provenance do not close that chain. The AGE MIT text below
is separate from the font notice. See the [inventory](font-provenance.json).

- React and ReactDOM (MIT), copyright Facebook, Inc. and its affiliates, are
  bundled by the graph and sketch tools. [Full notice](licenses/react-MIT.txt).
- Phosphor Icons (MIT) supplies the inline navigation and utility SVG glyphs in
  `src/tmath/phosphor.ts`. Observing Official's icon selection does not change
  their upstream attribution. [Full notice](licenses/phosphor-MIT.txt).
- Marked (MIT), copyright its upstream contributors, is the direct statement
  Markdown parser. [Full notice](licenses/marked-MIT.txt).

The other bundled runtime
dependencies (DOMPurify, KaTeX, Monaco, Tauri's JS API) are used unmodified per
their own licenses (Apache-2.0 / MIT / MIT / MIT) and are declared in
`package.json`.

MIT License (applies to Another Graph Editor):

> Permission is hereby granted, free of charge, to any person obtaining a copy
> of this software and associated documentation files (the "Software"), to deal
> in the Software without restriction, including without limitation the rights
> to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
> copies of the Software, and to permit persons to whom the Software is
> furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all
> copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
> IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
> FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
> AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
> LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
> OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
> SOFTWARE.
