// Offline regressions for Settings state, rescan refreshes, and window identity races.
// The source functions run in a small VM harness; no shell bridge or network is used.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(repo, 'package.json'));
const ts = require('typescript');
const readSource = file => fs.readFileSync(path.join(repo, file), 'utf8');
const compile = code => ts.transpileModule(code, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
}).outputText;
const sourceFile = file => ts.createSourceFile(file, readSource(file), ts.ScriptTarget.Latest, true);
function declaration(file, name) {
  const sf = sourceFile(file);
  const node = sf.statements.find(s =>
    (ts.isFunctionDeclaration(s) || ts.isVariableStatement(s)) &&
    (ts.isFunctionDeclaration(s) ? s.name?.text === name :
      s.declarationList.declarations.some(d => ts.isIdentifier(d.name) && d.name.text === name)));
  assert.ok(node, `${file}: ${name}`);
  return node.getText(sf);
}
function fn(file, name, environment) {
  const sf = sourceFile(file);
  let node;
  function walk(n) {
    if (!node && ts.isFunctionDeclaration(n) && n.name?.text === name) node = n;
    ts.forEachChild(n, walk);
  }
  walk(sf);
  assert.ok(node, `${file}: ${name}`);
  const code = `${node.getText(sf)}\n${name};`;
  return vm.runInNewContext(compile(code), { exports: {}, module: { exports: {} }, ...environment });
}
const deferred = () => {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
};
const settle = () => new Promise(resolve => setImmediate(resolve));
let checks = 0;
async function test(name, run) { await run(); checks++; console.log(`PASS ${name}`); }

function identityHarness({ rejectApply = false, decode = () => Promise.resolve({ width: 1, height: 1, rgba: 'AA==' }) } = {}) {
  const stored = new Map();
  const calls = [];
  const readers = [];
  const keys = { title: 'delcc-window-title', icon: 'delcc-window-icon' };
  const state = `${declaration('src/tmath/preferences.ts', 'identityQueue')}\n${declaration('src/tmath/preferences.ts', 'iconSelection')}\n${declaration('src/tmath/preferences.ts', 'identityRevision')}`;
  const snippet = [
    state,
    declaration('src/tmath/preferences.ts', 'IDENTITY_TITLE_MAX'),
    declaration('src/tmath/preferences.ts', 'IDENTITY_FILE_MAX'),
    `const WINDOW_TITLE_KEY = ${JSON.stringify(keys.title)};`,
    `const WINDOW_ICON_KEY = ${JSON.stringify(keys.icon)};`,
    declaration('src/tmath/preferences.ts', 'queueIdentity'),
    declaration('src/tmath/preferences.ts', 'applyWindowIdentity'),
    declaration('src/tmath/preferences.ts', 'cleanTitle'),
    declaration('src/tmath/preferences.ts', 'applyIdentity'),
    declaration('src/tmath/preferences.ts', 'setWindowTitle'),
    declaration('src/tmath/preferences.ts', 'setWindowIcon'),
    declaration('src/tmath/preferences.ts', 'resetWindowIdentity'),
    '({ applyIdentity, setWindowTitle, setWindowIcon, resetWindowIdentity })',
  ].join('\n');
  class Reader {
    constructor() { readers.push(this); this.result = null; }
    readAsDataURL(file) { this.file = file; }
  }
  const context = {
    exports: {}, module: { exports: {} },
    FileReader: Reader,
    stored,
    localStorage: {
      removeItem(key) { stored.delete(key); },
    },
    read(key) { return stored.get(key) ?? ''; },
    write(key, value) { stored.set(key, value); return true; },
    iconToRgba: decode,
    require(id) {
      assert.equal(id, '../lib/transport');
      return { applyIdentity: async (...args) => {
        calls.push(args);
        if (rejectApply) throw new Error('native identity rejected');
      } };
    },
  };
  const api = vm.runInNewContext(compile(snippet), context);
  return {
    api, calls, readers, stored, keys,
    finishRead(fileId, data = `data:image/png;base64,${fileId}`) {
      const reader = readers.findLast(item => item.file?.id === fileId);
      assert.ok(reader, `FileReader started for ${fileId}`);
      reader.result = data;
      reader.onload();
      return reader;
    },
  };
}

await test('Reset cancels an icon upload still decoding', async () => {
  const gate = deferred();
  const h = identityHarness({ decode: () => gate.promise });
  const pendingUpload = h.api.setWindowIcon({ id: 'slow-icon.png', size: 12 });
  h.finishRead('slow-icon.png');
  await settle();
  const reset = await h.api.resetWindowIdentity();
  assert.equal(reset, 'applied');
  assert.equal(h.stored.has(h.keys.icon), false);
  assert.equal(h.calls.length, 1);
  assert.deepEqual([...h.calls[0]], ['', null, true]);
  gate.resolve({ width: 1, height: 1, rgba: 'AA==' });
  assert.equal(await pendingUpload, 'superseded');
  assert.equal(h.stored.has(h.keys.icon), false);
  assert.equal(h.calls.length, 1, 'the obsolete icon never reaches native identity');
});

await test('A title change during boot preserves restoration of the saved icon', async () => {
  const gate = deferred();
  const h = identityHarness({ decode: () => gate.promise });
  h.stored.set(h.keys.title, 'old title');
  h.stored.set(h.keys.icon, 'data:image/png;base64,saved');
  const restoring = h.api.applyIdentity();
  await settle();
  const changingTitle = h.api.setWindowTitle('new title');
  gate.resolve({ width: 1, height: 1, rgba: 'AA==' });
  await restoring;
  assert.equal(await changingTitle, 'applied');
  assert.equal(h.calls.length, 2);
  assert.equal(h.calls[0][1].rgba, 'AA==', 'boot still restores the saved icon');
  assert.deepEqual([...h.calls[1]], ['new title', null, false]);
  assert.equal(h.stored.get(h.keys.title), 'new title');
});

await test('A rejected native icon apply settles with an error result', async () => {
  const h = identityHarness({ rejectApply: true });
  const pending = h.api.setWindowIcon({ id: 'rejected.png', size: 12 });
  h.finishRead('rejected.png');
  assert.equal(await pending, 'native');
  assert.equal(h.calls.length, 1);
});

function settingsHarness() {
  const elements = new Map();
  const get = selector => {
    if (!elements.has(selector)) elements.set(selector, {
      id: selector.startsWith('#') ? selector.slice(1) : '',
      value: '', checked: false, textContent: '', innerHTML: '', placeholder: '',
      disabled: false, style: {}, files: null, onclick: null, onchange: null, addEventListener() {}, append() {}, closest() { return this; }, matches() { return false; },
    });
    return elements.get(selector);
  };
  const byId = id => get(`#${id}`);
  Object.assign(byId('tm-theme'), { value: 'dark' });
  Object.assign(byId('tm-background'), { value: '#0f172a' });
  Object.assign(byId('tm-accent'), { value: '#155fe8' });
  Object.assign(byId('tm-locale'), { value: 'en-US' });
  Object.assign(byId('tm-timefmt'), { value: 'auto' });
  Object.assign(byId('tm-scale'), { value: '100' });
  Object.assign(byId('tm-statement-font'), { value: '__system__' });
  Object.assign(byId('tm-editor-font'), { value: '__sysmono__' });
  Object.assign(byId('tm-statement-size'), { value: '16', valueAsNumber: 16 });
  Object.assign(byId('tm-editor-size'), { value: '14', valueAsNumber: 14 });
  for (const id of ['tm-wrap', 'tm-minimap', 'tm-animations', 'tm-debug-fields']) byId(id).checked = false;
  const controls = ['tm-theme', 'tm-background', 'tm-accent', 'tm-animations', 'tm-locale', 'tm-timefmt', 'tm-scale', 'tm-statement-font', 'tm-editor-font', 'tm-statement-size', 'tm-editor-size', 'tm-wrap', 'tm-minimap', 'tm-debug-fields'].map(byId);
  const host = {
    innerHTML: '',
    querySelector: get,
    querySelectorAll: () => controls,
  };
  const initial = deferred();
  const rescan = deferred();
  const saved = [];
  const overrides = Object.create(null);
  const files = {};
  const prefs = {
    theme: 'light', backgroundColor: '', accentColor: '', animations: true, locale: 'en-US', timeFormat: 'auto', statementFont: '__system__', statementSize: 16,
    editorFont: '__sysmono__', editorSize: 14, minimap: false, wordWrap: true, uiScale: 100, debugServerFields: false,
  };
  const render = fn('src/tmath/settings.ts', 'renderSettings', {
    STATEMENT_FONTS: [['__system__', 'System'], ['Arial', 'Arial']],
    EDITOR_FONTS: [['__sysmono__', 'System'], ['Consolas', 'Consolas']],
    t: (key, vars = {}) => `${key}${vars.path ? `:${vars.path}` : ''}`,
    text: key => key,
    esc: value => String(value ?? ''),
    button: (key, action) => `<button data-action="${action}">${key}</button>`,
    errorBox: error => `error:${String(error)}`,
    empty: key => `empty:${key}`,
    copyText: async () => {}, sanitizeFooterNote: value => value,
    LOCALES: ['en-US'], clientVersion: () => '',
    systemFonts: async () => [], openExternal: async () => {},
    cphSupported: () => true,
    toolchainOverride: key => overrides[key] ?? '',
    setToolchainOverride: (key, value) => { overrides[key] = value.trim(); },
    cphSetOverride: async (key, path) => files.apply(key, path),
    compileOnly: async (...args) => files.check(...args),
    CPH_LANGS: [{ key: 'cpp', label: 'C++' }, { key: 'python', label: 'Python' }, { key: 'rust', label: 'Rust' }],
    detectOnce: () => initial.promise,
    forceRedetect: () => rescan.promise,
    LANG_DISPLAY: {},
    logSnapshot: () => [], clearLog() {}, onLog: () => () => {}, formatEntries: () => '',
    applyPreferences() {}, read: () => '', write: () => true, savePreferences: p => saved.push({ ...p }),
    clamp: (v, min, max, fallback) => typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback,
    isHexColor: value => /^#[0-9a-f]{6}$/i.test(value), defaultBackgroundColor: theme => theme === 'dark' ? '#0f172a' : '#f5f7fb', defaultAccentColor: theme => theme === 'dark' ? '#3979ed' : '#155fe8',
    setWindowTitle: async () => 'applied', setWindowIcon: async file => files.icon(file),
    resetWindowIdentity: async () => files.reset(),
    FOOTER_NOTE_KEY: 'delcc-footer-note', WINDOW_TITLE_KEY: 'delcc-window-title',
    manifest: { version: '0.3.63-alpha' }, navigator: { userAgent: 'Windows' }, window: {},
    document: { querySelector: () => null, createElement: () => ({ innerHTML: '', className: '' }) },
    mountUpdateSettings: () => () => {},
  });
  const dispose = render(host, prefs, () => {});
  return { host, get, byId, initial, rescan, saved, overrides, prefs, files, dispose };
}

await test('Settings clamps displayed fields and updates editor preview immediately', () => {
  const h = settingsHarness();
  const statement = h.byId('tm-statement-size');
  const editor = h.byId('tm-editor-size');
  statement.value = '99'; statement.valueAsNumber = 99; statement.onchange();
  editor.value = '4'; editor.valueAsNumber = 4; editor.onchange();
  assert.equal(statement.value, '28');
  assert.equal(editor.value, '10');
  assert.equal(h.get('.tm-preview pre').style.fontSize, '10px');
  assert.equal(h.saved.at(-1).statementSize, 28);
  assert.equal(h.saved.at(-1).editorSize, 10);
  h.dispose();
});

await test('Rejected identity changes replace Loading with an error status', async () => {
  const h = settingsHarness();
  h.files.icon = async () => 'native';
  h.files.reset = async () => 'native';
  const picker = h.byId('tm-win-icon');
  picker.files = [{ name: 'bad-native.png' }];
  await picker.onchange();
  assert.equal(h.get('[data-icon-state]').textContent, 'common.error');
  await h.get('[data-action="identity-reset"]').onclick();
  assert.equal(h.get('[data-icon-state]').textContent, 'common.error');
  h.dispose();
});

await test('A rescan refreshes summaries, placeholders, and all language status rows', async () => {
  const h = settingsHarness();
  const summary = h.get('#tm-tools');
  const cpp = h.byId('tm-tc-cpp');
  const python = h.byId('tm-tc-python');
  const rust = h.byId('tm-tc-rust');
  assert.equal(cpp.placeholder, 'settings.tcAuto');
  assert.equal(h.get('[data-tc-state="cpp"]').textContent, 'common.loading');
  h.initial.resolve([{ lang_key: 'python', label: 'Python', binary: 'C:/Python/python.exe', version: '3.14' }]);
  await settle();
  assert.match(summary.innerHTML, /C:\/Python\/python\.exe/);
  assert.equal(python.placeholder, 'C:/Python/python.exe');
  assert.equal(h.get('[data-tc-state="cpp"]').textContent, 'settings.tcNoneDetected');
  const button = h.get('[data-action="tools"]');
  const pendingRescan = button.onclick();
  assert.equal(h.get('[data-tc-state="cpp"]').textContent, 'common.loading');
  assert.equal(h.get('[data-tc-state="python"]').textContent, 'common.loading');
  assert.equal(h.get('[data-tc-state="rust"]').textContent, 'common.loading');
  h.rescan.resolve([{ lang_key: 'rust', label: 'Rust', binary: 'C:/Rust/rustc.exe', version: '1.90' }]);
  await pendingRescan;
  assert.match(summary.innerHTML, /C:\/Rust\/rustc\.exe/);
  assert.equal(python.placeholder, 'settings.tcAuto');
  assert.equal(h.get('[data-tc-state="python"]').textContent, 'settings.tcNoneDetected');
  assert.equal(h.get('[data-tc-state="cpp"]').textContent, 'settings.tcNoneDetected');
  assert.equal(rust.placeholder, 'C:/Rust/rustc.exe');
  assert.equal(h.get('[data-tc-state="rust"]').textContent, 'settings.tcAutoDetected:C:/Rust/rustc.exe');
  h.dispose();
});

await test('manual paths require Apply; standards checks are explicit, serial and stop on disposal', async () => {
  const h = settingsHarness(), checked = [], applied = [];
  h.initial.resolve([{ lang_key: 'cpp', binary: 'auto' }]);
  h.files.apply = async (...args) => applied.push(args);
  h.files.check = async (key, code, std) => {
    checked.push(std);
    return { compile_ok: std !== 'c++20' };
  };
  await settle();
  const path = h.byId('tm-tc-cpp'), check = h.get('[data-tc-check="cpp"]');
  path.value = 'manual'; path.oninput();
  assert.equal(check.disabled, true);
  assert.deepEqual(applied, []);
  await h.get('[data-tc-apply="cpp"]').onclick();
  assert.deepEqual(applied, [['cpp', 'manual']]);
  assert.equal(h.overrides.cpp, 'manual');
  assert.equal(check.disabled, false);
  assert.deepEqual(checked, []);
  await check.onclick();
  assert.deepEqual(checked, ['c++03','c++11','c++14','c++17','c++20']);
  assert.match(h.get('[data-tc-result="cpp"]').textContent, /C\+\+20: settings.tcFail/);
  const pending = check.onclick();
  h.dispose(); await pending;
  assert.equal(checked.length, 6);
});

console.log(`\n${checks} Settings UI checks passed.`);
