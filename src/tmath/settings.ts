import { t, LOCALES } from "../i18n";
import { clientVersion } from "../lib/api";
import { cphSetOverride, systemFonts, openExternal } from "../lib/transport";
import { compileOnly, cphSupported, toolchainOverride, setToolchainOverride, CPH_LANGS, detectOnce, forceRedetect, type CphToolchain } from "../lib/cph";
import { LANG_DISPLAY } from "../lib/langmap";
import { logSnapshot, clearLog, onLog, formatEntries } from "../lib/applog";
import { esc, text, button, errorBox, empty, copyText, sanitizeFooterNote } from "./ui";
import { clamp, read, write, savePreferences, isHexColor, defaultBackgroundColor, defaultAccentColor, type Preferences, WINDOW_TITLE_KEY, FOOTER_NOTE_KEY, setWindowTitle, setWindowIcon, resetWindowIdentity } from "./preferences";
import manifest from "../../package.json";
import { mountUpdateSettings } from "./update-settings";

const REPO_URL = "https://github.com/afalseskybroken/delcc";

// pass #24 — outdo official's jailed curated lists (carve gg/_g): System stacks are the
// DEFAULTS for the shared UI/statement font and the editor font, and the whole OS font
// list enumerates on every Settings visit (leave/rejoin re-enumerates).
const IS_WIN = /win/i.test(navigator.userAgent);
const SYS_UI = IS_WIN ? "Segoe UI" : "System";
const SYS_MONO = IS_WIN ? "Consolas" : "Monospace";
const STATEMENT_FONTS: [string, string][] = [
  ["__system__", `System (${SYS_UI})`],
  ["Noto Sans Variable", "Noto Sans Variable"],
  ["Arial", "Arial"],
  ["Times New Roman", "Times New Roman"],
  ["Georgia", "Georgia"],
];
const EDITOR_FONTS: [string, string][] = [
  ["__sysmono__", `System Monospace (${SYS_MONO})`],
  ["__default__", "Menlo / Consolas"],
  ["Consolas", "Consolas"],
  ["Menlo", "Menlo"],
  ["Courier New", "Courier New"],
];

// pass #144 (wave-8 W8-L17): onChange now carries whether the LOCALE changed — a
// locale change re-renders every string (the full rebuild), every other preference
// applies in place. The handler below also stopped double-applying: it used to call
// applyPreferences directly AND savePreferences (which applies again), plus the
// parent rebuild re-enumerated fonts on every toggle.
export function renderSettings(host: HTMLElement, prefs: Preferences, onChange: (localeChanged: boolean) => void): () => void {
  let disposed = false;
  // a saved off-list font survives remounts (audit F23) instead of silently resetting
  const withSaved = (list: [string, string][], saved: string): [string, string][] =>
    list.some(([k]) => k === saved) || !saved ? list : [...list, [saved, saved]];
  const select = (id: string, values: [string, string][], selected: string) => `<select id="${id}" name="${id}">${values.map(([value, label]) => `<option value="${esc(value)}"${selected === value ? " selected" : ""}>${esc(label)}</option>`).join("")}</select>`;
  host.innerHTML = `<div class="tm-settings-wrap"><div class="tm-page-title"><div><div class="tm-eyebrow">${esc(t("settings.eyebrow" as "settings.title"))}</div><h1>${text("settings.title" as "contests.title")}</h1><p class="tm-muted">${esc(t("settings.headerDesc" as "settings.title"))}</p></div></div><div class="tm-settings-grid">
    <section class="tm-card tm-settings-section"><h2>${text("settings.appearance")}</h2><div class="tm-field"><label for="tm-theme">${text("settings.theme")}</label>${select("tm-theme", ["light","dark","system"].map(v => [v, t(`settings.${v}` as "settings.light")]), prefs.theme)}</div><div class="tm-field"><label for="tm-background">${text("settings.background")}</label><div class="tm-color-row"><input id="tm-background" type="color" value="${prefs.backgroundColor || defaultBackgroundColor(prefs.theme)}"><button type="button" class="tm-button" id="tm-background-reset">${text("settings.backgroundReset")}</button></div></div><div class="tm-field"><label for="tm-accent">${text("settings.accent")}</label><div class="tm-color-row"><input id="tm-accent" type="color" value="${prefs.accentColor || defaultAccentColor(prefs.theme)}"><button type="button" class="tm-button" id="tm-accent-reset">${text("settings.accentReset")}</button></div></div><label class="tm-check"><input id="tm-animations" type="checkbox"${prefs.animations ? " checked" : ""}>${text("settings.animations")}</label><small class="tm-muted">${text("settings.animationsHint")}</small><div class="tm-field"><label for="tm-locale">${text("settings.language")}</label>${select("tm-locale", LOCALES.map(v => [v, {"en-US":"English","vi-VN":"Tiếng Việt","zh-CN":"简体中文"}[v]]), prefs.locale)}</div><div class="tm-field"><label for="tm-timefmt">${text("settings.timeFormat")}</label>${select("tm-timefmt", [["auto", t("settings.timeAuto")], ["12h", t("settings.time12h")], ["24h", t("settings.time24h")]], prefs.timeFormat)}</div><div class="tm-field"><label for="tm-scale">${text("settings.uiScale")}</label>${select("tm-scale", [80,90,100,110,125,140].map(v => [String(v), `${v}%`]), String(prefs.uiScale))}</div><div class="tm-field"><label for="tm-default-lang">${text("settings.defaultLang")}</label>${select("tm-default-lang", [["", text("settings.defaultLangNone")], ...Object.entries(LANG_DISPLAY).map(([k, v]) => [k, v] as [string, string])], read("delcc-tmath-default-lang"))}<small class="tm-muted">${text("settings.defaultLangHint")}</small></div></section>
    <section class="tm-card tm-settings-section"><h2>${text("settings.typography")}</h2><div class="tm-field"><label for="tm-statement-font">${text("settings.statementFont")}</label>${select("tm-statement-font", withSaved(STATEMENT_FONTS, prefs.statementFont), prefs.statementFont)}<small class="tm-muted" data-font-row></small></div><div class="tm-field"><label for="tm-editor-font">${text("settings.editorFont")}</label>${select("tm-editor-font", withSaved(EDITOR_FONTS, prefs.editorFont), prefs.editorFont)}</div><div class="tm-field-row"><div class="tm-field"><label for="tm-statement-size">${text("settings.statementSize")}</label><input id="tm-statement-size" type="number" min="12" max="28" value="${prefs.statementSize}"></div><div class="tm-field"><label for="tm-editor-size">${text("settings.editorSize")}</label><input id="tm-editor-size" type="number" min="10" max="28" value="${prefs.editorSize}"></div></div><label class="tm-check"><input id="tm-wrap" type="checkbox"${prefs.wordWrap ? " checked" : ""}>${text("settings.wordWrap")}</label><label class="tm-check"><input id="tm-minimap" type="checkbox"${prefs.minimap ? " checked" : ""}>${text("settings.minimap")}</label><div class="tm-preview"><small>${text("settings.preview")}</small><p class="tm-statement">a + b = c · ∑ i² · 0123456789</p><pre style="font-family:var(--tm-editor-font);font-size:${prefs.editorSize}px">int main() { return 0; }</pre></div></section>
    <section class="tm-card tm-settings-section"><h2>${text("settings.tools")}</h2>${button("settings.detectTools", "tools")}<div id="tm-tools"></div><p class="tm-muted">${text("settings.tcOverride")}</p>${CPH_LANGS.filter(l => cphSupported(l.key)).map(l => `<div class="tm-field"><label for="tm-tc-${l.key}">${l.label}</label><input id="tm-tc-${l.key}" spellcheck="false" placeholder="${text("settings.tcAuto")}">${["cpp","python"].includes(l.key) ? `<div class="tm-toolbar"><button type="button" class="tm-button" data-tc-apply="${l.key}" disabled>${text("settings.tcApply")}</button><button type="button" class="tm-button" data-tc-check="${l.key}" disabled>${text("cph.check")}</button></div><output data-tc-result="${l.key}"></output>` : ""}<small class="tm-muted" data-tc-state="${l.key}"></small></div>`).join("")}</section>
    <details class="tm-settings-extra"><summary>${text("settings.advanced")} · delcc</summary>
    <section class="tm-card tm-settings-section"><h2>${text("settings.identity")}</h2><p class="tm-muted">${text("settings.identityHint")}</p><div class="tm-field"><label for="tm-win-title">${text("settings.winTitle")}</label><input id="tm-win-title" spellcheck="false" maxlength="120" placeholder="${text("settings.winTitlePlaceholder")}" value="${esc(read(WINDOW_TITLE_KEY))}"><small class="tm-muted">${text("settings.winTitleHint")}</small></div><div class="tm-field"><label for="tm-win-icon">${text("settings.winIcon")}</label><input id="tm-win-icon" type="file" accept="image/png,image/x-icon,image/vnd.microsoft.icon,image/jpeg,image/webp"><small class="tm-muted">${text("settings.winIconHint")}</small><div data-icon-state class="tm-muted" role="status" aria-live="polite"></div></div><div class="tm-field"><label for="tm-footer-note">${text("settings.footerNote")}</label><input id="tm-footer-note" spellcheck="false" maxlength="240" placeholder="${text("app.independent")}" value="${esc(read(FOOTER_NOTE_KEY))}"><small class="tm-muted">${text("settings.footerNoteHint")}</small></div>${button("settings.identityReset", "identity-reset")}</section><section class="tm-card tm-settings-section"><h2>${text("settings.advanced")}</h2><label class="tm-check"><input id="tm-manual-media" type="checkbox"${prefs.manualMedia ? " checked" : ""}>${text("settings.mediaManual")}</label><small class="tm-muted">${text("settings.mediaHint")}</small><label class="tm-check"><input id="tm-debug-fields" type="checkbox"${prefs.debugServerFields ? " checked" : ""}>${text("settings.debugFields")}</label><small class="tm-muted">${text("settings.debugFieldsHint")}</small></section><section class="tm-card tm-settings-section"><h2>${text("settings.versions")}</h2><dl class="tm-versions"><div><dt>${text("app.clientVersion")}</dt><dd><button type="button" class="tm-button" data-action="open-releases" title="${text("app.releasesTap")}"><b>delcc</b> ${esc(manifest.version)}</button></dd></div><div><dt>${text("app.requiredVersion")}</dt><dd>${esc(clientVersion() || "—")}</dd></div><div><dt>${text("app.github")}</dt><dd>${button("app.github", "open-github")}</dd></div></dl><p class="tm-muted">${text("app.independent")}</p></section>
    <section class="tm-card tm-settings-section"><h2>${text("settings.logs")}</h2><pre class="tm-log-view" data-log-view>${esc(formatEntries(logSnapshot()))}</pre><div class="tm-toolbar">${button("settings.logsCopy", "log-copy")}${button("settings.logsClear", "log-clear")}</div><p class="tm-muted">${text("settings.logsHint")}</p></section></details></div></div>`;
  const updateSection = document.createElement("div");
  updateSection.className = "tm-update-settings";
  updateSection.innerHTML = `<h2>${text("updates.title")}</h2><label class="tm-check"><input data-auto-update type="checkbox" disabled>${text("updates.enable")}</label><p class="tm-muted">${text("updates.hint")}</p><p data-auto-update-status role="status" aria-live="polite">${text("common.loading")}</p><button type="button" class="tm-button" data-auto-update-check disabled>${text("updates.check")}</button>`;
  host.querySelector('[data-action="open-releases"]')!.closest("section")!.append(updateSection);
  const stopUpdates = mountUpdateSettings(updateSection);
  const initialLocale = prefs.locale;
  const statementSize = host.querySelector<HTMLInputElement>("#tm-statement-size")!;
  const editorSize = host.querySelector<HTMLInputElement>("#tm-editor-size")!;
  const editorPreview = host.querySelector<HTMLElement>(".tm-preview pre")!;
  host.querySelectorAll<HTMLInputElement | HTMLSelectElement>("input,select").forEach(control => {
    if (control.matches("[data-auto-update]")) return;
    if (control.id.startsWith("tm-tc-")) return; // toolchain overrides wire separately
    control.onchange = () => {
      const val = (id: string) => (host.querySelector(`#${id}`) as HTMLInputElement).value;
      const previousTheme = prefs.theme;
      prefs.theme = val("tm-theme") as Preferences["theme"];
      const background = host.querySelector<HTMLInputElement>("#tm-background")!;
      if (control.id === "tm-background") prefs.backgroundColor = isHexColor(background.value) ? background.value : "";
      else if (!prefs.backgroundColor && previousTheme !== prefs.theme) background.value = defaultBackgroundColor(prefs.theme);
      const accent = host.querySelector<HTMLInputElement>("#tm-accent")!;
      if (control.id === "tm-accent") prefs.accentColor = isHexColor(accent.value) ? accent.value : "";
      prefs.locale = val("tm-locale") as Preferences["locale"];
      prefs.statementFont = val("tm-statement-font"); prefs.editorFont = val("tm-editor-font");
      prefs.statementSize = clamp(statementSize.valueAsNumber, 12, 28, 16);
      prefs.editorSize = clamp(editorSize.valueAsNumber, 10, 28, 14);
      statementSize.value = String(prefs.statementSize);
      editorSize.value = String(prefs.editorSize);
      editorPreview.style.fontSize = `${prefs.editorSize}px`;
      prefs.wordWrap = (host.querySelector("#tm-wrap") as HTMLInputElement).checked;
      prefs.minimap = (host.querySelector("#tm-minimap") as HTMLInputElement).checked;
      prefs.manualMedia = host.querySelector<HTMLInputElement>("#tm-manual-media")!.checked;
      prefs.animations = (host.querySelector("#tm-animations") as HTMLInputElement).checked;
      prefs.debugServerFields = (host.querySelector("#tm-debug-fields") as HTMLInputElement).checked;
      prefs.timeFormat = val("tm-timefmt") as Preferences["timeFormat"];
      prefs.uiScale = Math.max(80, Math.min(140, Number(val("tm-scale")) || 100));
      // pass #144 (W8-L17): savePreferences applies ONCE — the direct
      // applyPreferences here was a second full application of the same prefs.
      // The rebuild fires only when the locale changed (every string is stale).
      savePreferences(prefs);
      onChange(prefs.locale !== initialLocale);
    };
  });
  host.querySelector<HTMLButtonElement>("#tm-background-reset")?.addEventListener("click", () => {
    const background = host.querySelector<HTMLInputElement>("#tm-background")!;
    background.value = defaultBackgroundColor(prefs.theme);
    prefs.backgroundColor = "";
    savePreferences(prefs);
    onChange(false);
  });
  host.querySelector<HTMLButtonElement>("#tm-accent-reset")?.addEventListener("click", () => {
    const accent = host.querySelector<HTMLInputElement>("#tm-accent")!;
    accent.value = defaultAccentColor(prefs.theme);
    prefs.accentColor = "";
    savePreferences(prefs);
    onChange(false);
  });
  // enumerate the OS font list on every Settings visit (queryLocalFonts -> bridge
  // fallback); System entries stay first, the saved value always survives (F23)
  const fontRow = host.querySelector<HTMLElement>("[data-font-row]");
  if (fontRow) fontRow.textContent = t("settings.fontsScanning");
  void (async () => {
    if (disposed) return;
    let families: string[] = [];
    if ("queryLocalFonts" in window) {
      try {
        const fonts = await (window as unknown as { queryLocalFonts(): Promise<{ family: string }[]> }).queryLocalFonts();
        families = [...new Set(fonts.map(f => f.family))];
        if (families.length) write("delcc-font-sources", "browser");
      } catch { /* permission denied -> bridge */ }
    }
    if (!families.length) {
      try {
        families = await systemFonts();
        if (families.length) write("delcc-font-sources", "os");
      } catch { /* curated fallback stays */ }
    }
    if (disposed || !families.length) { if (fontRow && !disposed) fontRow.textContent = ""; return; }
    families = families.sort((x, y) => x.localeCompare(y));
    if (fontRow) fontRow.textContent = t("settings.fontsFound", { n: String(families.length) });
    const rebuild = (id: string, base: [string, string][], saved: string) => {
      const el = host.querySelector<HTMLSelectElement>(`#${id}`);
      if (!el) return;
      const opts = [...base];
      for (const fam of families) if (!opts.some(([k]) => k === fam)) opts.push([fam, fam]);
      if (!opts.some(([k]) => k === saved) && saved) opts.push([saved, saved]);
      el.innerHTML = opts.map(([v, l]) => `<option value="${esc(v)}"${saved === v ? " selected" : ""}>${esc(l)}</option>`).join("");
    };
    rebuild("tm-statement-font", STATEMENT_FONTS, host.querySelector<HTMLSelectElement>("#tm-statement-font")?.value ?? "");
    rebuild("tm-editor-font", EDITOR_FONTS, host.querySelector<HTMLSelectElement>("#tm-editor-font")?.value ?? "");
  })();
  const toolRows = CPH_LANGS.filter(l => cphSupported(l.key)).map(({ key }) => ({
    key,
    input: host.querySelector<HTMLInputElement>(`#tm-tc-${key}`)!,
    state: host.querySelector<HTMLElement>(`[data-tc-state="${key}"]`)!,
    apply: host.querySelector<HTMLButtonElement>(`[data-tc-apply="${key}"]`),
    check: host.querySelector<HTMLButtonElement>(`[data-tc-check="${key}"]`),
    result: host.querySelector<HTMLOutputElement>(`[data-tc-result="${key}"]`),
  }));
  let toolchains: CphToolchain[] = [];
  let toolState: "loading" | "ready" | "error" = "loading";
  let testing = false;
  const paintTool = ({ key, input, state, apply, check }: typeof toolRows[number]) => {
    const manual = toolchainOverride(key);
    const detected = toolState === "ready" ? toolchains.find(tc => tc.lang_key === key) : undefined;
    input.placeholder = detected?.binary ?? t("settings.tcAuto");
    const dirty = input.value.trim() !== manual;
    if (apply) apply.disabled = testing || toolState === "loading" || !dirty;
    if (check) check.disabled = testing || dirty || toolState === "loading" || !(manual || detected);
    if (apply && check) input.disabled = testing;
    state.textContent = manual ? t("settings.tcManual")
      : detected ? t("settings.tcAutoDetected", { path: detected.binary })
      : t(toolState === "loading" ? "common.loading" : toolState === "error" ? "common.error" : "settings.tcNoneDetected");
  };
  for (const row of toolRows) {
    const { key, input } = row;
    input.value = toolchainOverride(key);
    const { apply, check, result } = row;
    if (!apply || !check || !result) {
      input.onchange = () => {
        setToolchainOverride(key, input.value);
        input.value = toolchainOverride(key);
        paintTool(row);
      };
      continue;
    }
    input.oninput = () => { result.textContent = ""; paintTool(row); };
    // The native bridge registers manual paths with user confirmation. Never
    // register a candidate as a side effect of a check, or probe on page load.
    const perform = async (save: boolean) => {
      if (testing || disposed || (save ? apply : check).disabled) return;
      testing = true;
      toolButton.disabled = true;
      toolRows.forEach(paintTool);
      result.textContent = t("common.loading");
      try {
        if (save) {
          const path = input.value.trim();
          await cphSetOverride(key, path);
          setToolchainOverride(key, path);
          if (toolchainOverride(key) !== path) throw new Error(t("common.error"));
          result.textContent = "";
        } else {
          const results: string[] = [];
          const versions = key === "cpp" ? ["03", "11", "14", "17", "20"] : [""];
          for (const version of versions) {
            const name = version ? "C++" + version : "Python";
            const probe = await compileOnly(key, version ? "int main() { return 0; }" : "pass", version ? "c++" + version : undefined);
            if (disposed) return;
            results.push(name + ": " + t(probe.compile_ok && !probe.cancelled ? "settings.tcPass" : "settings.tcFail"));
            result.textContent = results.join(" · ");
            if (probe.cancelled) break;
          }
        }
      } catch (error) {
        if (!disposed) result.textContent = error instanceof Error ? error.message : String(error);
      } finally {
        testing = false;
        if (!disposed) { toolButton.disabled = false; toolRows.forEach(paintTool); }
      }
    };
    apply.onclick = () => perform(true);
    check.onclick = () => perform(false);
  }
  // pass #103 (Official parity): the Settings-level default submission language —
  // applied by the solve view to problems with no language stored in the draft, when
  // the problem allows it. Blank = no default (the last-used follow stands alone).
  const defaultLang = host.querySelector<HTMLSelectElement>("#tm-default-lang");
  if (defaultLang) defaultLang.onchange = () => write("delcc-tmath-default-lang", defaultLang.value);
  const toolButton = host.querySelector<HTMLButtonElement>('[data-action="tools"]')!;
  const toolSummary = host.querySelector<HTMLElement>("#tm-tools")!;
  let toolScan = 0;
  const scanTools = async (force: boolean) => {
    if (testing) return;
    const scan = ++toolScan;
    toolButton.disabled = force;
    toolSummary.textContent = t("common.loading");
    toolState = "loading";
    for (const row of toolRows) if (row.result) row.result.textContent = "";
    toolRows.forEach(paintTool);
    const current = () => !disposed && scan === toolScan;
    try {
      // Only explicit rescans bypass the shell and frontend caches.
      const detected = await (force ? forceRedetect() : detectOnce());
      if (!current()) return;
      toolchains = detected;
      toolState = "ready";
      toolSummary.innerHTML = detected.length ? detected.map(tool => `<p><b>${esc(tool.label)}</b> <code>${esc(tool.binary)}</code><br><span class="tm-muted">${esc(tool.version)}</span></p>`).join("") : empty("settings.noTools");
    } catch (e) {
      if (!current()) return;
      toolState = "error";
      toolSummary.innerHTML = errorBox(e);
    } finally {
      if (current()) {
        toolRows.forEach(paintTool);
        toolButton.disabled = false;
      }
    }
  };
  toolButton.onclick = () => scanTools(true);
  void scanTools(false);
  // diagnostics log: live view while Settings is open; copy/clear are manual
  const logView = host.querySelector<HTMLElement>("[data-log-view]")!;
  const unlog = onLog(() => { logView.textContent = formatEntries(logSnapshot()); });
  const logCopy = host.querySelector<HTMLButtonElement>('[data-action="log-copy"]')!;
  logCopy.onclick = () => void copyText(formatEntries(logSnapshot()), logCopy);
  const logClear = host.querySelector<HTMLButtonElement>('[data-action="log-clear"]')!;
  logClear.onclick = () => { clearLog(); logView.textContent = formatEntries(logSnapshot()); };
  const ghBtn = host.querySelector<HTMLButtonElement>('[data-action="open-github"]')!;
  ghBtn.onclick = () => void openExternal(REPO_URL);
  // pass #105 (MID-2a): tapping the version opens the Releases page — zero network, no
  // polling; the page itself is the source of truth for new binaries (GG mandate).
  const relBtn = host.querySelector<HTMLButtonElement>('[data-action="open-releases"]')!;
  relBtn.onclick = () => void openExternal(`${REPO_URL}/releases`);
  // pass #106: window identity — live-applied, persisted in its own keys, boot re-applies.
  const winTitle = host.querySelector<HTMLInputElement>("#tm-win-title")!;
  const iconState = host.querySelector<HTMLElement>("[data-icon-state]")!;
  let identityAction = 0;
  const startIdentity = () => {
    iconState.textContent = t("common.loading");
    return ++identityAction;
  };
  const finishIdentity = (action: number, message: string) => {
    if (!disposed && action === identityAction) iconState.textContent = message;
  };
  winTitle.onchange = async () => {
    const action = startIdentity();
    const pending = setWindowTitle(winTitle.value);
    winTitle.value = read(WINDOW_TITLE_KEY);
    finishIdentity(action, await pending === "applied" ? "" : t("common.error"));
  };
  // pass #127 (He): the sidebar footnote is user-customizable — empty restores the
  // default line; the change lands in the open shell immediately (same document) —
  // rendered through sanitizeFooterNote (pass #128: the footnote takes FORMATTING HTML,
  // DOMPurify-gated to a formatting-only allowlist, no links/images/attrs)
  const footerNote = host.querySelector<HTMLInputElement>("#tm-footer-note")!;
  footerNote.onchange = () => {
    const clean = footerNote.value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 240);
    footerNote.value = clean;
    write(FOOTER_NOTE_KEY, clean);
    // pass #140 (He: the note REPLACES the version info in the fine line when set — one
    // line, not two): the fine line shows the sanitized note when present, else the
    // edition · version fallback, exactly like the shell's render.
    const footer = document.querySelector<HTMLElement>(".tm-sidebar-footer [data-footnote-fine]");
    if (footer) footer.innerHTML = sanitizeFooterNote(clean) || `independent · ${esc(manifest.version)}`;
  };
  const winIcon = host.querySelector<HTMLInputElement>("#tm-win-icon")!;
  winIcon.onchange = async () => {
    const file = winIcon.files?.[0];
    if (!file) return;
    winIcon.value = "";
    const action = startIdentity();
    const result = await setWindowIcon(file);
    finishIdentity(action, result === "superseded" ? "" : t(result === "applied" ? "settings.identityApplied"
      : result === "tooBig" ? "settings.identityTooBig"
      : result === "storage" ? "settings.identityStorage"
      : result === "badIcon" ? "settings.identityBadIcon"
      : "common.error"));
  };
  host.querySelector<HTMLButtonElement>('[data-action="identity-reset"]')!.onclick = async () => {
    winIcon.value = "";
    const action = startIdentity();
    const pending = resetWindowIdentity();
    winTitle.value = read(WINDOW_TITLE_KEY);
    finishIdentity(action, t(await pending === "applied" ? "settings.identityCleared" : "common.error"));
  };
  return () => { disposed = true; stopUpdates(); unlog(); };
}
