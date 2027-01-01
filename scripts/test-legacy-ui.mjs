// Focused, offline regressions for the legacy baseplate/WIP view and CPH case editor.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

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
    cph:{newCase:()=>({id:`id-${++nextId}`,input:'',expected:''}),saveCases:(code,cases)=>{saved.push([code,structuredClone(cases)]);return true;}},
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

console.log(`legacy UI audit: ${tests.length} checks passed`);
