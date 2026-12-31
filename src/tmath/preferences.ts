import { applyScheme } from "../lib/scheme";
import { setLocale, type Locale, LOCALES } from "../i18n";
import { setTimeFormat } from "./ui";

export interface Preferences {
  theme: "light" | "dark" | "system";
  backgroundColor: string;
  accentColor: string;
  animations: boolean;
  manualMedia: boolean;
  locale: Locale;
  timeFormat: "auto" | "12h" | "24h";
  statementFont: string;
  statementSize: number;
  editorFont: string;
  editorSize: number;
  minimap: boolean;
  wordWrap: boolean;
  uiScale: number;
  // pass #161 (He): the Debug Mode — the raw server-field tooltips, opt-in
  debugServerFields: boolean;
}
export function read(key: string, fallback = ""): string {
  try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}
// pass #141 (wave-8 W8-02): write() now reports honestly. It used to swallow every
// setItem failure and return void — callers that MUST persist (the draft store, the
// window icon) then read success into a silent loss. Best-effort callers may ignore
// the boolean; persistence-critical ones check it.
export function write(key: string, value: string): boolean {
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}
export function loadPreferences(): Preferences {
  let p: Partial<Preferences> = {};
  try { p = JSON.parse(read("delcc-tmath-preferences", "{}")) ?? {}; } catch { /* defaults */ }
  const locale = read("delcc-locale", "en-US") as Locale;
  return {
    theme: p.theme === "system" || p.theme === "dark" ? p.theme : read("delcc-scheme") === "dark" && !p.theme ? "dark" : "light",
    backgroundColor: typeof p.backgroundColor === "string" && /^#[0-9a-f]{6}$/i.test(p.backgroundColor) ? p.backgroundColor : "",
    accentColor: typeof p.accentColor === "string" && /^#[0-9a-f]{6}$/i.test(p.accentColor) ? p.accentColor : "",
    animations: p.animations !== false,
    manualMedia: p.manualMedia === true,
    locale: LOCALES.includes(locale) ? locale : "en-US",
    timeFormat: p.timeFormat === "12h" || p.timeFormat === "24h" ? p.timeFormat : "auto",
    statementFont: typeof p.statementFont === "string" ? p.statementFont : "__system__",
    statementSize: clamp(p.statementSize, 12, 28, 16),
    editorFont: typeof p.editorFont === "string" ? p.editorFont : "__sysmono__",
    editorSize: clamp(p.editorSize, 10, 28, 14),
    minimap: p.minimap ?? false, wordWrap: p.wordWrap ?? true,
    uiScale: clamp(p.uiScale, 80, 140, 100),
    debugServerFields: p.debugServerFields === true,
  };
}
export const clamp = (v: unknown, min: number, max: number, fallback: number) => typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
export const isHexColor = (value: string): boolean => /^#[0-9a-f]{6}$/i.test(value);
export const defaultBackgroundColor = (theme: Preferences["theme"]): string =>
  theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches) ? "#0f172a" : "#f5f7fb";
export const defaultAccentColor = (theme: Preferences["theme"]): string =>
  theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches) ? "#3979ed" : "#155fe8";

function primaryForeground(hex: string): string {
  const red = Number.parseInt(hex.slice(1, 3), 16);
  const green = Number.parseInt(hex.slice(3, 5), 16);
  const blue = Number.parseInt(hex.slice(5, 7), 16);
  return (red * 299 + green * 587 + blue * 114) / 1000 >= 150 ? "#0f172a" : "#ffffff";
}

function applyCustomColors(p: Preferences): void {
  const root = document.documentElement.style;
  if (isHexColor(p.backgroundColor)) root.setProperty("--tm-user-background", p.backgroundColor);
  else root.removeProperty("--tm-user-background");

  const accentVars = [
    "--tmath-primary", "--tmath-blue", "--tmath-ring", "--tmath-primary-foreground",
    "--tmath-accent", "--tmath-accent-foreground", "--tmath-selected-background", "--tmath-selected-border",
  ];
  if (!isHexColor(p.accentColor)) {
    accentVars.forEach(name => root.removeProperty(name));
    return;
  }
  const accent = p.accentColor;
  root.setProperty("--tmath-primary", accent);
  root.setProperty("--tmath-blue", accent);
  root.setProperty("--tmath-ring", accent);
  root.setProperty("--tmath-primary-foreground", primaryForeground(accent));
  root.setProperty("--tmath-accent", `color-mix(in srgb, ${accent} 14%, var(--tmath-card))`);
  root.setProperty("--tmath-accent-foreground", accent);
  root.setProperty("--tmath-selected-background", `color-mix(in srgb, ${accent} 10%, var(--tmath-card))`);
  root.setProperty("--tmath-selected-border", `color-mix(in srgb, ${accent} 42%, var(--tmath-border))`);
}
// pass #161 (He): the Debug Mode gate — read fresh at every render site (the
// settings toggle takes effect without a reload)
export function debugFieldsOn(): boolean {
  try {
    const p = JSON.parse(read("delcc-tmath-preferences", "{}")) ?? {};
    return p.debugServerFields === true;
  } catch { return false; }
}
// the OS-default stacks behind the "System" font options (Windows is the shipped platform)
export const SYSTEM_UI_STACK = 'system-ui, -apple-system, "Segoe UI", sans-serif';
export const SYSTEM_MONO_STACK = 'Consolas, "Cascadia Code", "Courier New", monospace';
export const resolveStatementFont = (f: string): string =>
  !f || f === "__system__" ? SYSTEM_UI_STACK : f.replace(/[;{}]/g, "");
export const resolveEditorFont = (f: string): string =>
  !f || f === "__default__" ? "Menlo, Consolas, \"Courier New\", monospace"
  : f === "__sysmono__" ? SYSTEM_MONO_STACK : f.replace(/[;{}]/g, "");
// pass #88: hour12 option for every locale-formatted clock (undefined = locale default)
export const hour12Opt = (tf: Preferences["timeFormat"]): { hour12?: boolean } =>
  tf === "12h" ? { hour12: true } : tf === "24h" ? { hour12: false } : {};
export function applyPreferences(p: Preferences): void {
  setTimeFormat(p.timeFormat);
  const dark = p.theme === "dark" || (p.theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  applyScheme("tmath", dark ? "dark" : "light");
  applyCustomColors(p);
  document.documentElement.toggleAttribute("data-reduce-motion", !p.animations);
  document.documentElement.toggleAttribute("data-manual-media", p.manualMedia);
  setLocale(p.locale);
  document.documentElement.lang = p.locale;
  document.documentElement.style.setProperty("--tm-statement-font", resolveStatementFont(p.statementFont));
  document.documentElement.style.setProperty("--tm-statement-size", `${p.statementSize}px`);
  document.documentElement.style.setProperty("--tm-editor-font", resolveEditorFont(p.editorFont));
  // pass #22: UI and statement fonts are ONE choice — the shell rides the statement font
  document.documentElement.style.setProperty("--tm-ui-font", "var(--tm-statement-font)");
  void applyUiScale(p.uiScale);
}

// pass #58 shipped UI scale as CSS zoom on <body> — REVERTED in #62 (He: the tmath tree
// stopped drawing entirely; the zoomed body box shrank inside the window with the dark
// background showing around it — WebView2 + zoom-on-body is a surface-sizing hazard).
// The redo rides TAURI'S NATIVE WEBVIEW ZOOM: compositor-level (the Ctrl+scroll class),
// every layout box untouched, Monaco hit-testing and sticky positioning unaffected.
export async function applyUiScale(scale: number): Promise<void> {
  try {
    const { getCurrentWebview } = await import("@tauri-apps/api/webview");
    const wv = getCurrentWebview();
    if (typeof wv.setZoom === "function") await wv.setZoom(scale / 100);
  } catch { /* plain-browser dev or missing permission — 100% stays */ }
}

// ---------- pass #106: window identity (title + icon) ----------
// They live in their OWN localStorage keys, not the preferences JSON: the icon is up to a
// few hundred KB of data URL and must not ride the object every save re-serializes.
export const WINDOW_TITLE_KEY = "delcc-window-title";
export const WINDOW_ICON_KEY = "delcc-window-icon";
// pass #127 (He): the sidebar footnote is user-customizable — empty falls back to the
// default "independent client" line; Settings → identity owns the field.
export const FOOTER_NOTE_KEY = "delcc-footer-note";
const IDENTITY_TITLE_MAX = 120;
const IDENTITY_FILE_MAX = 512 * 1024;
type IdentityIcon = { width: number; height: number; rgba: string };
type IdentityResult = "applied" | "native" | "storage";
type WindowIconResult = IdentityResult | "tooBig" | "badIcon" | "superseded";

let identityQueue = Promise.resolve();
let iconSelection = 0;
let identityRevision = 0;

// Keep native effects in order across settings remounts. Picked files are read
// outside this queue so reset does not wait for an obsolete upload.
function queueIdentity<T>(apply: () => Promise<T>): Promise<T> {
  const next = identityQueue.then(apply);
  identityQueue = next.then(() => undefined, () => undefined);
  return next;
}

async function applyWindowIdentity(title: string | null, icon: IdentityIcon | null, resetIcon = false): Promise<"applied" | "native"> {
  try {
    const { applyIdentity: invokeIdentity } = await import("../lib/transport");
    await invokeIdentity(title, icon, resetIcon);
    return "applied";
  } catch {
    return "native";
  }
}

// Any browser-decodable image (png/ico/jpeg/webp) → RGBA the Rust command accepts.
// Downscaled to ≤ 256 px on the long edge. Returns null when the browser can't decode it.
export async function iconToRgba(url: string): Promise<IdentityIcon | null> {
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    if (!img.naturalWidth || !img.naturalHeight) return null;
    const scale = Math.min(1, 256 / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    let bin = "";
    for (let i = 0; i < data.length; i += 0x8000) {
      bin += String.fromCharCode(...data.subarray(i, i + 0x8000));
    }
    return { width: w, height: h, rgba: btoa(bin) };
  } catch {
    return null;
  }
}

const cleanTitle = (raw: string): string =>
  raw.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, IDENTITY_TITLE_MAX);

// Applies the persisted identity (boot) — a no-op when nothing was customized. An
// unparseable stored icon is dropped back to the bundle icon instead of erroring.
export async function applyIdentity(): Promise<void> {
  const revision = identityRevision;
  const title = cleanTitle(read(WINDOW_TITLE_KEY));
  const iconUrl = read(WINDOW_ICON_KEY);
  if (!title && !iconUrl) return;
  await queueIdentity(async () => {
    if (revision !== identityRevision) return;
    const icon = iconUrl.startsWith("data:image/") ? await iconToRgba(iconUrl) : null;
    if (revision !== identityRevision) return;
    await applyWindowIdentity(title, icon, !icon);
  });
}

export async function setWindowTitle(raw: string): Promise<IdentityResult> {
  const title = cleanTitle(raw);
  if (!write(WINDOW_TITLE_KEY, title)) return "storage";
  // The queued title write follows boot restoration without cancelling its icon.
  return queueIdentity(() => applyWindowIdentity(title, null));
}

// Settings picker: validate a picked file's size, encode, persist, apply live.
export async function setWindowIcon(file: File): Promise<WindowIconResult> {
  const selection = ++iconSelection;
  if (file.size > IDENTITY_FILE_MAX) return "tooBig";
  const url = await new Promise<string>(resolve => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = reader.onabort = () => resolve("");
    reader.readAsDataURL(file);
  }).catch(() => "");
  if (selection !== iconSelection) return "superseded";
  if (!url.startsWith("data:image/")) return "badIcon";
  const rgba = await iconToRgba(url);
  if (selection !== iconSelection) return "superseded";
  if (!rgba) return "badIcon";
  return queueIdentity<WindowIconResult>(async () => {
    if (selection !== iconSelection) return "superseded";
    if (!write(WINDOW_ICON_KEY, url)) return "storage";
    ++identityRevision;
    return applyWindowIdentity(null, rgba);
  });
}

export async function resetWindowIdentity(): Promise<IdentityResult> {
  ++iconSelection;
  ++identityRevision;
  let storageFailed = false;
  for (const key of [WINDOW_TITLE_KEY, WINDOW_ICON_KEY]) {
    try { localStorage.removeItem(key); } catch { storageFailed = true; }
  }
  const applied = await queueIdentity(() => applyWindowIdentity("", null, true));
  return storageFailed ? "storage" : applied;
}
export function savePreferences(p: Preferences): void {
  write("delcc-tmath-preferences", JSON.stringify(p));
  write("delcc-locale", p.locale);
  write("delcc-scheme", p.theme === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : p.theme);
  applyPreferences(p);
}
