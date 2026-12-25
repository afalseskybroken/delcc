import * as monaco from "monaco-editor/esm/vs/editor/editor.api";
import "monaco-editor/esm/vs/editor/editor.all";
import "monaco-editor/esm/vs/basic-languages/cpp/cpp.contribution";
import "monaco-editor/esm/vs/basic-languages/python/python.contribution";
import "monaco-editor/esm/vs/basic-languages/java/java.contribution";
import "monaco-editor/esm/vs/basic-languages/rust/rust.contribution";
import "monaco-editor/esm/vs/basic-languages/go/go.contribution";
import "monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution";
import "monaco-editor/esm/vs/basic-languages/kotlin/kotlin.contribution";
import "monaco-editor/esm/vs/basic-languages/pascal/pascal.contribution";
import "monaco-editor/esm/vs/basic-languages/csharp/csharp.contribution";
import EditorWorker from "../lib/editor-worker"; // pass #129 (P4): one worker-import owner — see editor-worker.ts for the audit misread
import { monacoLang } from "../lib/langmap";
import { resolveEditorFont, type Preferences } from "./preferences";

(self as any).MonacoEnvironment = { getWorker: () => new EditorWorker() };

// The view owns both editor and model; the legacy singleton is untouched.
export function createEditor(host: HTMLElement, value: string, language: string,
  preferences: Preferences, onChange: () => void) {
  const model = monaco.editor.createModel(value, monacoLang(language));
  let editor: monaco.editor.IStandaloneCodeEditor | undefined;
  let listener: monaco.IDisposable | undefined;
  let observer: MutationObserver | undefined;
  let disposed = false;
  // Monaco caches fallback widths even after a webfont replaces them. Refresh
  // those widths when initial or later font loads finish, preserving the model,
  // cursor and undo history. A disposed view must not refresh a later editor.
  const refreshFontMetrics = () => {
    if (disposed || !editor) return;
    monaco.editor.remeasureFonts();
    editor.render(true);
  };
  let debugDecor: string[] = []; // pass #106: the debugger's current-line decoration ids
  try {
    editor = monaco.editor.create(host, {
    model, automaticLayout: true, theme: document.documentElement.classList.contains("dark") ? "vs-dark" : "vs",
    fontFamily: resolveEditorFont(preferences.editorFont), fontSize: preferences.editorSize,
    minimap: { enabled: preferences.minimap }, wordWrap: preferences.wordWrap ? "on" : "off",
    tabSize: 4, scrollBeyondLastLine: false, ariaLabel: host.getAttribute("aria-label") ?? "",
    });
    listener = editor.onDidChangeModelContent(onChange);
    document.fonts.addEventListener("loadingdone", refreshFontMetrics);
    void document.fonts.ready.then(refreshFontMetrics, () => {});
    observer = new MutationObserver(() => { if (!disposed) monaco.editor.setTheme(document.documentElement.classList.contains("dark") ? "vs-dark" : "vs"); });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  } catch (error) {
    disposed = true;
    document.fonts.removeEventListener("loadingdone", refreshFontMetrics);
    observer?.disconnect(); listener?.dispose();
    try { editor?.dispose(); } finally { model.dispose(); }
    throw error;
  }
  return {
    getValue: () => model.getValue(),
    markForbidden: (words: readonly string[], message: string) => {
      if (disposed) return;
      const markers: monaco.editor.IMarkerData[] = [];
      const code = model.getValue();
      // Match literal, overlapping substrings. Only rendering is capped; the
      // solver checks the entire source independently of editor availability.
      for (const word of words) {
        if (!word) continue;
        for (let i = code.indexOf(word); i !== -1; i = code.indexOf(word, i + 1)) {
          const start = model.getPositionAt(i), end = model.getPositionAt(i + word.length);
          markers.push({ severity: monaco.MarkerSeverity.Error, message: message + ": " + word,
            startLineNumber: start.lineNumber, startColumn: start.column,
            endLineNumber: end.lineNumber, endColumn: end.column });
          if (markers.length >= 500) break;
        }
        if (markers.length >= 500) break;
      }
      monaco.editor.setModelMarkers(model, "forbidden-words", markers);
    },
    runAction: (action: "undo" | "redo" | "findReplace") => {
      if (disposed || !editor) return;
      editor.focus();
      const command = action === "findReplace" ? "editor.action.startFindReplaceAction" : action;
      editor.trigger("tm-editor-toolbar",command,null);
    },
    // Switching syntax on this draft keeps the cursor and undo history. Loading
    // another draft replaces its document, even if both drafts have equal text.
    setLanguage: (key: string, source?: string) => {
      if (disposed) throw new Error("Editor is disposed");
      monaco.editor.setModelLanguage(model, monacoLang(key));
      if (disposed) throw new Error("Editor was disposed during language change");
      if (source !== undefined) model.setValue(source);
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      document.fonts.removeEventListener("loadingdone", refreshFontMetrics);
      observer?.disconnect(); listener?.dispose();
      try { editor?.dispose(); } finally { if (!model.isDisposed()) model.dispose(); }
    },
    // pass #106: the debugger's current-line highlight. No-op without Monaco (the fallback
    // textarea path): the panel itself carries the line number, so nothing is lost.
    debugLine: (line: number | null) => {
      if (disposed || !editor) return;
      const max = model.getLineCount();
      debugDecor = editor.deltaDecorations(debugDecor, line !== null && line >= 1 && line <= max ? [{
        range: new monaco.Range(line, 1, line, 1),
        options: { isWholeLine: true, className: "tm-debug-line" },
      }] : []);
      // pass #125 (He, the stepping-experience pick): a highlight off-screen is a blind
      // step — every stop centers its line, so the eye lands where the debugger is.
      if (line !== null && line >= 1 && line <= max) editor.revealLineInCenter(line);
    },
  };
}
