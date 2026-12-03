// The locally persisted scene owns both elements and referenced image files.
import { createRoot, type Root } from "react-dom/client";
import { createElement } from "react";
import { t } from "../i18n";
import "@excalidraw/excalidraw/index.css";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { BinaryFiles } from "@excalidraw/excalidraw/types";

const SCENE_KEY = "delcc-sketch-scene";
const MAX_SCENE_CHARS = 16 * 1024 * 1024;
const MAX_ELEMENTS = 10_000;
const MAX_FILES = 128;
type Scene = { version: 2; elements: readonly ExcalidrawElement[]; files: BinaryFiles };
let root: Root | null = null;
let hostEl: HTMLElement | null = null;
let generation = 0;
// Recovery policy: retain one latest live snapshot by reference until this app
// instance closes, including work above the durable limits. Do not copy/history
// image payloads or replace rejected work with the previous persisted scene. The
// user can reduce it or use Excalidraw's export before leaving the app.
let latestScene: Scene | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let saveFailed = false;

export function normalizeSketchScene(value: unknown): Scene | null {
  if (!value || typeof value !== "object") return null;
  const data = value as Record<string, unknown>;
  if (!Array.isArray(data.elements) || data.elements.length > MAX_ELEMENTS) return null;
  if (!data.elements.every(e => e && typeof e === "object" && typeof e.id === "string" && e.id.length <= 128 && typeof e.type === "string")) return null;
  const files: BinaryFiles = {};
  const rawFiles = data.files;
  if (rawFiles != null && (typeof rawFiles !== "object" || Array.isArray(rawFiles))) return null;
  const entries = Object.entries(rawFiles ?? {});
  if (entries.length > MAX_FILES) return null;
  let size = 0;
  for (const [id, rawFile] of entries) {
    if (!rawFile || typeof rawFile !== "object" || !id || id.length > 128 || id === "__proto__" || id === "constructor" || id === "prototype") return null;
    const file = rawFile as Record<string, unknown>;
    if (file.id !== id || typeof file.mimeType !== "string" || !/^image\/[a-zA-Z0-9.+-]+$/.test(file.mimeType)
      || typeof file.dataURL !== "string" || !file.dataURL.startsWith(`data:${file.mimeType};base64,`)
      || !Number.isFinite(file.created)) return null;
    size += file.dataURL.length;
    if (size > MAX_SCENE_CHARS) return null;
    files[id] = { id, mimeType: file.mimeType, dataURL: file.dataURL, created: file.created,
      ...(typeof file.lastRetrieved === "number" && Number.isFinite(file.lastRetrieved) ? { lastRetrieved: file.lastRetrieved } : {}) } as BinaryFiles[string];
  }
  return { version: 2, elements: data.elements as ExcalidrawElement[], files };
}

function status(): void {
  if (!hostEl) return;
  let label = hostEl.parentElement?.querySelector<HTMLElement>("[data-sketch-save-status]");
  if (!label) {
    label = document.createElement("p");
    label.dataset.sketchSaveStatus = "";
    label.className = "tm-error";
    label.setAttribute("role", "status");
    hostEl.insertAdjacentElement("afterend", label);
  }
  label.hidden = !saveFailed;
  label.textContent = saveFailed ? t("problem.unsaved") : "";
}

function loadScene(): Scene | null {
  if (latestScene) return latestScene;
  try {
    const raw = localStorage.getItem(SCENE_KEY);
    if (!raw || raw.length > MAX_SCENE_CHARS) return null;
    latestScene = normalizeSketchScene(JSON.parse(raw));
    if (latestScene?.elements.some(e => e.type === "image" && !e.isDeleted && (!e.fileId || !latestScene!.files[e.fileId]))) saveFailed = true;
    return latestScene;
  } catch { return null; }
}

function flushSave(): void {
  if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
  if (!latestScene) return;
  try {
    const scene = normalizeSketchScene(latestScene);
    if (!scene) throw new Error("scene recovery exceeds durable limits");
    const raw = JSON.stringify(scene);
    if (raw.length > MAX_SCENE_CHARS) throw new Error("scene size limit");
    if (scene.elements.some(e => e.type === "image" && !e.isDeleted && (!e.fileId || !scene.files[e.fileId]))) throw new Error("missing image file");
    localStorage.setItem(SCENE_KEY, raw);
    saveFailed = false;
  } catch { saveFailed = true; }
  status();
}

function scheduleSave(elements: readonly ExcalidrawElement[], files: BinaryFiles): void {
  latestScene = { version: 2, elements, files };
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  if (!normalizeSketchScene(latestScene)) { saveFailed = true; status(); return; }
  saveTimer = setTimeout(flushSave, 500);
}

window.addEventListener("beforeunload", event => {
  if (!saveFailed && !saveTimer) return;
  flushSave();
  if (saveFailed) { event.preventDefault(); event.returnValue = ""; }
});

// pass #164 (wave-11 W11-L18): the font loader's last-resort fallback is the esm.sh
// CDN (verified in the installed chunk: ASSETS_FALLBACK_URL is pushed UNCONDITIONALLY
// after any configured asset paths). Pointing EXCALIDRAW_ASSET_PATH at the app's OWN
// same-origin copy (public/excalidraw/fonts — the five core families, 0.3 MB) makes
// the shipped fonts load from 'self' (CSP font-src 'self' data:) and keeps the CDN
// unreachable in the shipped app (the CSP refuses it — the miss falls to system
// fonts). Browser-dev (no CSP) may still fetch the CDN for the SKIPPED families
// (Xiaolai CJK / Virgil / Lilita — 13 MB+ of subsets not worth shipping): disclosed
// in SECURITY.md, dev-only.
if (typeof (window as { EXCALIDRAW_ASSET_PATH?: unknown }).EXCALIDRAW_ASSET_PATH !== "string") {
  (window as { EXCALIDRAW_ASSET_PATH?: string }).EXCALIDRAW_ASSET_PATH =
    new URL("excalidraw/", document.baseURI).href;
}

async function render(dark: boolean): Promise<void> {
  const ownerRoot = root, ownerHost = hostEl, ownerGeneration = generation;
  if (!ownerRoot || !ownerHost) return;
  const { Excalidraw } = await import("@excalidraw/excalidraw");
  if (root !== ownerRoot || hostEl !== ownerHost || generation !== ownerGeneration) return;
  const saved = loadScene();
  ownerRoot.render(createElement(Excalidraw, {
    theme: dark ? "dark" : "light",
    initialData: saved ? { elements: saved.elements, files: saved.files } : undefined,
    onChange: (elements: readonly ExcalidrawElement[], _appState: unknown, files: BinaryFiles) => {
      if (root === ownerRoot && generation === ownerGeneration) scheduleSave(elements, files);
    },
    gridModeEnabled: false,
  }));
  status();
}

export async function mountSketch(host: HTMLElement, dark: boolean): Promise<void> {
  if (root && hostEl !== host) unmountSketch();
  if (!root) { hostEl = host; root = createRoot(host); generation++; }
  await render(dark);
}

export async function updateSketchTheme(dark: boolean): Promise<void> { await render(dark); }

export function unmountSketch(host?: HTMLElement): void {
  if (host && hostEl !== host) return;
  generation++;
  flushSave();
  root?.unmount();
  root = null;
  hostEl = null;
}
