// Offline behavior tests: production declarations, controlled APIs and time, real DOM.
// No application boot or judge traffic. Uses the installed system Chrome.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(repo, 'package.json'));
const ts = require('typescript');
import { launchTestBrowser } from './test-process.mjs';
const APP = 'src/tmath/app.ts';
const compile = value => ts.transpileModule(value, { compilerOptions: {
  target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
} }).outputText;
const parse = file => ts.createSourceFile(file, fs.readFileSync(path.join(repo, file), 'utf8'), ts.ScriptTarget.Latest, true);
function named(file, name) {
  const sf = parse(file);
  let found;
  const visit = node => {
    if (!found && node.name?.getText(sf) === name &&
      (ts.isMethodDeclaration(node) || ts.isFunctionDeclaration(node) || ts.isVariableDeclaration(node))) found = node;
    ts.forEachChild(node, visit);
  };
  visit(sf);
  assert.ok(found, file + ': ' + name);
  return { node: found, sf };
}
function method(name) {
  const { node, sf } = named(APP, name);
  return compile((node.modifiers?.some(m => m.kind === ts.SyntaxKind.AsyncKeyword) ? 'async ' : '') + 'function ' + name + '(' + node.parameters.map(p => p.getText(sf)).join(',') + ') ' + node.body.getText(sf) + '\nreturn ' + name + ';');
}
function moduleFactory(file, name) {
  const sf = parse(file);
  return compile(sf.statements.filter(n => !ts.isImportDeclaration(n)).map(n => n.getText(sf)).join('\n')) + '\nreturn ' + name + ';';
}
const code = Object.fromEntries(['syncContestState', 'workspace', 'solve', 'dropProblemsIndex', 'warmProblemsIndex', 'sweepWalk', 'sweepPage', 'rankings', 'fetchAllUsers', 'hydrateRankingsCache'].map(name => [name, method(name)]));
code.shell = method('shell');
code.go = method('go');
code.problems = method('problems');
code.submissions = method('submissions');
{
  const file = 'src/main.ts';
  const declarations = ['MATH_HINT', 'MATH_DISPLAY_RE', 'MATH_INLINE_RE', 'collectMath'].map(name => {
    const { node, sf } = named(file, name);
    return ts.isVariableDeclaration(node) ? node.parent.parent.getText(sf) : node.getText(sf);
  });
  code.legacyMath = compile('let stmtMath = [];\n' + declarations.join('\n'))
    + '\nreturn root => { collectMath(root); return stmtMath.map(({raw, display}) => ({raw, display})); };';
  const {node, sf} = named('src/tmath/solve.ts', 'confirmSubmit');
  code.confirmSubmit = compile(node.getText(sf)) + '\nreturn confirmSubmit;';
}
code.homework = moduleFactory('src/tmath/homework.ts', 'mountHomework');
code.community = moduleFactory('src/tmath/community.ts', 'mountCommunity');
{
  const { node, sf } = named(APP, 'submissions');
  const feed = [...node.body.statements].find(statement => ts.isTryStatement(statement));
  const statements = [...(feed ? feed.tryBlock.statements : node.body.statements)];
  const start = statements.findIndex(s => s.getText(sf).startsWith('let refreshInFlight'));
  assert.ok(start >= 0, 'submission refresh lifecycle has ownership state');
  code.submissionRefresh = compile('return function () {' + statements.slice(start).map(s => s.getText(sf)).join('\n') + '\nreturn {quietRefresh}; };');
}
const browser = await launchTestBrowser();
let checks = 0;
const diagnostics = [];
async function test(name, run) {
  if (process.env.AUDIT_WORKSPACE_ONLY && !name.includes(process.env.AUDIT_WORKSPACE_ONLY)) return;
  const page = await browser.newPage();
  page.on('pageerror', error => diagnostics.push(name + ': ' + error));
  await page.route('**/*', route => { diagnostics.push(name + ': unexpected request ' + route.request().url()); return route.abort(); });
  try {
    await page.setContent('<main id="fixture"></main>');
    await page.evaluate(source => {
      const h = window.h = { code: source, host: document.querySelector('#fixture'), now: 1_700_000_000_000, session: 1, timers: new Map(), storage: new Map(), navigations: [], errors: [] };
      let nextTimer = 0;
      h.defer = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
      h.flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
      h.timer = delay => [...h.timers.entries()].find(([, value]) => value.delay === delay);
      h.fire = id => { const timer = h.timers.get(id); if (!timer) throw Error('missing timer ' + id); if (!timer.repeat) h.timers.delete(id); timer.fn(); };
      h.clock = {
        setTimeout(fn, delay) { const id = ++nextTimer; h.timers.set(id, { fn, delay, due: h.now + delay, repeat: false }); return id; },
        clearTimeout(id) { h.timers.delete(id); },
        setInterval(fn, delay) { const id = ++nextTimer; h.timers.set(id, { fn, delay, repeat: true }); return id; },
        clearInterval(id) { h.timers.delete(id); }, getSelection: () => null,
      };
      h.hidden = false;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => h.hidden });
      class FakeDate extends Date { static now() { return h.now; } }
      class ApiError extends Error { constructor(status) { super('HTTP ' + status); this.status = status; } }
      const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      h.env = overrides => ({
        exports: {}, api: {}, auth: { accessToken: () => 'offline-fixture', sessionVersion: () => h.session },
        ApiError, Date: FakeDate, window: h.clock, document, location: { hash: '#/problems' },
        list: value => Array.isArray(value) ? value : Array.isArray(value?.items) ? value.items : [],
        read: (key, fallback = '') => h.storage.get(key) ?? fallback, write: (key, value) => { h.storage.set(key, value); return true; },
        t: (key, vars = {}) => key + (Object.keys(vars).length ? ':' + Object.values(vars).join('|') : ''),
        text: (key, vars = {}) => esc(key + (Object.keys(vars).length ? ':' + Object.values(vars).join('|') : '')),
        esc, button: (key, action) => '<button data-action="' + action + '">' + key + '</button>',
        empty: (key = 'common.empty') => '<p>' + key + '</p>', loading: () => '<p>Loading</p>',
        errorBox: error => '<p role="alert">' + esc(error.message ?? error) + '</p>', date: value => String(value ?? ''),
        logInfo() {}, logError: error => h.errors.push(error), attachDebug() {}, spaceFeed() {},
        PAGE_SIZE: 20, getLocale: () => 'en-US', ratingStyle: () => '', fmtRateCol: String, ...overrides,
      });
      h.make = (name, env = {}) => { const scope = h.env(env); return new Function(...Object.keys(scope), h.code[name])(...Object.values(scope)); };
      h.homeworkContext = overrides => ({ view: 'list', params: new URLSearchParams(), activeContest: '', username: 'alice', preferences: {},
        navigate: params => h.navigations.push(params), returnToContest() {}, mountSolve: () => () => {}, detailHtml: () => '', wireCaseToggles() {}, ...overrides });
      h.communityContext = overrides => ({ view: 'community', params: new URLSearchParams(), contestKey: 'c1', participationId: 2, username: 'alice', navigate: params => h.navigations.push(params), ...overrides });
    }, code);
    await run(page);
    assert.deepEqual(await page.evaluate(() => h.errors), [], 'no unexpected source error logs');
    checks++;
    console.log('PASS ' + name);
  } finally { await page.close(); }
}
try {
  await test('ordinary problem pages fetch fresh progress without warming a catalogue; submissions invalidate old index', async page => {
    const result = await page.evaluate(async () => {
      let warm = 0, current = 'attempted', calls = 0;
      const stale = { complete: true, items: [{code:'A',name:'old',types:[],user_progress:'unattempted'}], solved: new Set(), attempted: new Set() };
      const app = { user: {username:'alice'}, stopped: false, problemsIndex: stale, problemsIndexOwner:'alice', problemsIndexAt:h.now, problemsSweep:null,
        warmProblemsIndex() { warm++; return Promise.resolve(); }, pageTitle: () => '', pager() {} };
      app.dropProblemsIndex = h.make('dropProblemsIndex');
      const problems = h.make('problems', { api: { problems:async()=>{calls++;return[{code:'A',name:'fresh',types:[],user_progress:current}];}, topics:async()=>[] }, zipDebug() {} });
      await problems.call(app,h.host,new URLSearchParams(),()=>true);
      const first = h.host.querySelector('tbody tr').className;
      h.make('go',{location:{hash:'#/problems'}}).call(app,'submissions');
      const cleared = app.problemsIndex === null; current='solved';
      await problems.call(app,h.host,new URLSearchParams(),()=>true);
      return {warm,calls,first,second:h.host.querySelector('tbody tr').className,cleared,name:h.host.querySelector('tbody tr a').textContent};
    });
    assert.deepEqual(result,{warm:0,calls:2,first:'tm-row-attempted',second:'tm-row-solved',cleared:true,name:'fresh'});
  });

  await test('legacy math keeps mixed source order, code exclusions and false-positive text nodes', async page => {
    const result = await page.evaluate(() => {
      h.host.innerHTML = String.raw`<p>before \(a\) middle $$b$$ after \(c\)</p><pre>\(skip\)</pre><code>$$code$$</code><p>only a dollar $ here</p>`;
      const matches = h.make('legacyMath')(h.host);
      return {matches,spans:[...h.host.querySelectorAll('.dmath')].map(e=>e.textContent),code:h.host.querySelector('code').textContent,pre:h.host.querySelector('pre').textContent,last:h.host.lastElementChild.textContent};
    });
    assert.deepEqual(result.matches,[{raw:'a',display:false},{raw:'b',display:true},{raw:'c',display:false}]);
    assert.deepEqual(result.spans,['a','b','c']);assert.equal(result.code,'$$code$$');assert.equal(result.pre,String.raw`\(skip\)`);assert.equal(result.last,'only a dollar $ here');
  });

  await test('uncertain public or homework resend requires an explicit history acknowledgement', async page => {
    const result = await page.evaluate(() => {
      let posted = 0,acknowledged;
      h.make('confirmSubmit',{host:h.host,submitting:false,debugging:false,debugBusy:false,disposed:false,ownsSession:()=>true,switchingLanguage:false,language:'PY3',pendingLoading:false,pendingBusy:false,noReceiptInFlight:false,noReceiptBlocked:false,noReceiptAttempt:{id:'attempt-owned-at-confirm'},violates:()=>false,source:()=> 'print(1)',contestEligible:()=>true,problem:{name:'A'},args:{code:'A'},unresolved:false,uncertainWithoutReceipt:true,submit:id=>{posted++;acknowledged=id;}})();
      const yes=h.host.querySelector('[data-confirm=yes]'),ack=h.host.querySelector('[data-history-checked]');
      const initial=yes.disabled;yes.click();const before=posted;ack.checked=true;ack.dispatchEvent(new Event('change'));yes.click();
      return {initial,before,posted,acknowledged};
    });
    assert.deepEqual(result,{initial:true,before:0,posted:1,acknowledged:'attempt-owned-at-confirm'});
  });

  await test('contest startup rejects late account, participation and disposed completions', async page => {
    const result = await page.evaluate(async () => {
      const results = [];
      for (const outcome of ['current', 'session', 'new-contest', 'stopped']) {
        const held = h.defer();
        const app = { contest: null, part: null, stopped: false, route: 'contests', go: (...args) => h.navigations.push(args) };
        const sync = h.make('syncContestState', { api: { currentContest: () => held.promise } });
        const pending = sync.call(app);
        if (outcome === 'session') h.session++;
        if (outcome === 'new-contest') { app.contest = { key: 'newer' }; app.part = 22; }
        if (outcome === 'stopped') app.stopped = true;
        held.resolve({ key: 'old', participation_id: 11 }); await pending;
        results.push([outcome, app.contest?.key ?? null, app.part, h.navigations.splice(0).length]);
      }
      return results;
    });
    assert.deepEqual(result, [['current', 'old', 11, 1], ['session', null, null, 0], ['new-contest', 'newer', 22, 0], ['stopped', null, null, 0]]);
  });

  await test('submission warning manager survives history failure and fences acknowledgement ownership', async page => {
    const result = await page.evaluate(async () => {
      const first={id:'attempt-a',owner:'alice',scope:'homework:inaccessible',problemCode:'<lost>',createdAt:1};
      const second={...first,id:'attempt-b',scope:'public',problemCode:'B'};
      let rows=[{attempt:first,inFlight:false},{attempt:second,inFlight:true}],session=1,acks=0,posts=0,feedCalls=0;
      const listeners=new Set(),held=h.defer(),navigations=[];
      const app={user:{username:'alice'},contest:null,disposeView:null,go:(...args)=>navigations.push(args),render(){}};
      const submissions=h.make('submissions',{auth:{sessionVersion:()=>session,accessToken:()=> 'fixture'},
        listUnreceiptedSubmissions:async()=>rows.map(row=>structuredClone(row)),
        onUnreceiptedSubmissionChange:(_scope,listener)=>{listeners.add(listener);return()=>listeners.delete(listener);},
        acknowledgeUnreceiptedSubmission:async(scope,id)=>{acks++;if(id!==scope.id)throw Error('wrong attempt');await held.promise;rows=rows.filter(row=>row.attempt.id!==id);},
        listPendingSubmissionIntents:async()=>[],SUBS_FILTERS_KEY:'filters',SUBS_RESULTS:[],
        api:{submissions:async()=>{feedCalls++;throw Error('history unavailable');},submitPublic:async()=>{posts++;}},
        window:{...h.clock,confirm:()=>true},errorText:error=>error.message,
      });
      await submissions.call(app,h.host,new URLSearchParams(),()=>true);await h.flush();
      const manager=h.host.querySelector('[data-unreceipted-manager]');
      const available=!!manager&&!manager.hidden&&manager.textContent.includes('inaccessible')&&h.host.textContent.includes('history unavailable');
      const noMarkup=manager.querySelector('lost')===null;
      const buttons=manager.querySelectorAll('[data-unreceipted-acknowledge]');
      const busyBlocked=buttons[1].disabled;buttons[1].click();
      manager.querySelector('[data-unreceipted-history]').click();
      buttons[0].click();buttons[0].click();await h.flush();const oneAck=acks;
      const snapshot=manager.innerHTML;session++;app.user={username:'bob'};
      held.resolve();await h.flush();const noStalePaint=manager.innerHTML===snapshot;
      for(const listener of[...listeners])listener();await h.flush();
      const noForeignPaint=manager.innerHTML===snapshot;app.disposeView();
      return{available,noMarkup,busyBlocked,oneAck,noStalePaint,noForeignPaint,listeners:listeners.size,posts,feedCalls,navigations};
    });
    assert.deepEqual(result,{available:true,noMarkup:true,busyBlocked:true,oneAck:1,noStalePaint:true,noForeignPaint:true,listeners:0,posts:0,feedCalls:1,navigations:[['homework',{view:'history',contest:'inaccessible',problem:'<lost>'}]]});
  });

  await test('Workspace restores the selected tab after Rankings and the solver submission redirect', async page => {
    const result = await page.evaluate(async () => {
      const calls = [], selections = [], routes = [];
      let solver, participation_id = 7, problems = [{code: 'A'}, {code: 'B'}];
      const location = { hash: '#/workspace?contest=c1' };
      const api = { async workspace(_token, key, opening) {
        calls.push([key, opening ?? null]);
        return { contest: {key}, participation_id, problems };
      } };
      const noop = () => '';
      const app = {
        host: h.host, prefs: {}, contest: null, part: null, route: 'workspace', serverClockTicker: 1,
        wireThemeMenus: noop, bindBanner: noop, paintUpdateDot: noop, paintServerClock: noop,
        scoreClass: noop, scoreText: noop, probLabel: p => p.code,
        go: h.make('go', {location}),
        dropProblemsIndex: h.make('dropProblemsIndex'),
        shell: h.make('shell', {titles: {}, navIcons: {}, releaseDebugPin: noop, brand: noop, phIcon: noop,
          sanitizeFooterNote: noop, FOOTER_NOTE_KEY: 'footer', manifest: {}, themeMenuHtml: noop, avatarHtml: noop, cachedAvatar: noop}),
        solve: h.make('solve', { mountSolve: (_host, args) => { solver = args; return noop; } }),
        workspace: h.make('workspace', {api}),
      };
      const render = async () => {
        app.disposeView?.(); app.disposeView = null;
        const [route, query] = location.hash.slice(2).split('?');
        app.route = route; routes.push(route); app.shell();
        if (route !== 'workspace') return;
        await app.workspace(h.host.querySelector('#tm-content'), new URLSearchParams(query), () => true);
        selections.push([solver.code, h.host.querySelector('.tm-contest-tab.active')?.dataset.code, solver.participationId]);
      };
      const click = async selector => { h.host.querySelector(selector).click(); await render(); };
      await render();
      await click('[data-code="B"]');
      await click('[data-route="rankings"]');
      participation_id = 8;
      await click('[data-route="workspace"]');
      solver.onSubmissions(); await render();
      await click('[data-route="workspace"]');
      await click('[data-action="refresh-problems"]');
      await click('[data-route="rankings"]');
      problems = [{code:'A'}];
      await click('[data-route="workspace"]');
      const saved = h.storage.get('delcc-contest-last:c1');
      problems = [{code:'X'}, {code:'Y'}]; participation_id = 9;
      location.hash = '#/workspace?contest=c2&code=Y'; await render();
      participation_id = null;
      h.fire(h.timer(20_000)[0]); await h.flush();
      return {calls, selections, routes, saved, exit: [location.hash, app.part, app.contest, h.timers.size]};
    });
    assert.deepEqual(result.routes, ['workspace','workspace','rankings','workspace','submissions','workspace','workspace','rankings','workspace','workspace']);
    assert.deepEqual(result.selections, [['A','A',7],['B','B',7],['B','B',8],['B','B',8],['B','B',8],['A','A',8],['Y','Y',9]]);
    assert.deepEqual(result.calls, [
      ['c1',null], ['c1',{participation_id:7,problem_code:'B'}], ['c1',null], ['c1',null],
      ['c1',{participation_id:8,problem_code:'B'}], ['c1',null], ['c2',null], ['c2',null],
    ]);
    assert.equal(result.saved, 'A');
    assert.deepEqual(result.exit, ['#/contests', null, null, 0]);
  });

  await test('contest clock starts on server time and deadline extension cancels pending expiry', async page => {
    const result = await page.evaluate(async () => {
      const initial = { contest: { key: 'c1', name: 'Contest', is_exam_contest: true }, participation: { id: 7 }, problems: [], server_time: new Date(h.now - 60_000).toISOString(), deadline_at: new Date(h.now - 30_000).toISOString() };
      const pending = [], calls = [];
      const api = { workspace() { calls.push('workspace'); if (calls.length === 1) return Promise.resolve(initial); const d = h.defer(); pending.push(d); return d.promise; }, contestProblems: async () => [] };
      const app = { contest: null, part: null, host: { querySelector: () => h.host }, shell() {}, go: (...args) => h.navigations.push(args), disposeView: null };
      await h.make('workspace', { api }).call(app, h.host, new URLSearchParams('contest=c1'), () => true);
      const initialClock = h.host.querySelector('[data-clock]').textContent;
      const toggle = h.host.querySelector('[data-exam-toggle]');
      toggle.click();
      const collapsed = toggle.getAttribute('aria-expanded') === 'false' && toggle.classList.contains('danger');
      h.now += 30_000; h.fire(h.timer(1000)[0]);
      const expired = Boolean(h.timer(1500));
      const poll = h.timer(20_000)[0]; h.fire(poll); h.fire(poll);
      const during = calls.length;
      pending.shift().resolve({ participation_id: 8, server_time: new Date(h.now).toISOString(), deadline_at: new Date(h.now + 120_000).toISOString() }); await h.flush();
      const renewed = { part: app.part, clock: h.host.querySelector('[data-clock]').textContent, expiry: Boolean(h.timer(1500)) };
      app.disposeView();
      return { initialClock, collapsed, expired, during, renewed, timers: h.timers.size, navigations: h.navigations };
    });
    assert.equal(result.initialClock, '00:00:30'); assert.equal(result.expired, true);
    assert.equal(result.collapsed, true);
    assert.equal(result.during, 2, 'slow workspace poll prevents another dispatch');
    assert.deepEqual(result.renewed, { part: 8, clock: '00:02:00', expiry: false });
    assert.equal(result.timers, 0); assert.deepEqual(result.navigations, []);
  });

  await test('mounted solver resolves renewed participation at submit time and rejects another contest', async page => {
    const result = await page.evaluate(() => {
      let args, disposed = 0;
      const app = { contest: { key: 'c1' }, part: 7, user: { username: 'alice' }, prefs: {}, disposeView: () => disposed++, go() {} };
      h.make('solve', { mountSolve: (_host, value) => { args = value; return () => disposed++; } }).call(app, h.host, 'A', 'c1');
      const first = args.participationId; app.part = 8; const renewed = args.participationId;
      app.contest = { key: 'c2' }; const other = args.participationId; app.disposeView();
      return { first, renewed, other, disposed };
    });
    assert.deepEqual(result, { first: 7, renewed: 8, other: null, disposed: 2 });
  });

  await test('superseded problem scan cannot publish rows or clear replacement callbacks', async page => {
    const result = await page.evaluate(async () => {
      const walks = [];
      const app = { stopped: false, user: null, generation: 1, route: 'problems', problemsAttempts: 0, problemsIndexOwner: null, problemsSweep: null, problemsProgress: [], problemsIndexTotal: 0, render() {},
        sweepWalk(_cap, _path, _token, onPage, _size, current) { const d = h.defer(); walks.push({ ...d, onPage, current }); return d.promise; } };
      app.dropProblemsIndex = h.make('dropProblemsIndex'); app.warmProblemsIndex = h.make('warmProblemsIndex');
      const old = app.warmProblemsIndex(); app.dropProblemsIndex(); const newer = app.warmProblemsIndex();
      app.problemsProgress.push(() => {});
      walks[0].onPage([{ code: 'old', name: 'Old' }]); walks[0].resolve({ failures: 0, stopped: true }); await old;
      const stale = { total: app.problemsIndexTotal, callbacks: app.problemsProgress.length, active: app.problemsSweep === newer, oldCurrent: walks[0].current(), newCurrent: walks[1].current() };
      walks[1].onPage([{ code: 'new', name: 'New' }]); walks[1].resolve({ failures: 0, stopped: true }); await newer;
      return { stale, rows: app.problemsIndex.items.map(row => row.code), complete: app.problemsIndex.complete };
    });
    assert.deepEqual(result.stale, { total: 0, callbacks: 1, active: true, oldCurrent: false, newCurrent: true });
    assert.deepEqual(result.rows, ['new']); assert.equal(result.complete, true);
  });

  await test('failed page walks stop dispatch and obsolete pacer waiters release without requests', async page => {
    const result = await page.evaluate(async () => {
      let calls = 0;
      const app = { stopped: false, pacer: { cap: 1 }, sweepPage: async () => { calls++; throw Error('offline'); } };
      const walk = await h.make('sweepWalk').call(app, 500, String, 'fixture', () => { throw Error('must not publish'); });
      const held = h.defer(), releases = []; let requests = 0;
      const obsolete = h.make('sweepPage', { raw: () => { requests++; return []; } }).call({ pacer: { acquire: () => held.promise, release: value => releases.push(value) } }, '/problems', 'fixture', () => false);
      held.resolve(); await obsolete;
      return { calls, walk, requests, releases };
    });
    assert.deepEqual(result, { calls: 1, walk: { failures: 1, stopped: true }, requests: 0, releases: [false] });
  });

  await test('incomplete ranking scan restores populated server page two and global filter scope', async page => {
    const result = await page.evaluate(async () => {
      h.storage.set('delcc-rankings-sort', 'points:desc');
      const rows = [{ username: 'page-two-a', points: 3 }, { username: 'page-two-b', points: 2 }], pager = [];
      const app = { contest: { key: 'c1' }, rankingsAll: null, pageTitle: () => '', hydrateRankingsCache: () => false,
        async fetchAllUsers(progress) { progress([{ username: 'partial', points: 999 }]); return [{ username: 'partial', points: 999 }]; },
        pager: (...args) => pager.push(args.slice(1).map(value => value instanceof URLSearchParams ? value.toString() : value)), go: (...args) => h.navigations.push(args) };
      await h.make('rankings', { raw: async () => rows, location: { hash: '#/rankings?scope=global&page=2' } }).call(app, h.host, () => true);
      const names = [...h.host.querySelectorAll('tbody tr')].map(row => row.dataset.profile);
      const positions = [...h.host.querySelectorAll('tbody tr td:first-child')].map(cell => cell.textContent);
      const warning = h.host.querySelector('[data-rankings-busy]').textContent;
      h.host.querySelector('input[name=search]').value = ' alice ';
      h.host.querySelector('form').dispatchEvent(new Event('submit', { cancelable: true }));
      return { names, positions, warning, pager: pager.at(-1), navigation: h.navigations.at(-1), timers: h.timers.size };
    });
    assert.deepEqual(result.names, ['page-two-a', 'page-two-b']); assert.deepEqual(result.positions, ['21', '22']);
    assert.equal(result.warning, 'rankings.sortUnavailable');
    assert.deepEqual(result.navigation, ['rankings', { scope: 'global', search: 'alice' }]);
    assert.deepEqual(result.pager.slice(0, 2), [2, 2]); assert.equal(result.timers, 0);
  });

  await test('ranking cache requires complete scan and rejects future or expired timestamps', async page => {
    const result = await page.evaluate(async () => {
      const outcomes = [];
      for (const complete of [false, true]) {
        h.storage.clear();
        const app = { stopped: false, rankingsAll: null, rankingsProgress: [], rankingsSweep: null, sweepWalk: async (_cap, _path, _token, onPage) => { onPage([{ username: 'alice', points: 1, problem_count: 2 }]); return { stopped: complete, failures: 0 }; } };
        await h.make('fetchAllUsers').call(app); await h.flush();
        outcomes.push({ complete, cached: Boolean(app.rankingsAll), persisted: h.storage.has('delcc-rankings-cache'), pending: Boolean(app.rankingsSweep) });
      }
      const valid = { username: 'alice', display_name: '', rating: null, points: 1, problem_count: 2 };
      const hydrate = h.make('hydrateRankingsCache'), freshness = [];
      for (const age of [-1, 0, 900_000, 900_001]) {
        h.storage.set('delcc-rankings-cache', JSON.stringify({ t: h.now - age, rows: [valid] })); freshness.push(hydrate.call({ rankingsAll: null }));
      }
      return { outcomes, freshness };
    });
    assert.deepEqual(result.outcomes, [{ complete: false, cached: false, persisted: false, pending: false }, { complete: true, cached: true, persisted: true, pending: false }]);
    assert.deepEqual(result.freshness, [false, true, true, false]);
  });

  await test('homework rows keep contest identity, scoped search reaches server, details wire feedback', async page => {
    const result = await page.evaluate(async () => {
      const calls = [], item = contest => ({ code: 'A', name: 'Problem ' + contest, contest_key: contest, contest_name: contest, points: 1, user_progress: 'none', submission_count: 0, can_submit: true });
      const api = { homework: async (_token, params) => { calls.push(params); return { items: [item('c1'), item('c2')], has_more: false }; }, homeworkContext: async () => { throw Error('scoped search must use filtered list'); }, homeworkSubmission: async () => ({ id: 3, contest_key: 'c2', problem: 'A', is_terminal: true }) };
      const mount = h.make('homework', { api }); mount(h.host, h.homeworkContext()); await h.flush();
      h.host.querySelectorAll('[data-hw-code]')[1].click(); const chosen = h.navigations.at(-1);
      mount(h.host, h.homeworkContext({ params: new URLSearchParams('contest=c2&search=addition') })); await h.flush();
      let toggled = 0;
      mount(h.host, h.homeworkContext({ view: 'detail', params: new URLSearchParams('contest=c2&sub=3'),
        detailHtml: () => '<button data-feedback>Feedback</button><div data-feedback-body hidden>Expected</div>',
        wireCaseToggles: scope => { scope.querySelector('[data-feedback]').onclick = () => { toggled++; scope.querySelector('[data-feedback-body]').hidden = false; }; } }));
      await h.flush(); h.host.querySelector('[data-feedback]').click();
      return { chosen, search: calls.at(-1), toggled, visible: !h.host.querySelector('[data-feedback-body]').hidden };
    });
    assert.deepEqual(result.chosen, { contest: 'c2', code: 'A', view: 'problem' });
    assert.deepEqual(result.search, { page: 1, page_size: 20, search: 'addition', contest: 'c2' });
    assert.equal(result.toggled, 1); assert.equal(result.visible, true);
  });

  await test('homework history polls after settlement, keeps filter edits, stops on terminal or disposal', async page => {
    const result = await page.evaluate(async () => {
      const requests = [];
      const mount = h.make('homework', { api: { homeworkSubmissions() { const d = h.defer(); requests.push(d); return d.promise; } } });
      const stop = mount(h.host, h.homeworkContext({ view: 'history', params: new URLSearchParams('contest=c2&problem=A') }));
      await h.flush(); const initialTimers = h.timers.size;
      requests[0].resolve({ items: [{ id: 1, problem: 'A', is_terminal: false }], has_more: false }); await h.flush();
      h.host.querySelector('[data-hw-code]').click(); const problemTarget = h.navigations.at(-1);
      const input = h.host.querySelector('input[name=problem]'); input.value = 'typing';
      h.fire(h.timer(10_000)[0]); await h.flush(); const pendingTimers = h.timers.size;
      requests[1].resolve({ items: [{ id: 1, problem: 'A', is_terminal: true }], has_more: false }); await h.flush();
      const retained = input === h.host.querySelector('input[name=problem]') && input.value === 'typing';
      const terminalTimers = h.timers.size; stop();
      const late = mount(h.host, h.homeworkContext({ view: 'history', params: new URLSearchParams('contest=c2') }));
      late(); h.host.innerHTML = '<p>Replacement</p>';
      requests[2].resolve({ items: [{ id: 2, is_terminal: false }], has_more: false }); await h.flush();
      return { initialTimers, pendingTimers, retained, terminalTimers, finalTimers: h.timers.size, html: h.host.innerHTML, requests: requests.length, problemTarget };
    });
    assert.deepEqual(result, { initialTimers: 0, pendingTimers: 0, retained: true, terminalTimers: 0, finalTimers: 0, html: '<p>Replacement</p>', requests: 3, problemTarget: { contest: 'c2', code: 'A', view: 'problem' } });
  });

  await test('community class columns align and independent pagers preserve filters and mutations', async page => {
    const result = await page.evaluate(async () => {
      const calls = [], request = h.defer();
      const api = { problemClasses: async (_token, params) => { calls.push(['classes', params]); return { items: [{ id: 1, name: 'One' }, { name: 'Two', id: 2, extra: 'value' }], has_more: true }; },
        problemClassRequests: async (_token, params) => { calls.push(['requests', params]); return { items: [{ id: 8, reason: 'Please' }], has_more: true }; },
        problemClassRequest: (...args) => { calls.push(['request', ...args]); return request.promise; } };
      h.make('community', { api })(h.host, h.communityContext({ params: new URLSearchParams('section=classes&page=2&requests=3') })); await h.flush();
      const table = h.host.querySelector('table');
      const rows = [...table.querySelectorAll('tbody tr')].map(row => [...row.children].map(cell => cell.textContent));
      const headers = [...table.querySelectorAll('thead th')].map(cell => cell.textContent);
      const pagers = h.host.querySelectorAll('.tm-hw-pager'); pagers[0].lastElementChild.click(); pagers[1].lastElementChild.click();
      const form = h.host.querySelector('[data-class-request]'); form.querySelector('[name=class_id]').value = '5';
      form.dispatchEvent(new Event('submit', { cancelable: true })); form.dispatchEvent(new Event('submit', { cancelable: true }));
      const pending = form.querySelector('button').disabled; request.reject(Error('try again')); await h.flush();
      return { headers, rows, reads: calls.slice(0, 2), mutations: calls.filter(c => c[0] === 'request').length, pending, recovered: !form.querySelector('button').disabled, navigations: h.navigations, busy: h.host.querySelector('.tm-card').hasAttribute('aria-busy') };
    });
    assert.deepEqual(result.headers, ['id', 'name', 'extra']); assert.deepEqual(result.rows, [['1', 'One', ''], ['2', 'Two', 'value']]);
    assert.deepEqual(result.reads, [['classes', { page: 2, page_size: 20 }], ['requests', { page: 3, page_size: 20 }]]);
    assert.deepEqual(result.navigations, [{ section: 'classes', page: '3', requests: '3' }, { section: 'classes', page: '2', requests: '4' }]);
    assert.equal(result.mutations, 1); assert.equal(result.pending, true); assert.equal(result.recovered, true); assert.equal(result.busy, false);
  });

  await test('share mutations serialize revision zero and mismatched source cannot render', async page => {
    const result = await page.evaluate(async () => {
      const held = h.defer(), calls = [];
      const api = { codeShareState: async () => ({ revision: 0, active: true, can_share_code: true, can_view_shared_codes: true, contest_key: 'c1' }),
        codeShares: async () => ({ items: [{ student_id: 4, revision: 0, username: 'bob', problem_code: 'A' }], has_more: false }),
        putCodeShare: (_token, key, body) => { calls.push(['put', key, body]); return held.promise; }, stopCodeShare: () => { calls.push(['stop']); return Promise.resolve(); },
        codeShare: async (_token, contest, student, revision) => { calls.push(['source', contest, student, revision]); return { student_id: student, revision: revision + 1, contest_key: contest, source: 'WRONG SOURCE' }; } };
      const stop = h.make('community', { api })(h.host, h.communityContext({ view: 'share' })); await h.flush();
      const form = h.host.querySelector('[data-share-form]'); form.querySelector('[name=code]').value = 'A'; form.querySelector('[name=source]').value = 'print(1)';
      form.dispatchEvent(new Event('submit', { cancelable: true })); h.host.querySelector('[data-action=share-stop]').onclick();
      const busy = [...h.host.querySelectorAll('.tm-share-own button')].every(button => button.disabled);
      held.resolve(); await h.flush(); h.host.querySelector('[data-share-open]').click(); await h.flush();
      const body = h.host.textContent; stop();
      return { calls, busy, wrong: body.includes('WRONG SOURCE'), error: body.includes('errors.invalid'), back: Boolean(h.host.querySelector('[data-action=share-back]')) };
    });
    assert.equal(result.calls.filter(call => call[0] === 'put').length, 1); assert.equal(result.calls.filter(call => call[0] === 'stop').length, 0);
    assert.equal(result.calls[0][2].expected_revision, 0); assert.deepEqual(result.calls[1], ['source', 'c1', 4, 0]);
    assert.equal(result.busy, true); assert.equal(result.wrong, false); assert.equal(result.error, true); assert.equal(result.back, true);
  });

  await test('submission refresh coalesces signals, catches hidden updates and disposes streams', async page => {
    const result = await page.evaluate(async () => {
      const pending = [], paints = [], streams = []; let alive = true, closes = 0;
      const env = { alive: () => alive, isContestScope: false, contestKey: '', scopeRaw: 'global', page: 1, pageSize: 20, serverScope: '', serverProblem: '', serverUser: '', result: '',
        historyWanted: false, historyHasMore: false, normHistory: value => value,
        host: h.host, params: new URLSearchParams(), applyContestFilters: value => value, refine: async value => value,
        api: { submissions() { const d = h.defer(); pending.push(d); return d.promise; } },
        openSubmissionStream: async (_kind, _token, handlers) => { streams.push(handlers); return { close() { closes++; } }; } };
      const scope = h.env(env);
      // Add only the enclosing render's row storage and paint sinks. Refresh and
      // stream lifecycle statements remain source-extracted, without replacements.
      const body = h.code.submissionRefresh.replace('return function () {', 'return function () { let rows = []; const paintRows = () => capture(rows.map(row => row.id)); const pageView = () => rows;');
      const run = new Function(...Object.keys(scope), 'capture', body)(...Object.values(scope), ids => paints.push(ids));
      const app = { contest: null, part: null, pager() {}, disposeView: null }; const actions = run.call(app); await h.flush();
      streams[0].onReady(); streams[0].onUpdate(); streams[0].onUpdate(); streams[0].onUpdate(); await h.flush(); const overlap = pending.length;
      pending[0].resolve([{ id: 1 }]); await h.flush();
      const trailing = h.timer(1500); h.now += 1500; h.fire(trailing[0]); await h.flush(); const followup = pending.length;
      pending[1].resolve([{ id: 2 }]); await h.flush();
      h.hidden = true; streams[0].onUpdate(); await h.flush(); const hiddenCalls = pending.length;
      h.hidden = false; document.dispatchEvent(new Event('visibilitychange')); await h.flush();
      h.now += 1500; h.fire(h.timer(1500)[0]); await h.flush(); pending[2].resolve([{ id: 3 }]); await h.flush();
      streams[0].onUpdate(); await h.flush();
      h.now += 1500; h.fire(h.timer(1500)[0]); await h.flush();
      alive = false; app.disposeView(); pending[3].resolve([{ id: 4 }]); await h.flush();
      document.dispatchEvent(new Event('visibilitychange')); await h.flush();
      return { overlap, followup, hiddenCalls, calls: pending.length, paints, closes, timers: h.timers.size, refreshCallable: typeof actions.quietRefresh };
    });
    assert.deepEqual(result, { overlap: 1, followup: 2, hiddenCalls: 2, calls: 4, paints: [[1], [2], [3]], closes: 1, timers: 0, refreshCallable: 'function' });
  });
  await test('contest history refresh retains has_more and only refreshes pending history, without participation streams', async page => {
    const result = await page.evaluate(async () => {
      const calls = [], totals = [], pendingPayloads = [
        { items: [{ submission_id: 41, is_terminal: false }], has_more: true },
        { items: [{ submission_id: 42, is_terminal: true }], has_more: false },
      ]; let opens = 0, starts = 0, stops = 0, disposed = false;
      const env = { alive: () => !disposed, isContestScope: true, contestKey: 'fixture', scopeRaw: 'contest:fixture', page: 2, pageSize: 20,
        serverScope: '', serverProblem: '', serverUser: '', result: '', historyWanted: true, historyHasMore: true,
        normHistory: value => ({ id: value.submission_id }), applyContestFilters: value => value,
        host: h.host, params: new URLSearchParams(),
        api: { contestSubmissionHistory: async (_token, key, paging) => { calls.push([key, paging]); return pendingPayloads.shift(); }, contestSubmissions: () => { throw Error('wrong feed'); } },
        openSubmissionStream: async () => { opens++; return { close() {} }; },
      };
      const scope = h.env(env);
      const body = h.code.submissionRefresh.replace('return function () {', 'return function () { let rows = []; const paintRows = () => {}; const pageView = () => rows;');
      const app = { contest: { key: 'different' }, part: 7, pager: (_host, _page, _visible, _params, _size, total) => totals.push(total), disposeView: null };
      const actions = new Function(...Object.keys(scope), body)(...Object.values(scope)).call(app);
      await h.flush(); await actions.quietRefresh(); await h.flush();
      const timer = h.timer(15_000);
      const participationPoll = !!h.timer(10_000);
      h.now += 15_000; h.fire(timer[0]); await h.flush();
      const rescheduled = !!h.timer(15_000);
      disposed = true; app.disposeView?.();
      return { calls, totals, opens, participationPoll, rescheduled };
    });
    assert.deepEqual(result.calls, [['fixture', { page: 2, page_size: 20 }], ['fixture', { page: 2, page_size: 20 }]]);
    assert.deepEqual(result.totals, [41, 41, 40]); assert.equal(result.opens, 0);
    assert.equal(result.participationPoll, false); assert.equal(result.rescheduled, false);
  });
  await test('fast sequential stream bursts preserve trailing state and bound request starts', async page => {
    const result = await page.evaluate(async () => {
      const origin = h.now, starts = [], paints = [], streams = []; let live = true, current = 0;
      const env = { alive: () => live, isContestScope: false, contestKey: '', scopeRaw: 'public', page: 1, pageSize: 20, serverScope: '', serverProblem: '', serverUser: '', result: '',
        historyWanted: false, historyHasMore: false, normHistory: value => value,
        host: h.host, params: new URLSearchParams(), applyContestFilters: value => value, refine: async value => value,
        api: { submissions() { starts.push(h.now - origin); return Promise.resolve([{ id: current }]); } },
        openSubmissionStream: async (_kind, _token, handlers) => { streams.push(handlers); return { close() {} }; } };
      const scope = h.env(env);
      const body = h.code.submissionRefresh.replace('return function () {', 'return function () { let rows = []; const paintRows = () => capture(rows.map(row => row.id)); const pageView = () => rows;');
      const run = new Function(...Object.keys(scope), 'capture', body)(...Object.values(scope), ids => paints.push(ids));
      const app = { contest: null, part: null, pager() {}, disposeView: null }; run.call(app); await h.flush(); streams[0].onReady();
      const advance = async milliseconds => {
        const end = h.now + milliseconds;
        for (let count = 0; count < 100; count++) {
          const ready = [...h.timers.entries()].filter(([, timer]) => !timer.repeat && timer.due <= end).sort((a, b) => a[1].due - b[1].due)[0];
          if (!ready) { h.now = end; await h.flush(); return; }
          h.now = ready[1].due; h.fire(ready[0]); await h.flush();
        }
        throw Error('unexpected retry timer loop');
      };
      streams[0].onUpdate(); await h.flush();
      for (let next = 1; next <= 14; next++) { await advance(100); current = next; streams[0].onUpdate(); await h.flush(); }
      const burstCalls = starts.length, burstTimers = h.timers.size;
      await advance(99); const early = starts.length; await advance(1); const trailing = paints.at(-1);
      streams[0].onUpdate(); await h.flush(); h.hidden = true; document.dispatchEvent(new Event('visibilitychange'));
      const hiddenTimers = h.timers.size; await advance(2000); const hiddenCalls = starts.length;
      current = 99; h.hidden = false; document.dispatchEvent(new Event('visibilitychange')); await h.flush();
      streams[0].onUpdate(); await h.flush(); const beforeDisposeTimers = h.timers.size;
      live = false; app.disposeView(); const disposedTimers = h.timers.size; await advance(5000);
      return { starts, paints, burstCalls, burstTimers, early, trailing, hiddenTimers, hiddenCalls, beforeDisposeTimers, disposedTimers };
    });
    assert.deepEqual(result, { starts: [0, 1500, 3500], paints: [[0], [14], [99]], burstCalls: 1, burstTimers: 1, early: 1, trailing: [14], hiddenTimers: 0, hiddenCalls: 2, beforeDisposeTimers: 1, disposedTimers: 0 });
  });

  await test('failed stream refresh consumes pending signal once without autonomous retry loop', async page => {
    const result = await page.evaluate(async () => {
      const pending = [], streams = []; let live = true;
      const env = { alive: () => live, isContestScope: false, contestKey: '', scopeRaw: 'public', page: 1, pageSize: 20, serverScope: '', serverProblem: '', serverUser: '', result: '',
        historyWanted: false, historyHasMore: false, normHistory: value => value,
        host: h.host, params: new URLSearchParams(), applyContestFilters: value => value, refine: async value => value,
        api: { submissions() { const held = h.defer(); pending.push(held); return held.promise; } },
        openSubmissionStream: async (_kind, _token, handlers) => { streams.push(handlers); return { close() {} }; } };
      const scope = h.env(env);
      const body = h.code.submissionRefresh.replace('return function () {', 'return function () { let rows = []; const paintRows = () => {}; const pageView = () => rows;');
      const app = { contest: null, part: null, pager() {}, disposeView: null };
      new Function(...Object.keys(scope), body)(...Object.values(scope)).call(app); await h.flush(); streams[0].onReady();
      streams[0].onUpdate(); streams[0].onUpdate(); await h.flush(); pending[0].reject(Error('offline')); await h.flush();
      const first = { calls: pending.length, timers: h.timers.size };
      h.now += 1500; h.fire(h.timer(1500)[0]); await h.flush(); pending[1].reject(Error('still offline')); await h.flush();
      const settled = { calls: pending.length, timers: h.timers.size };
      live = false; app.disposeView(); return { first, settled, disposedTimers: h.timers.size };
    });
    assert.deepEqual(result, { first: { calls: 1, timers: 1 }, settled: { calls: 2, timers: 0 }, disposedTimers: 0 });
  });

  assert.deepEqual(diagnostics, [], 'fixtures have no browser errors or network activity');
  console.log('Workspace audit regressions: ' + checks + '/' + checks + ' passed.');
} finally { await browser.close(); }
