// Focused, offline regressions for the legacy baseplate/WIP view and CPH case editor.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { webcrypto } from 'node:crypto';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const ts=createRequire(path.join(root,'package.json'))('typescript');
const main=fs.readFileSync(path.join(root,'src/main.ts'),'utf8');
const sf=ts.createSourceFile('src/main.ts',main,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
const compile=code=>ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
function find(name){let found;function walk(n){if(!found&&n.name?.getText(sf)===name&&(ts.isVariableDeclaration(n)||ts.isFunctionDeclaration(n)))found=n;ts.forEachChild(n,walk);}walk(sf);assert.ok(found,`missing source declaration ${name}`);return found;}
function declaration(name){const n=find(name);return ts.isVariableDeclaration(n)?n.parent.parent.getText(sf):n.getText(sf);}
function variables(names){return [...new Set(names.map(declaration))].join('\n');}
function functions(names){return names.map(declaration).join('\n');}
const defer=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const tests=[];
async function test(name,run){await run();tests.push(name);console.log(`PASS ${name}`);}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function elementMap(){const map=new Map();return{map,$(id){if(!map.has(id))map.set(id,{id,hidden:false,disabled:false,value:'',textContent:'',innerHTML:'',className:'',querySelectorAll:()=>[],replaceChildren(){}});return map.get(id);}};}

function importHarness({rows=[],detail}={}){
  const elements=elementMap(), saved=[], details=[];let nextId=0;
  const problem={code:'A'}, context={problem,contest:null,part:null,join:'public'};
  const cphUi={problemCode:'A',cases:[],results:new Map(),running:false,generation:1,revision:0,pendingSave:null,unsaved:new Map()};
  const env={
    cphUi,S:{problem},submitCtx:context,viewGen:4,
    cphImportState:{page:1,remaining:[],exhausted:false,active:false},
    auth:{accessToken:()=> 'token',sessionVersion:()=>9},
    api:{submissions:async(_token,query)=>{assert.equal(query.page_size,20);return rows;},submission:async(_token,id)=>{details.push(id);return detail(id);}},
    cph:{newCase:()=>({id:`id-${++nextId}`,input:'',expected:null}),saveCases:(code,cases)=>{saved.push([code,structuredClone(cases)]);return true;}},
    ApiError:class ApiError extends Error{constructor(status){super('fixture');this.status=status;}},
    $:elements.$,window:{setTimeout,clearTimeout},clearTimeout,
    renderCphCases(){},humanError:String,paintCphStatus:async()=>{},
  };
  const names=['CASE_LIMIT','CASE_TEXT_LIMIT','IMPORT_PAGE_SIZE','IMPORT_DETAIL_LIMIT','cphImportState','cphNormalizeKey','cphCphKeyFor','collectImportedCases','appendImportedCases','paintCaseSave','flushCaseSave','saveLegacyCases','clearCaseResults','paintCphImportButtons','legacyCaseImportOwner','cphImportCases'];
  const code=variables(names.slice(0,5))+'\n'+functions(names.slice(5))+'\nglobalThis.run=cphImportCases;';
  const ctx=vm.createContext(env);vm.runInContext(compile(code),ctx);
  return{ctx,elements,saved,details,cphUi,problem,context,importState:()=>vm.runInContext('cphImportState',ctx)};
}

await test('debounced edits flush to their original problem when the view changes',()=>{
  const elements=elementMap(),saved=[];const casesA=[{id:'a',input:'edited',expected:'ok'}];
  const env={cphUi:{problemCode:'A',cases:casesA,pendingSave:null,unsaved:new Map()},$:elements.$,window:{setTimeout:()=>7,clearTimeout(){}},clearTimeout(){},cph:{saveCases:(code,cases)=>{saved.push([code,cases]);return true;}}};
  const ctx=vm.createContext(env);vm.runInContext(compile(functions(['paintCaseSave','flushCaseSave','saveLegacyCases'])+'\nsaveLegacyCases(true);'),ctx);
  env.cphUi.problemCode='B';env.cphUi.cases=[{id:'b',input:'new',expected:''}];
  vm.runInContext('flushCaseSave();',ctx);
  assert.equal(saved.length,1);assert.equal(saved[0][0],'A');assert.equal(saved[0][1][0].input,'edited');
});

await test('a failed case save remains in the in-memory recovery pool and is reported',()=>{
  const elements=elementMap(),cases=[{id:'a',input:'changed',expected:''}];
  const env={cphUi:{problemCode:'A',cases,pendingSave:null,unsaved:new Map()},$:elements.$,window:{setTimeout,clearTimeout},clearTimeout,cph:{saveCases:()=>false}};
  const ctx=vm.createContext(env);vm.runInContext(compile(functions(['paintCaseSave','flushCaseSave','saveLegacyCases'])+'\nsaveLegacyCases();'),ctx);
  assert.deepEqual([...env.cphUi.unsaved.keys()],['A']);assert.match(elements.$('cphCaseSave').textContent,/couldn.t save/i);
});

await test('public-problem import ignores late detail after switching problem and retains the new owner',async()=>{
  const held=defer();const h=importHarness({rows:[{id:17,problem:'A'}],detail:()=>held.promise});
  const pending=h.ctx.run();await tick();assert.deepEqual(h.details,[17]);
  const problemB={code:'B'};h.ctx.S.problem=problemB;h.ctx.submitCtx={problem:problemB,contest:null,part:null,join:'public'};
  h.cphUi.problemCode='B';h.cphUi.generation++;h.elements.$('cphImportStatus').textContent='';
  vm.runInContext('cphImportState={page:1,remaining:[],exhausted:false,active:false};',h.ctx);
  held.resolve({id:17,problem:'A',can_view_detail:true,cases:[{input:'A input',output:'A output'}]});await pending;
  assert.equal(h.cphUi.cases.length,0);assert.equal(h.saved.length,0);assert.equal(h.elements.$('cphImportStatus').textContent,'');
});

await test('import paging retains all unprocessed submission IDs and caps each click at six detail requests',async()=>{
  const rows=Array.from({length:20},(_,i)=>({id:i+1,problem:'A'}));
  const h=importHarness({rows,detail:async id=>({id,problem:'A',can_view_detail:true,cases:[{input:`input-${id}`,output:`out-${id}`}]})});
  for(let page=0;page<4;page++){
    await h.ctx.run();
    assert.ok(h.details.length<=6*(page+1));
    if(page<3)assert.equal(h.importState().remaining.length,20-6*(page+1));
  }
  assert.equal(h.details.length,20);assert.equal(h.cphUi.cases.length,20);assert.equal(h.saved.at(-1)[0],'A');
});

await test('case importing rejects over-limit fields and never exceeds the pool cap',()=>{
  const input='x'.repeat(100_001),pool=[],seen=new Set();
  const env={CASE_TEXT_LIMIT:100_000,cph:{newCase:(()=>{let id=0;return()=>({id:`${++id}`,input:'',expected:''});})()}};
  const ctx=vm.createContext(env);vm.runInContext(compile(functions(['cphNormalizeKey','cphCphKeyFor','collectImportedCases'])+'\nglobalThis.collect=collectImportedCases;'),ctx);
  const rows=[{input,output:'bad'},{input:'good',output:'y'.repeat(100_001)},{input:'valid',output:'ok'}];
  ctx.collect(rows,pool,seen,40);assert.deepEqual(pool.map(x=>x.input),['valid']);
  const forty=Array.from({length:50},(_,i)=>({input:`i${i}`,output:`o${i}`})),full=[];
  ctx.collect(forty,full,new Set(),40);assert.equal(full.length,40);
  const host={innerHTML:'',querySelectorAll:()=>[]};
  const render=vm.runInNewContext(compile(functions(['renderCphCases'])+'\nrenderCphCases;'),{cphUi:{cases:[{id:'x',input:'',expected:''}],results:new Map()},CASE_TEXT_LIMIT:100_000,$:id=>id==='cphCases'?host:{value:'2000'},esc,paintCphIncludedCount(){}});
  render();assert.match(host.innerHTML,/maxlength="100000"/);
});

await test('late public-page results cannot replace or unlock a newer filter request',async()=>{
  const first=defer(),second=defer(),requests=[];const elements=elementMap();
  elements.$('psearch').value='old';elements.$('ptype').value='';elements.$('pgroup').value='';
  const pstate={started:true,loading:false,exhausted:false,page:1,generation:0,items:[],topics:[],io:null};
  const env={pstate,publicRequest:0,psearchTimer:undefined,S:{contest:null},auth:{accessToken:()=> 'token',sessionVersion:()=>1},
    api:{problems:(_token,query)=>{requests.push(query.search);return requests.length===1?first.promise:second.promise;}},
    $:elements.$,setPstat(){},renderPublicProblems(){},ensureTopics:async()=>{},clearTimeout,humanError:String};
  const code=variables(['pstate','publicRequest','psearchTimer'])+'\n'+functions(['invalidatePublicRequests','resetPublic','loadProblemsPage'])+'\nglobalThis.load=loadProblemsPage;globalThis.reset=resetPublic;';
  const ctx=vm.createContext(env);vm.runInContext(compile(code),ctx);
  vm.runInContext('pstate.started=true;',ctx);
  const live=()=>vm.runInContext('pstate',ctx);
  const old=ctx.load();ctx.reset();elements.$('psearch').value='new';const current=ctx.load();
  first.resolve([{code:'OLD'}]);await old;assert.equal(live().loading,true);assert.equal(live().items.length,0);
  second.resolve([{code:'NEW'}]);await current;assert.deepEqual(Array.from(live().items,x=>x.code),['NEW']);assert.equal(live().loading,false);assert.deepEqual(requests,['old','new']);
});

await test('older submissions-page responses are discarded after a newer page loads',async()=>{
  const first=defer(),second=defer(),painted=[];let calls=0;const elements=elementMap();
  for(const [id,value] of Object.entries({sScope:'',sUser:'',sProblem:'',sResult:'',sPageSize:'30'}))elements.$(id).value=value;
  const state={page:1,openId:null};
  const env={subsState:state,subsRequest:0,subsDetailRequest:0,subsSearchTimer:undefined,auth:{accessToken:()=> 'token',sessionVersion:()=>1},
    api:{submissions:()=>++calls===1?first.promise:second.promise},$:elements.$,clearTimeout,
    paintSubsTable:rows=>painted.push(rows[0].id),tb_closeDetail(){},saveSubsFilterPrefs(){},clearSubsFilterPrefs(){},ApiError:class{},humanError:String};
  const code=variables(['subsState','subsRequest','subsDetailRequest','subsSearchTimer'])+'\n'+functions(['invalidateSubmissions','loadSubs'])+'\nglobalThis.load=loadSubs;';
  const ctx=vm.createContext(env);vm.runInContext(compile(code),ctx);
  const old=ctx.load(),current=ctx.load();second.resolve([{id:'new'}]);await current;first.resolve([{id:'old'}]);await old;
  assert.deepEqual(painted,['new']);assert.equal(elements.$('smsg').textContent,'1 shown');
});

await test('a runner result is discarded after the source-bound case revision changes',async()=>{
  const held=defer(),elements=elementMap();const state={problemCode:'A',cases:[{id:'a',input:'old',expected:'yes'}],results:new Map(),running:false,generation:1,revision:3};
  elements.$('cphLimit').value='2000';
  const env={cphUi:state,viewGen:2,cancelLegacyRun:null,auth:{sessionVersion:()=>1},cphCurrentLangKey:()=> 'cpp',getEditorValue:()=> 'source-A',
    cph:{cphSupported:()=>true,toolchainFor:()=>({}),runAll:()=>held.promise,stopRun:async()=>{}},$:elements.$,
    paintCphStatus:async()=>{},renderCphCases(){}};
  const ctx=vm.createContext(env);vm.runInContext(compile(declaration('cphExecute')+'\nglobalThis.run=cphExecute;'),ctx);
  const pending=ctx.run(state.cases,false);state.cases[0].input='new';state.revision++;
  held.resolve({compile_ok:true,results:[{id:'a',verdict:'AC',time_ms:1,stdout:'yes',stderr:''}]});
  const result=await pending;assert.equal(result,null);assert.equal(state.results.size,0);
  assert.match(elements.$('cphStatus').textContent,/inputs changed/);assert.equal(elements.$('cphMockOut').textContent,'');
});

await test('Mock Submit replaces an earlier success with the current compile or startup failure', async () => {
  for (const scenario of ['compile', 'empty', 'unsupported', 'missing-toolchain', 'run-error']) {
    const elements = elementMap();
    const out = elements.$('cphMockOut');
    out.textContent = 'MOCK: AC — stale success';
    const state = { problemCode: 'A', cases: [{ id: 'a', input: 'x', expected: 'ok' }], results: new Map(), running: false, generation: 1, revision: 1 };
    elements.$('cphLimit').value = '2000';
    const env = { cphUi: state, viewGen: 1, cancelLegacyRun: null, auth: { sessionVersion: () => 1 },
      cphCurrentLangKey: () => 'cpp', getEditorValue: () => scenario === 'empty' ? '' : 'source',
      cph: { cphSupported: () => scenario !== 'unsupported', toolchainFor: () => scenario === 'missing-toolchain' ? null : {},
        runAll: async () => { if (scenario === 'run-error') throw new Error('runner failed'); return { compile_ok: false, compile_log: 'compile error', results: [] }; },
        stopRun: async () => {} }, $: elements.$, paintCphStatus: async () => {}, renderCphCases() {} };
    const ctx = vm.createContext(env);
    vm.runInContext(compile(functions(['cphExecute', 'mockSubmit']) + '\nglobalThis.run=mockSubmit;'), ctx);
    await ctx.run();
    assert.equal(out.className, 'err', scenario);
    assert.equal(out.hidden, false, scenario);
    assert.doesNotMatch(out.textContent, /stale success|compiling \/ running/, scenario);
    const expected = { compile: /compile failed/, empty: /editor is empty/, unsupported: /not supported/, 'missing-toolchain': /not found|no cpp/, 'run-error': /runner failed/ };
    assert.match(out.textContent, expected[scenario], scenario);
  }
});

await test('Legacy cases explicitly toggle empty expected output and unscored state', () => {
  const checkbox={dataset:{scoreExpected:'a'},checked:false};
  const expected={dataset:{id:'a',field:'expected'},value:'answer'};
  const host={innerHTML:'',querySelectorAll:selector=>selector==='input[data-score-expected]'?[checkbox]:selector==='textarea[data-field]'?[expected]:[]};
  const state={cases:[{id:'a',input:'',expected:null}],results:new Map(),running:false};let saves=0;
  const context=vm.createContext({cphUi:state,$:id=>id==='cphCases'?host:{value:'1000'},esc,CASE_TEXT_LIMIT:100000,clearCaseResults(){},saveLegacyCases(){saves++;},paintCphIncludedCount(){}});
  vm.runInContext(compile(functions(['renderCphCases'])+'\nrenderCphCases();'),context);
  expected.oninput();assert.equal(state.cases[0].expected,null);
  checkbox.checked=true;checkbox.onchange();assert.equal(state.cases[0].expected,'');
  expected.oninput();assert.equal(state.cases[0].expected,'answer');
  checkbox.checked=false;checkbox.onchange();assert.equal(state.cases[0].expected,null);
  assert.match(host.innerHTML,/data-field="expected"[^>]* disabled/);assert.equal(saves,3);
});

await test('submission import preserves unavailable, empty and fallback answers through save and scoring', async () => {
  const cases = [
    { input: 'missing' }, { input: 'null', output: null }, { input: 'invalid', output: 3 },
    { input: 'empty', output: '', answer: 'must not replace empty' },
    { input: 'fallback', output: null, answer: 'answer' },
    { input: 'same' }, { input: 'same', answer: null }, { input: 'same', output: '' },
  ];
  const h = importHarness({ rows: [{ id: 1, problem: 'A' }],
    detail: async () => ({ id: 1, problem: 'A', can_view_detail: true, cases }) });
  await h.ctx.run();
  assert.deepEqual(h.cphUi.cases.map(c => [c.input, c.expected]), [
    ['missing', null], ['null', null], ['invalid', null], ['empty', ''],
    ['fallback', 'answer'], ['same', null], ['same', ''],
  ]);
  assert.deepEqual(h.saved.at(-1)[1].map(c => c.expected), [null, null, null, '', 'answer', null, '']);
  const selected = [];
  h.ctx.cphExecute = async rows => { selected.push(...rows); return { results: rows.map(c => ({ id: c.id, verdict: 'AC', time_ms: 1 })) }; };
  vm.runInContext(compile(declaration('mockSubmit') + '\nglobalThis.mock=mockSubmit;'), h.ctx);
  await h.ctx.mock();
  assert.deepEqual(selected.map(c => [c.input, c.expected]), [['empty', ''], ['fallback', 'answer'], ['same', '']]);
  assert.match(h.elements.$('cphMockOut').textContent, /3\/3 case/);
  await h.ctx.run();
  assert.equal(h.cphUi.cases.length, 7, 'reimport must not duplicate either expectation state');
});

// Run the actual config, selector, resume and Google handoff handlers together.
// Only DOM, secure persistence, OAuth/network and cryptography are controlled.
function profileHarness({ durable = true, hash } = {}) {
  const elements = elementMap(), write = defer(), identity = defer(), refresh = defer();
  const writes = [], logouts = [], phases = [], logins = [];
  const pair = name => ({ access_token: `synthetic-${name}`, refresh_token: `synthetic-refresh-${name}`, access_expires_in: 3600, refresh_expires_in: 7200 });
  let active = 'A', token = pair('A'), version = 1;
  const profile = (id, locked) => ({ id, username: id, token: pair(id), locked, lockHash: locked ? { fixture: true } : null, savedPwEnc: null, needsReauth: false });
  const env = { profiles: [profile('A', true), profile('B', false)], authedId: 'A',
    legacyLoginGeneration: 0, legacyProfileActionGeneration: 0, legacyProfileSave: null, viewGen: 1, gAbort: null, pendingUnlock: null, pendingLockPw: null, phase: 'user', joined: false,
    S: { layout: 'wip' }, $: elements.$, document: { getElementById: elements.$ }, AbortController,
    activeId: () => active, setActiveId: id => { active = id; },
    saveProfiles: rows => { writes.push(structuredClone(rows)); return writes.length === 1 ? write.promise : Promise.resolve(true); },
    upsertProfile: (rows, p) => { const i = rows.findIndex(x => x.id === p.id); if (i < 0) rows.push(p); else rows[i] = p; return rows; },
    auth: { sessionVersion: () => version, accessToken: () => token?.access_token, getToken: () => token,
      seed: value => { token = value; version++; }, silentRefresh: () => refresh.promise,
      logout: async () => { logouts.push(token?.access_token); token = null; version++; return true; } },
    api: { me: () => identity.promise },
    vault: { hashLockPw: hash ?? (async () => ({ fixture: true })), verifyLockPw: async () => true },
    require: id => { assert.equal(id, './lib/google'); return { googleLogin: async () => pair('B'), GoogleAbort: class extends Error {} }; },
    msg: (id, text, cls = '') => { const el = elements.$(id); el.textContent = text; el.className = cls; },
    setPhase: (...args) => phases.push(args), paintCfg() {}, paintProfiles() {},
    wireAuthSimple() {}, doStepLogin() {}, humanError: String, SessionChangedError: class extends Error {}, ApiError: class extends Error {},
    bumpView: () => { ctx.viewGen++; }, cphResetFor() {}, resetLegacyLists() {}, render() {},
    afterLogin: async name => { logins.push(name); ctx.viewGen++; },
  };
  const ctx = vm.createContext(env);
  vm.runInContext(compile(functions(['legacyProfileActionOwner', 'profList', 'setProfList', 'passPromptFor',
    'wireGoogle', 'wireAuth', 'resumeProfile', 'doLogout', 'wireConfig']) + '\nwireAuth(); wireConfig();'), ctx);
  elements.$('cfgProf').value = 'A';
  phases.length = 0;
  return { ctx, elements, write, identity, refresh, writes, logouts, phases, logins,
    release: () => write.resolve(durable), active: () => active, token: () => token, pair,
    select: id => { elements.$('prof').value = id; elements.$('prof').onchange(); },
    startLock: () => { ctx.profiles.find(p => p.id === 'A').locked = false; elements.$('stepPass').value = 'synthetic-lock'; return elements.$('lockBtn').onclick(); },
  };
}

await test('delayed deletion cannot log out the real Google identity handoff for a newer account', async () => {
  for (const durable of [true, false]) {
    const h = profileHarness({ durable });
    const deleting = h.elements.$('cfgDelete').onclick();
    const google = h.elements.$('oauthBtn').onclick();
    await tick();
    assert.equal(h.token().access_token, 'synthetic-B');
    assert.equal(h.ctx.authedId, null, 'identity binding is still pending');
    h.release(); await deleting;
    assert.deepEqual(h.logouts, []);
    assert.equal(h.token().access_token, 'synthetic-B');
    assert.match(h.elements.$('cfgMsg').textContent, durable ? /A deleted/ : /A could not be saved/);
    h.identity.resolve({ username: 'B' }); await google;
    assert.equal(h.active(), 'B'); assert.equal(h.ctx.authedId, 'B');
    assert.deepEqual(h.logins, ['B']);
    assert.deepEqual(h.ctx.profiles.map(p => p.id), ['B']);
  }
});

await test('delayed lock persistence cannot replay selection across actual profile resume or locked selection', async () => {
  for (const locked of [false, true]) {
    const h = profileHarness(); h.ctx.profiles[1].locked = locked;
    const locking = h.startLock(); await tick();
    assert.equal(h.writes.length, 1);
    h.select('B'); const phaseCount = h.phases.length;
    h.release(); await locking;
    assert.equal(h.active(), 'B'); assert.equal(h.phases.length, phaseCount);
    if (!locked) {
      assert.equal(h.token().access_token, 'synthetic-B'); assert.equal(h.ctx.authedId, 'B');
      h.refresh.resolve(h.pair('B')); await tick();
      assert.deepEqual(h.logins, ['B']);
    }
  }
});

await test('deletion warning cannot overwrite a replacement login while the original logout finishes', async () => {
  const h = profileHarness({ durable: false }), finishLogout = defer();
  const logout = h.ctx.auth.logout;
  h.ctx.auth.logout = async () => { await logout(); return finishLogout.promise; };
  const deleting = h.elements.$('cfgDelete').onclick();
  h.release(); await tick();
  assert.deepEqual(h.logouts, ['synthetic-A']);
  const google = h.elements.$('oauthBtn').onclick(); await tick();
  h.identity.resolve({ username: 'B' }); await google;
  finishLogout.resolve(true); await deleting;
  assert.equal(h.token().access_token, 'synthetic-B');
  assert.equal(h.active(), 'B'); assert.equal(h.ctx.authedId, 'B');
  assert.equal(h.elements.$('authmsg').textContent, '');
});

await test('stale hash completion cannot mutate the live profile, clear newer input or resurrect a deleted profile', async () => {
  for (const action of ['select', 'delete']) {
    const hashing = defer(), h = profileHarness({ hash: () => hashing.promise });
    const locking = h.startLock(); await tick();
    assert.equal(h.ctx.profiles[0].locked, false, 'live profile stays unchanged while hashing');
    if (action === 'select') h.select('B');
    else { const deleting = h.elements.$('cfgDelete').onclick(); h.release(); await deleting; }
    h.elements.$('stepPass').value = 'newer input';
    hashing.resolve({ fixture: true }); await locking;
    assert.equal(h.elements.$('stepPass').value, 'newer input');
    if (action === 'select') { assert.equal(h.writes.length, 0); assert.equal(h.active(), 'B'); }
    else assert.equal(h.ctx.profiles.some(p => p.id === 'A'), false);
  }
});

await test('lock preserves refresh credentials and still reports a current failed persistence', async () => {
  const hashing = defer(), h = profileHarness({ durable: false, hash: () => hashing.promise });
  const locking = h.startLock(); await tick();
  const rotated = h.pair('A-rotated'); h.ctx.profiles[0].token = rotated;
  hashing.resolve({ fixture: true }); await tick();
  assert.equal(h.writes[0][0].token.access_token, rotated.access_token);
  h.release(); await locking;
  assert.equal(h.ctx.profiles[0].locked, true); assert.equal(h.active(), 'A');
  assert.match(h.elements.$('authmsg').textContent, /memory-only/);
});

await test('config hashing and unlock verification discard deletion, selection and input-only stale completions', async () => {
  for (const action of ['cfgSetLock', 'cfgClearLock']) {
    for (const invalidation of ['delete', 'config-selection', 'profile-selection', 'input']) {
      const crypto = defer(), h = profileHarness({ hash: () => crypto.promise });
      h.ctx.vault.verifyLockPw = () => crypto.promise;
      h.ctx.profiles[1].locked = true;
      const before = structuredClone(h.ctx.profiles[0]);
      h.elements.$('cfgLockPw').value = 'synthetic-lock';
      const changing = h.elements.$(action).onclick(); await tick();
      if (invalidation === 'delete') {
        const deleting = h.elements.$('cfgDelete').onclick(); h.release(); await deleting;
      } else if (invalidation === 'config-selection') h.elements.$('cfgProf').value = 'B';
      else if (invalidation === 'profile-selection') h.select('B');
      // Input changes on their own must invalidate crypto even with the same
      // session, profile selection and action generation.
      if (invalidation === 'input') h.elements.$('cfgLockPw').value = 'newer input';
      const input = h.elements.$('cfgLockPw').value;
      const phaseCount = h.phases.length;
      crypto.resolve(action === 'cfgClearLock' ? true : { fixture: 'completed' }); await changing;
      assert.equal(h.elements.$('cfgLockPw').value, input, `${action}/${invalidation}: preserve current input`);
      assert.equal(h.phases.length, phaseCount);
      if (invalidation === 'delete') {
        assert.equal(h.ctx.profiles.some(p => p.id === 'A'), false);
        assert.equal(h.writes.length, 1);
      } else {
        assert.deepEqual(structuredClone(h.ctx.profiles[0]), before, `${action}/${invalidation}: leave live profile unchanged`);
        assert.equal(h.writes.length, 0);
        if (invalidation === 'profile-selection') assert.equal(h.active(), 'B');
      }
    }
  }
});

// Execute production auth/profiles/vault modules as well as the legacy handlers.
// Only API, native storage, DOM and timers are controlled. A new module instance
// reads the same memory-backed durable records to model the next application boot;
// this is not a native secure-store restart or a live token-revocation proof.
async function storedProfileHarness({ profileResults = [true, true], authDeletion = true, holdSecondProfileWrite = false, replaceElementsOnRender = false, holdLogins = false } = {}) {
  const elements = elementMap(), held = defer(), secondHeld = defer(), events = [], writes = [], loginRequests = [];
  const pair = name => ({ access_token: `synthetic-${name}`, refresh_token: `synthetic-refresh-${name}`,
    access_expires_in: 3600, refresh_expires_in: 7200, obtained_at: Date.now() });
  const profile = id => ({ id, username: id, token: pair(id), locked: true, lockHash: null, savedPwEnc: null, needsReauth: false });
  const disk = new Map([['auth', JSON.stringify(pair('A'))], ['profiles', JSON.stringify([profile('A'), profile('B')])]]);
  const local = new Map([['delcc-active-profile', 'A']]);
  let profileWrite = 0;
  async function instance(ui = false) {
    let timer = 0;
    const timers = new Map();
    const ctx = vm.createContext({ TextEncoder, TextDecoder, Uint8Array, AbortController, atob, btoa, crypto: webcrypto,
      navigator: { onLine: true },
      localStorage: { getItem: key => local.get(key) ?? null, setItem: (key, value) => local.set(key, value), removeItem: key => local.delete(key) },
      window: { setTimeout: fn => { const id = ++timer; timers.set(id, fn); return id; } }, clearTimeout: id => timers.delete(id) });
    const modules = new Map();
    modules.set('./transport', { shellInvoke: async () => async () => { throw Error('native invocation forbidden in fixture'); } });
    modules.set('./applog', { logInfo() {}, logError() {} });
    modules.set('./secure', { secureGet: async name => disk.get(name) ?? null,
      secureDel: async name => { events.push({ op: 'delete', name }); if (authDeletion) disk.delete(name); return authDeletion; },
      securePut: async (name, value) => {
        if (name === 'profiles') {
          const index = profileWrite++;
          writes.push(JSON.parse(value));
          if (index === 0) await held.promise;
          if (index === 1 && holdSecondProfileWrite) await secondHeld.promise;
          if (!(profileResults[index] ?? true)) return false;
        }
        disk.set(name, value); return true;
      } });
    modules.set('./api', { api: { logout: async token => { events.push({ op: 'logout', account: token === pair('A').access_token ? 'A' : 'replacement' }); },
      login: async name => {
        events.push({ op: 'login', account: name });
        if (!holdLogins) throw new Error('unexpected network login');
        const request = defer(); loginRequests.push(request); return request.promise;
      },
      refresh: async () => { events.push({ op: 'refresh' }); return pair('restored'); } },
      SessionChangedError: class extends Error {}, setRefreshHook() {}, setSessionGuardHook() {} });
    modules.set('./server-clock', { observeServerTime() {} });
    function load(name) {
      if (modules.has(name)) return modules.get(name);
      assert.ok(['./auth', './profiles', './vault'].includes(name), `unexpected production dependency ${name}`);
      const file = path.join(root, 'src/lib', name.slice(2) + '.ts');
      const module = { exports: {} }; modules.set(name, module.exports);
      const run = vm.runInContext('(function(exports, require, module) {\n' + compile(fs.readFileSync(file, 'utf8')) + '\n})', ctx, { filename: file });
      run(module.exports, load, module); modules.set(name, module.exports); return module.exports;
    }
    const auth = load('./auth'), profiles = load('./profiles');
    await auth.initAuthStore(); await profiles.initProfiles();
    if (ui) {
      Object.assign(ctx, { profiles: profiles.loadProfiles(), auth, saveProfiles: profiles.saveProfiles, activeId: profiles.activeId,
        setActiveId: profiles.setActiveId, upsertProfile: profiles.upsertProfile, authedId: 'A',
        legacyProfileActionGeneration: 0, legacyLoginGeneration: 0, legacyProfileSave: null, viewGen: 1, gAbort: null, phase: 'user', pendingUnlock: null, pendingLockPw: null,
        S: { layout: 'wip' }, joined: false, $: elements.$, document: { getElementById: elements.$ },
        paintCfg() {}, paintProfiles() {}, render() { events.push({ op: 'render' }); if (replaceElementsOnRender) elements.map.clear(); }, bumpView() { ctx.viewGen++; },
        cphResetFor() {}, resetLegacyLists() {}, setPhase() {}, wireAuthSimple() {}, humanError: String, vault: load('./vault'),
        afterLogin: async () => { events.push({ op: 'afterLogin' }); },
        msg(id, text, cls = '') { const el = elements.$(id); el.textContent = text; el.className = cls; } });
      vm.runInContext(compile(functions(['legacyProfileActionOwner', 'profList', 'setProfList', 'activeProfile',
        'doLogout', 'wireGoogle', 'passPromptFor', 'wireAuth', 'resumeProfile', 'doStepLogin', 'wireConfig']) + '\nwireAuth(); wireConfig();'), ctx);
      const listener = sf.statements.find(n => ts.isExpressionStatement(n) && ts.isCallExpression(n.expression)
        && n.expression.expression.getText(sf) === 'auth.onTokenChange');
      assert.ok(listener, 'production legacy token listener');
      vm.runInContext(compile(listener.getText(sf)), ctx);
    }
    return { ctx, auth, profiles };
  }
  const live = await instance(true);
  const remove = id => { elements.$('cfgProf').value = id; return elements.$('cfgDelete').onclick(); };
  return { ...live, elements, disk, writes, events, pair, remove, loginRequests, release: () => held.resolve(), releaseSecond: () => secondHeld.resolve(),
    login: id => { elements.$('stepUser').value = id; elements.$('stepPass').value = 'synthetic-account-password'; return live.ctx.doStepLogin(); },
    restart: () => instance(), select: id => { elements.$('prof').value = id; elements.$('prof').onchange(); } };
}

await test('overlapping profile deletions clear the captured active session and its stored auth record', async () => {
  const h = await storedProfileHarness();
  const first = h.remove('A'); await tick();
  assert.equal(h.writes.length, 1, 'first profile write is delayed');
  const second = h.remove('B'); await tick();
  assert.equal(h.writes.length, 1, 'actual profile queue serializes the second write');
  h.release(); await Promise.all([first, second]); await tick();
  assert.equal(h.ctx.profiles.length, 0);
  assert.deepEqual(JSON.parse(h.disk.get('profiles')), []);
  assert.equal(h.auth.accessToken(), null); assert.equal(h.disk.has('auth'), false);
  assert.deepEqual(h.events.filter(e => e.op === 'logout'), [{ op: 'logout', account: 'A' }]);
  const restarted = await h.restart();
  assert.equal(restarted.auth.accessToken(), null); assert.equal(restarted.profiles.loadProfiles().length, 0);
  assert.equal(h.events.some(e => e.op === 'refresh'), false, 'clean restart has no credentials to refresh');
});

await test('overlapping profile persistence failures still clear active auth and expose unsaved deletion', async () => {
  for (const profileResults of [[false, false], [true, false], [false, true]]) {
    const h = await storedProfileHarness({ profileResults });
    const first = h.remove('A'); await tick(); const second = h.remove('B'); await tick();
    h.release(); await Promise.all([first, second]); await tick();
    assert.equal(h.ctx.profiles.length, 0); assert.equal(h.auth.accessToken(), null); assert.equal(h.disk.has('auth'), false);
    assert.deepEqual(h.events.filter(e => e.op === 'logout'), [{ op: 'logout', account: 'A' }]);
    if (!profileResults[1]) {
      assert.match(h.elements.$('cfgMsg').textContent + h.elements.$('authmsg').textContent, /could not be saved|deletion failed/i);
    } else {
      assert.deepEqual(JSON.parse(h.disk.get('profiles')), []);
      assert.doesNotMatch(h.elements.$('authmsg').textContent, /saved login may return|credential deletion failed|deletion could not be saved/i, 'a successful final full snapshot supersedes the earlier failed save');
    }
  }
});

await test('failed stored-auth deletion during overlapping profile removal is reported honestly', async () => {
  const h = await storedProfileHarness({ authDeletion: false });
  const first = h.remove('A'); await tick(); const second = h.remove('B'); await tick();
  h.release(); await Promise.all([first, second]); await tick();
  assert.equal(h.auth.accessToken(), null); assert.equal(h.disk.has('auth'), true);
  assert.match(h.elements.$('authmsg').textContent, /credential deletion failed|saved login may return/i);
});

await test('a selected locked profile cannot cancel the prior authenticated owner cleanup', async () => {
  const h = await storedProfileHarness();
  const first = h.remove('A'); await tick();
  h.select('B'); assert.equal(h.profiles.activeId(), 'B');
  h.release(); await first; await tick();
  assert.equal(h.auth.accessToken(), null); assert.equal(h.disk.has('auth'), false);
  assert.equal(h.profiles.activeId(), 'B', 'cleanup preserves the newer selection');
  assert.deepEqual(h.events.filter(e => e.op === 'logout'), [{ op: 'logout', account: 'A' }]);
  assert.deepEqual(JSON.parse(h.disk.get('profiles')).map(p => p.id), ['B']);
});

await test('profile deletion never clears a newer stored session, including the same account', async () => {
  for (const replacement of ['same-account', 'other-account', 'pending-identity']) {
    const h = await storedProfileHarness();
    const first = h.remove('A'); await tick();
    if (replacement !== 'same-account') h.ctx.authedId = replacement === 'pending-identity' ? null : 'B';
    const fresh = h.pair(replacement); h.auth.seed(fresh); await tick();
    if (replacement === 'same-account') h.ctx.authedId = 'A'; // replacement identity has finished binding to the same owner
    h.release(); await first; await tick();
    assert.equal(h.auth.accessToken(), fresh.access_token);
    assert.equal(JSON.parse(h.disk.get('auth')).access_token, fresh.access_token);
    assert.deepEqual(h.events.filter(e => e.op === 'logout'), []);
  }
});

await test('deleting a selected profile never logs out a different authenticated owner', async () => {
  const h = await storedProfileHarness();
  h.ctx.authedId = null;
  const replacement = h.pair('B-current'); h.auth.seed(replacement); await tick();
  h.ctx.authedId = 'B';
  assert.equal(h.profiles.activeId(), 'A');
  const removing = h.remove('A'); await tick(); h.release(); await removing; await tick();
  assert.equal(h.auth.accessToken(), replacement.access_token);
  assert.equal(JSON.parse(h.disk.get('auth')).access_token, replacement.access_token);
  assert.equal(h.profiles.activeId(), null);
  assert.deepEqual(h.events.filter(e => e.op === 'logout'), []);
});

await test('failed or pending local unlock cannot cancel captured-session cleanup or resurrect a login', async () => {
  for (const outcome of ['rejected-before-delete-finishes', 'late-rejected', 'late-verified']) {
    const h = await storedProfileHarness(), verification = defer();
    const removing = h.remove('A'); await tick();
    const version = h.auth.sessionVersion();
    h.ctx.profiles.find(p => p.id === 'B').lockHash = { fixture: true };
    h.ctx.vault.verifyLockPw = () => verification.promise;
    h.elements.$('stepUser').value = 'B'; h.elements.$('stepPass').value = 'synthetic-lock';
    const unlocking = h.ctx.doStepLogin(); await tick();
    assert.equal(h.auth.sessionVersion(), version, 'local verification has not started a credential intent');
    assert.equal(h.ctx.authedId, 'A', 'local verification retains the real credential owner');
    if (outcome === 'rejected-before-delete-finishes') {
      verification.resolve(false); await unlocking;
      assert.match(h.elements.$('authmsg').textContent, /wrong lock password/);
    }
    h.release(); await removing; await tick();
    assert.equal(h.auth.accessToken(), null); assert.equal(h.disk.has('auth'), false);
    if (outcome !== 'rejected-before-delete-finishes') {
      verification.resolve(outcome === 'late-verified'); await unlocking; await tick();
    }
    assert.equal(h.auth.accessToken(), null); assert.equal(h.ctx.authedId, null);
    assert.equal(h.ctx.pendingUnlock, null);
    assert.deepEqual(Array.from(h.ctx.profiles, p => p.id), ['B']);
    assert.deepEqual(h.events.filter(e => e.op === 'logout'), [{ op: 'logout', account: 'A' }]);
    assert.equal(h.events.some(e => e.op === 'login' || e.op === 'afterLogin'), false, 'obsolete local unlock never starts or restores a login');
  }
});

await test('logout waits for the latest profile snapshot and reports its failure in the replacement view', async () => {
  const h = await storedProfileHarness({ profileResults: [true, false], holdSecondProfileWrite: true, replaceElementsOnRender: true });
  const oldStatus = h.elements.$('cfgMsg');
  const first = h.remove('A'); await tick(); const second = h.remove('B'); await tick();
  h.release(); await tick(); await tick();
  assert.equal(h.writes.length, 2, 'the second serialized profile write has started and is held');
  assert.equal(h.auth.accessToken(), null); assert.equal(h.disk.has('auth'), false);
  assert.deepEqual(h.events.filter(e => e.op === 'logout'), [{ op: 'logout', account: 'A' }]);
  assert.equal(h.events.some(e => e.op === 'render'), false, 'doLogout must wait for the pending newest snapshot before replacing status nodes');
  h.releaseSecond(); await Promise.all([first, second]); await tick();
  assert.equal(h.events.filter(e => e.op === 'render').length, 1);
  assert.notEqual(h.elements.$('cfgMsg'), oldStatus, 'render replaced the old config status element');
  assert.match(h.elements.$('authmsg').textContent, /credential deletion failed|saved login may return/i);
  assert.equal(h.elements.$('authmsg').className, 'err');
  assert.deepEqual(JSON.parse(h.disk.get('profiles')).map(p => p.id), ['B'], 'failed deletion remains on disk and must stay visibly unacknowledged');
});

await test('a newer session owns the view while an earlier logout drains a delayed profile write', async () => {
  const h = await storedProfileHarness({ profileResults: [true, false], holdSecondProfileWrite: true, replaceElementsOnRender: true });
  const first = h.remove('A'); await tick(); const second = h.remove('B'); await tick();
  h.release(); await tick(); await tick();
  assert.equal(h.auth.accessToken(), null);
  const replacement = h.pair('C-new'); h.auth.seed(replacement); h.ctx.authedId = 'C'; await tick();
  h.elements.map.clear(); h.elements.$('authmsg').textContent = 'replacement login';
  h.releaseSecond(); await Promise.all([first, second]); await tick();
  assert.equal(h.auth.accessToken(), replacement.access_token);
  assert.equal(JSON.parse(h.disk.get('auth')).access_token, replacement.access_token);
  assert.equal(h.elements.$('authmsg').textContent, 'replacement login');
  assert.equal(h.events.some(e => e.op === 'render'), false, 'older logout cannot replace the newer view');
  assert.deepEqual(h.events.filter(e => e.op === 'logout'), [{ op: 'logout', account: 'A' }]);
});

await test('a failed replacement password login cannot strand a deleted active session', async () => {
  for (const order of ['login-rejects-first', 'deletion-finishes-first']) {
    const h = await storedProfileHarness({ holdLogins: true });
    const deleting = h.remove('A'); await tick();
    const login = h.login('B'); await tick();
    assert.equal(h.loginRequests.length, 1);
    assert.equal(h.auth.accessToken(), h.pair('A').access_token);
    assert.equal(h.ctx.authedId, 'A', 'pending credential request still has the original token owner');
    if (order === 'login-rejects-first') {
      h.loginRequests[0].reject(new Error('synthetic rejected password')); await tick();
      assert.equal(h.auth.accessToken(), null, 'failed account request cleans its still-owned deleted credentials before awaiting profile persistence');
      h.release(); await Promise.all([deleting, login]);
    } else {
      h.release(); await deleting;
      assert.equal(h.auth.accessToken(), null, 'completed deletion cannot retain A just because another account login is pending');
      h.loginRequests[0].reject(new Error('synthetic rejected password')); await login;
    }
    await tick();
    assert.equal(h.auth.accessToken(), null); assert.equal(h.ctx.authedId, null);
    assert.equal(h.disk.has('auth'), false);
    assert.deepEqual(Array.from(h.ctx.profiles, p => p.id), ['B']);
    assert.deepEqual(h.events.filter(e => e.op === 'logout'), [{ op: 'logout', account: 'A' }]);
    assert.equal(h.events.some(e => e.op === 'afterLogin'), false);
  }
});

await test('successful replacement password credentials survive delayed deletion of their prior owner', async () => {
  const h = await storedProfileHarness({ holdLogins: true });
  const deleting = h.remove('A'); await tick();
  const login = h.login('B'); await tick();
  const replacement = h.pair('B-password'); h.loginRequests[0].resolve(replacement); await login; await tick();
  assert.equal(h.auth.accessToken(), replacement.access_token); assert.equal(h.ctx.authedId, 'B');
  h.release(); await deleting; await tick();
  assert.equal(h.auth.accessToken(), replacement.access_token);
  assert.equal(JSON.parse(h.disk.get('auth')).access_token, replacement.access_token);
  assert.deepEqual(Array.from(h.ctx.profiles, p => p.id), ['B']);
  assert.deepEqual(h.events.filter(e => e.op === 'logout'), []);
  assert.equal(h.events.filter(e => e.op === 'afterLogin').length, 1);
});

await test('a newer seeded session survives an obsolete password rejection and profile deletion', async () => {
  const h = await storedProfileHarness({ holdLogins: true });
  const deleting = h.remove('A'); await tick();
  const login = h.login('B'); await tick();
  h.ctx.authedId = null; const replacement = h.pair('C-seeded'); h.auth.seed(replacement); await tick(); h.ctx.authedId = 'C';
  h.loginRequests[0].reject(new Error('synthetic obsolete rejection')); await login;
  h.release(); await deleting; await tick();
  assert.equal(h.auth.accessToken(), replacement.access_token); assert.equal(h.ctx.authedId, 'C');
  assert.equal(JSON.parse(h.disk.get('auth')).access_token, replacement.access_token);
  assert.deepEqual(h.events.filter(e => e.op === 'logout'), []);
  assert.equal(h.events.some(e => e.op === 'afterLogin'), false);
});

await test('consecutive failed password attempts retain the original owner until its deletion clears auth', async () => {
  for (const order of ['both-reject-before-delete', 'delete-between-rejections', 'delete-before-rejections']) {
    const h = await storedProfileHarness({ holdLogins: true });
    const deleting = h.remove('A'); await tick();
    const first = h.login('B'); await tick(); const second = h.login('B'); await tick();
    assert.equal(h.loginRequests.length, 2); assert.equal(h.ctx.authedId, 'A');
    assert.equal(h.auth.accessToken(), h.pair('A').access_token);
    if (order === 'delete-before-rejections') { h.release(); await deleting; }
    h.loginRequests[0].reject(new Error('synthetic obsolete password')); await tick();
    assert.equal(h.auth.accessToken(), null, 'even an obsolete UI request must clear its still-owned removed account');
    if (order === 'delete-between-rejections') { h.release(); await deleting; }
    h.loginRequests[1].reject(new Error('synthetic latest password')); await tick();
    if (order === 'both-reject-before-delete') { h.release(); await deleting; }
    await Promise.all([first, second]);
    await tick();
    assert.equal(h.auth.accessToken(), null); assert.equal(h.ctx.authedId, null); assert.equal(h.disk.has('auth'), false);
    assert.deepEqual(h.events.filter(e => e.op === 'logout'), [{ op: 'logout', account: 'A' }]);
    assert.equal(h.events.some(e => e.op === 'afterLogin'), false);
    assert.deepEqual(Array.from(h.ctx.profiles, p => p.id), ['B']);
  }
});

await test('fresh credential installation detaches its prior profile owner before any identity binding', async () => {
  const h = await storedProfileHarness();
  const original = h.ctx.profiles.find(p => p.id === 'A').token.access_token;
  const replacement = h.pair('B-fresh'); h.auth.seed(replacement); await tick();
  assert.equal(h.ctx.authedId, null, 'fresh credentials await identity binding without inheriting the previous profile owner');
  assert.equal(h.ctx.profiles.find(p => p.id === 'A').token.access_token, original, 'fresh token never overwrites another saved profile');
  const deleting = h.remove('A'); await tick(); h.release(); await deleting; await tick();
  assert.equal(h.auth.accessToken(), replacement.access_token);
  assert.equal(JSON.parse(h.disk.get('auth')).access_token, replacement.access_token);
  assert.deepEqual(h.events.filter(e => e.op === 'logout'), []);
});

await test('profile resume binds the new owner after fresh seed and persists refresh only to that profile', async () => {
  const h = await storedProfileHarness();
  const original = h.ctx.profiles.find(p => p.id === 'A').token.access_token;
  h.profiles.setActiveId('B');
  const resuming = h.ctx.resumeProfile(h.ctx.profiles.find(p => p.id === 'B')); await tick();
  assert.equal(h.ctx.authedId, 'B', 'fresh seed must run before binding the resumed owner');
  assert.equal(h.ctx.profiles.find(p => p.id === 'A').token.access_token, original);
  assert.equal(h.ctx.profiles.find(p => p.id === 'B').token.access_token, h.pair('restored').access_token);
  assert.equal(h.writes.length, 1, 'refresh queues one owning-profile snapshot');
  assert.equal(h.writes[0].find(p => p.id === 'A').token.access_token, original);
  assert.equal(h.writes[0].find(p => p.id === 'B').token.access_token, h.pair('restored').access_token);
  h.release(); await resuming; await tick();
  assert.equal(JSON.parse(h.disk.get('auth')).access_token, h.pair('restored').access_token);
  assert.equal(JSON.parse(h.disk.get('profiles')).find(p => p.id === 'B').token.access_token, h.pair('restored').access_token);
  assert.deepEqual(h.events.filter(e => e.op === 'logout'), []);
  assert.equal(h.events.filter(e => e.op === 'afterLogin').length, 1);
});

console.log(`legacy UI audit: ${tests.length} checks passed`);
