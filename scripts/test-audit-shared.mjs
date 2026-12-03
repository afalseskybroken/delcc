// Offline regression contracts for the December 2 audit fixes.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';
import { createContext, SourceTextModule, SyntheticModule } from 'node:vm';
import { webcrypto } from 'node:crypto';
const root=fileURLToPath(new URL('../',import.meta.url));
const defer=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return{promise,resolve,reject};};
const flush=async()=>{for(let i=0;i<35;i++)await Promise.resolve();};
const plain=x=>JSON.parse(JSON.stringify(x));
const transportNames=['cphDetect','cphSetOverride','cphRun','cphCompile','cphStop','debugStart','debugStep','debugStop','shellInvoke'];
async function fixture(files,{storage=new Map(),stubs={},globals={},core=null}={}){
 const timers=new Map();let timer=0;
 const context=createContext({TextEncoder,TextDecoder,Uint8Array,AbortController,ReadableStream,URL,URLSearchParams,crypto:webcrypto,atob,btoa,console,
  localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
  window:{setTimeout:(fn,ms)=>{const id=++timer;timers.set(id,{fn,ms});return id}},clearTimeout:id=>timers.delete(id),
  ...globals});
 const modules=new Map();
 const stub=(id,values)=>{const m=new SyntheticModule(Object.keys(values),function(){for(const[n,v]of Object.entries(values))this.setExport(n,v)},{context,identifier:id});modules.set(id,m);return m};
 stub('./applog',{logInfo(){},logError(){}});
 stub('./langmap',{monacoLang:()=>''});
 stub('./secure',{secureGet:async()=>null,securePut:async()=>false,secureDel:async()=>true});
 stub('./transport',Object.fromEntries(transportNames.map(n=>[n,n==='shellInvoke'?async()=>null:async()=>null])));
 for(const[id,values]of Object.entries(stubs))stub(id,values);
 let coreModule;
 if(core){coreModule=stub('@tauri-apps/api/core',core);await coreModule.link(()=>{throw Error('unexpected core dependency')});await coreModule.evaluate();}
 for(const file of files){const p=path.join(root,'src/lib',file+'.ts');modules.set('./'+file,new SourceTextModule(stripTypeScriptTypes(fs.readFileSync(p,'utf8')),{context,identifier:p,importModuleDynamically:async id=>{assert.equal(id,'@tauri-apps/api/core');assert.ok(coreModule);return coreModule}}));}
 const link=id=>{assert.ok(modules.has(id),'unavailable fixture module '+id);return modules.get(id)};
 for(const file of files){const m=modules.get('./'+file);if(m.status==='unlinked')await m.link(link);if(m.status==='linked')await m.evaluate();}
 return {get:n=>modules.get('./'+n).namespace,storage,timers,context};
}
const tests=[];const test=(name,run)=>tests.push([name,run]);
test('A10: forty valid cases fill forty slots and empty stdin round-trips',async()=>{
 const f=await fixture(['cph']);const c=f.get('cph');
 const pool=JSON.stringify({format:'delcc-cases',version:1,cases:Array.from({length:40},(_,i)=>({input:i===0?'':String(i),expected:'answer'+i}))});
 assert.deepEqual(plain(c.importCasePool('a',pool)),{added:40,skipped:0});assert.equal(c.loadCases('a').length,40);
 assert.deepEqual(plain(c.importCasePool('b',c.exportCasePool('a'))),{added:40,skipped:0});assert.equal(c.loadCases('b')[0].input,'');
 assert.deepEqual(plain(c.importCasePool('b',pool)),{added:0,skipped:40});
});
test('A23: every loader/export path validates rows, IDs, sizes and options without rewriting recovery data',async()=>{
 const f=await fixture(['cph']);const c=f.get('cph');
 const raw=JSON.stringify([null,1,'x',{id:'bad\" onclick=\"x',input:'',expected:null,timeLimitMs:'\" onfocus=x',memoryLimitMb:Infinity},
 {id:'same',input:'a',expected:'b',timeLimitMs:-2,memoryLimitMb:9000},{id:'same',input:'c',expected:'d'},
 {id:'oversize',input:'x'.repeat(100001),expected:''},{id:'badexpect',input:'x',expected:3}]);
 f.storage.set('cph-tc:c',raw);const rows=c.loadCases('c');assert.equal(rows.length,3);assert.equal(new Set(rows.map(r=>r.id)).size,3);
 assert.ok(rows.every(r=>/^[A-Za-z0-9_-]{1,128}$/.test(r.id)));assert.equal(rows[0].timeLimitMs,undefined);
 assert.equal(rows[1].timeLimitMs,100);assert.equal(rows[1].memoryLimitMb,4096);
 assert.equal(JSON.parse(c.exportCasePool('c')).cases.length,3);assert.equal(f.storage.get('cph-tc:c'),raw);
 assert.equal(c.sanitizeCases(Array.from({length:100},()=>({id:'same',input:''}))).length,40);
});
test('A10: NUL-bearing fields cannot collide in import deduplication',async()=>{
 const f=await fixture(['cph']);assert.deepEqual(plain(f.get('cph').importCasePool('n',JSON.stringify({format:'delcc-cases',version:1,cases:[{input:'a\u0000b',expected:'c'},{input:'a',expected:'b\u0000c'}]}))),{added:2,skipped:0});
});
test('A10/A23: failed import persistence reports failure and preserves the old pool',async()=>{
 const storage=new Map([['cph-tc:x','[]']]);const f=await fixture(['cph'],{storage,globals:{localStorage:{getItem:k=>storage.get(k)??null,setItem(){throw Error('quota')},removeItem:k=>storage.delete(k)}}});
 assert.throws(()=>f.get('cph').importCasePool('x',JSON.stringify({format:'delcc-cases',version:1,cases:[{input:''}]})),/could not be saved/);assert.equal(storage.get('cph-tc:x'),'[]');
});
const token={access_token:'fixture-access',refresh_token:'fixture-refresh',access_expires_in:3600,refresh_expires_in:86400};
function authStubs(secureValue=null){return{'./api':{api:{},SessionChangedError:class extends Error{},setRefreshHook(){},setSessionGuardHook(){}},'./server-clock':{observeServerTime(){}},'./secure':{secureGet:async()=>secureValue,securePut:async()=>true,secureDel:async()=>true}};}
test('A24: restored and freshly seeded string timestamps become bounded numeric timer inputs',async()=>{
 const now=Date.now();const f=await fixture(['auth'],{stubs:authStubs()});const a=f.get('auth');
 for(const stamp of [String(now),String(now+10**12),'bad',Infinity,null]){
  a.seed({...token,obtained_at:stamp,access_expires_in:'3600'});assert.equal(typeof a.getToken().obtained_at,'number');
  const delay=[...f.timers.values()].at(-1).ms;assert.ok(Number.isFinite(delay)&&delay>=5000&&delay<=604800000);
 }
 const restored=await fixture(['auth'],{storage:new Map([['delcc-auth',JSON.stringify({...token,obtained_at:String(now)})]]),stubs:authStubs()});
 assert.equal(typeof restored.get('auth').getToken().obtained_at,'number');
 const secure=await fixture(['auth'],{stubs:{...authStubs(JSON.stringify({...token,obtained_at:String(now)})),'./transport':{shellInvoke:async()=>async()=>null}}});
 await secure.get('auth').initAuthStore();assert.equal(typeof secure.get('auth').getToken().obtained_at,'number');
});
const legacy=()=>({id:'local-fixture',username:'local-fixture',locked:true,lockPw:'fixture-lock',savedPw:'fixture-account',needsReauth:false,token:null});
test('A11: migration precedes modern projection, retains lock/password, and removes plaintext only after durable save',async()=>{
 const storage=new Map([['delcc-profiles',JSON.stringify([legacy()])]]);const f=await fixture(['profiles','vault'],{storage});
 const [p]=await f.get('profiles').initProfiles();assert.ok(await f.get('vault').verifyLockPw('fixture-lock',p.lockHash));
 assert.equal(await f.get('vault').decryptWithLockPw('fixture-lock',p.savedPwEnc),'fixture-account');
 assert.equal(f.get('vault').isLegacy(p),false);const saved=JSON.parse(storage.get('delcc-profiles'))[0];assert.equal(saved.lockPw,undefined);assert.equal(saved.savedPw,undefined);
});
test('A11: failed DPAPI publication and queued writes preserve the only legacy recovery record',async()=>{
 const raw=JSON.stringify([legacy()]), storage=new Map([['delcc-profiles',raw]]);let puts=0;
 const f=await fixture(['profiles','vault'],{storage,stubs:{'./transport':{shellInvoke:async()=>async()=>null},'./secure':{secureGet:async()=>null,securePut:async()=>{puts++;return false}}}});
 const list=await f.get('profiles').initProfiles();assert.ok(list[0].lockHash);assert.equal(storage.get('delcc-profiles'),raw);
 f.get('profiles').saveProfiles(list);await flush();assert.equal(puts,2);assert.equal(storage.get('delcc-profiles'),raw);
});
test('A11: failed conversion preserves bytes and can retry initialization',async()=>{
 const raw=JSON.stringify([legacy()]),storage=new Map([['delcc-profiles',raw]]);
 const f=await fixture(['profiles','vault'],{storage,globals:{crypto:{getRandomValues:b=>b.fill(1),subtle:{importKey:async()=>{throw Error('fixture crypto failure')}}}}});
 await assert.rejects(f.get('profiles').initProfiles(),/stored data was preserved/);assert.equal(storage.get('delcc-profiles'),raw);
 f.context.crypto=webcrypto;const rows=await f.get('profiles').initProfiles();assert.ok(rows[0].lockHash);
});
test('A11: a nonempty corrupt secure array cannot erase the valid legacy fallback',async()=>{
 const raw=JSON.stringify([legacy()]),storage=new Map([['delcc-profiles',raw]]);
 const f=await fixture(['profiles','vault'],{storage,stubs:{'./transport':{shellInvoke:async()=>async()=>null},'./secure':{secureGet:async()=> '[null]',securePut:async()=>false}}});
 const rows=await f.get('profiles').initProfiles();assert.equal(rows.length,1);assert.ok(rows[0].lockHash);assert.equal(storage.get('delcc-profiles'),raw);
 const empty=await fixture(['profiles','vault'],{storage:new Map([['delcc-profiles',raw]]),stubs:{'./transport':{shellInvoke:async()=>async()=>null},'./secure':{secureGet:async()=> '[]',securePut:async()=>false}}});
 assert.equal((await empty.get('profiles').initProfiles()).length,0);assert.equal(empty.storage.has('delcc-profiles'),false);
});
test('A24: normalized refresh timing survives the profile persistence schema',async()=>{
 const auth=await fixture(['auth'],{stubs:authStubs()});auth.get('auth').seed({...token,access_expires_in:'3600',refresh_expires_in:'86400',obtained_at:String(Date.now())});
 const normalized=plain(auth.get('auth').getToken());assert.equal(normalized.refresh_expires_in,86400);
 const storage=new Map([['delcc-profiles',JSON.stringify([{id:'fixture',username:'fixture',locked:false,lockHash:null,savedPwEnc:null,needsReauth:false,token:normalized}])]]);
 const profiles=await fixture(['profiles','vault'],{storage});assert.equal((await profiles.get('profiles').initProfiles())[0].token.access_token,'fixture-access');
});
test('A11/A24: failed auth-store initialization can retry instead of memoizing rejection',async()=>{
 let reads=0;const f=await fixture(['auth'],{stubs:{...authStubs(),'./transport':{shellInvoke:async()=>async()=>null},'./secure':{secureGet:async()=>{if(++reads===1)throw Error('fixture read failure');return JSON.stringify(token)},securePut:async()=>true,secureDel:async()=>true}}});
 await assert.rejects(f.get('auth').initAuthStore(),/fixture read failure/);await f.get('auth').initAuthStore();assert.equal(reads,2);assert.equal(f.get('auth').accessToken(),'fixture-access');
});
test('A11/A24/PF01: corrupt or blank secure auth preserves valid legacy credentials until a durable replacement',async()=>{
  const blank=[{access_token:'',refresh_token:''},{...token,access_token:''},{...token,refresh_token:' \t\r\n'},{...token,access_token:' \t\r\n'}];
  for(const stored of ['{','{}','null','[]',...blank.map(value=>JSON.stringify(value))])for(const durable of [false,true]){
  const raw=JSON.stringify({...token,obtained_at:String(Date.now())}),storage=new Map([['delcc-auth',raw]]);const writes=[];
  const f=await fixture(['auth'],{storage,stubs:{...authStubs(stored),'./transport':{shellInvoke:async()=>async()=>null},'./secure':{secureGet:async()=>stored,securePut:async(_n,v)=>{writes.push(JSON.parse(v));return durable},secureDel:async()=>true}}});
  await f.get('auth').initAuthStore();assert.equal(f.get('auth').accessToken(),'fixture-access');assert.equal(writes.length,1);assert.equal(typeof writes[0].obtained_at,'number');
  assert.equal(storage.get('delcc-auth'),durable?undefined:raw);
  if(!durable){f.get('auth').seed({...token,access_token:'new-fixture-access'});await flush();assert.equal(storage.get('delcc-auth'),raw);}
 }
});

test('PF01: blank legacy credentials never become a session, while usable credentials preserve exact bytes',async()=>{
 for(const pair of [{...token,access_token:''},{...token,refresh_token:' \t\n'}]){
  const raw=JSON.stringify(pair),storage=new Map([['delcc-auth',raw]]);const f=await fixture(['auth'],{storage,stubs:authStubs()});
  assert.equal(f.get('auth').getToken(),null);await f.get('auth').initAuthStore();assert.equal(storage.get('delcc-auth'),raw);
 }
 const exact={...token,access_token:' fixture-access ',refresh_token:' fixture-refresh '};const f=await fixture(['auth'],{stubs:authStubs()});
 f.get('auth').seed(exact);assert.equal(f.get('auth').getToken().access_token,exact.access_token);assert.equal(f.get('auth').getToken().refresh_token,exact.refresh_token);
});

test('PF01: malformed secure profile tokens preserve a usable legacy profile until replacement is durable',async()=>{
 const profile={id:'fixture',username:'fixture',locked:false,lockHash:null,savedPwEnc:null,needsReauth:false,token};
 for(const bad of [{...token,access_token:''},{...token,refresh_token:' \t\n'}])for(const durable of [false,true]){
  const raw=JSON.stringify([profile]),storage=new Map([['delcc-profiles',raw]]),writes=[];
  const f=await fixture(['profiles','vault'],{storage,stubs:{'./transport':{shellInvoke:async()=>async()=>null},'./secure':{secureGet:async()=>JSON.stringify([{...profile,token:bad}]),securePut:async(_n,value)=>{writes.push(JSON.parse(value));return durable}}}});
  const rows=await f.get('profiles').initProfiles();assert.equal(rows[0].token.access_token,token.access_token);assert.equal(writes.length,1);assert.equal(writes[0][0].token.refresh_token,token.refresh_token);
  assert.equal(storage.get('delcc-profiles'),durable?undefined:raw);
 }
 const stored=JSON.stringify([{...profile,token:{...token,access_token:''}}]),writes=[];
 const f=await fixture(['profiles','vault'],{stubs:{'./transport':{shellInvoke:async()=>async()=>null},'./secure':{secureGet:async()=>stored,securePut:async(...args)=>{writes.push(args);return true}}}});
 const rows=await f.get('profiles').initProfiles();assert.equal(rows[0].id,profile.id);assert.equal(rows[0].token,null);assert.equal(rows[0].needsReauth,true);assert.equal(writes.length,0);
});

test('A22: debug request ownership survives shared-library and IPC forwarding',async()=>{
 const calls=[];const core={invoke:async(cmd,args)=>{calls.push([cmd,args]);return cmd==='debug_stop'?true:{}},Channel:class{}};
 const f=await fixture(['transport'],{core,globals:{window:{__TAURI_INTERNALS__:{}}}});
  await f.get('transport').debugStart('cpp','fixture-g++','int main(){}','','c++17','owned-request');await f.get('transport').debugStep('over',3,'owned-request');await f.get('transport').debugStop('owned-request');
  assert.equal(calls[0][1].req.requestId,'owned-request');assert.deepEqual(plain(calls[1]),['debug_step',{kind:'over',steps:3,requestId:'owned-request'}]);assert.equal(calls[2][1].requestId,'owned-request');
  await f.get('transport').debugStep('into');assert.deepEqual(plain(calls[3]),['debug_step',{kind:'into',steps:1,requestId:null}]);
 const forwarding=[];const c=await fixture(['cph'],{stubs:{'./transport':Object.fromEntries(transportNames.map(n=>[n,n==='cphDetect'?async()=>[{lang_key:'cpp',binary:'fixture-g++'}]:n==='debugStart'?async(...args)=>{forwarding.push(args);return {}}:async()=>null]))}});
 await c.get('cph').detectOnce();await c.get('cph').debugStart('cpp','source','stdin','c++17','owned-request');assert.equal(forwarding[0][5],'owned-request');
});
test('A22: unavailable or rejected Stop IPC is not reported as successful cancellation',async()=>{
 const failing=await fixture(['transport'],{core:{invoke:async()=>{throw Error('fixture IPC unavailable')},Channel:class{}},globals:{window:{__TAURI_INTERNALS__:{}}}});
 await assert.rejects(failing.get('transport').debugStop('owned'),/IPC unavailable/);
 const absent=await fixture(['transport'],{core:{invoke(){},Channel:class{}},globals:{window:{}}});
 await assert.rejects(absent.get('transport').debugStop('owned'),/desktop shell/);
 const accepted=await fixture(['transport'],{core:{invoke:async()=>false,Channel:class{}},globals:{window:{__TAURI_INTERNALS__:{}}}});
 assert.equal(await accepted.get('transport').debugStop('owned'),false);
});
async function streamFixture(chunks,{nativeReject=false,end=false}={}){
 let cancels=0,fetches=0,aborted=false;const down=defer(),readySignal=defer(),ready=[],updates=[];
 const f=await fixture(['substream'],{core:{invoke:async()=>{throw Error('native capacity')},Channel:class{}},globals:{window:nativeReject?{__TAURI_INTERNALS__:{}}:{},fetch:async(_url,options)=>{fetches++;options.signal.addEventListener('abort',()=>{aborted=true});return{ok:true,status:200,body:new ReadableStream({start(c){for(const value of chunks)c.enqueue(typeof value==='string'?new TextEncoder().encode(value):value);if(end)c.close()},cancel(){cancels++}})}}}});
 const handle=()=>f.get('substream').openSubmissionStream({type:'public'},'fixture-token',{onReady:v=>{ready.push(v);readySignal.resolve(v)},onUpdate:()=>updates.push(1),onDown:down.resolve});
 return{handle,down:down.promise,whenReady:readySignal.promise,ready,updates,counters:()=>({cancels,fetches,aborted})};
}
test('A25/F7: native stream refusal never opens browser fetch',async()=>{const f=await streamFixture([],{nativeReject:true});await assert.rejects(f.handle(),/native capacity/);assert.equal(f.counters().fetches,0)});
test('A25: oversized complete line is refused before dispatch and cancels its live reader',async()=>{
 const f=await streamFixture(['event: ready\ndata: '+ 'x'.repeat(1024*1024)+'\n\n']);await f.handle();assert.match(await f.down,/exceeds/);assert.equal(f.ready.length,0);assert.equal(f.counters().cancels,1);assert.equal(f.counters().aborted,true);
});
test('A25: multi-line complete-frame and data-line budgets are enforced',async()=>{
 for(const frame of [Array.from({length:7},()=>':'+ 'x'.repeat(40000)+'\n').join('')+'\n',Array.from({length:65},()=>'data: x\n').join('')+'\n']){
  const f=await streamFixture([frame]);await f.handle();assert.match(await f.down,/exceeds/);assert.equal(f.updates.length,0);assert.equal(f.counters().cancels,1);
 }
});
test('A25: split UTF8/CRLF frames decode intact; explicit close cancels without down callback',async()=>{
 const wire=new TextEncoder().encode('event: ready\r\ndata: {"label":"café😀"}\r\n\r\n');
 const f=await streamFixture(Array.from({length:wire.length},(_,i)=>wire.slice(i,i+1)));const h=await f.handle();await f.whenReady;assert.deepEqual(plain(f.ready),[{label:'café😀'}]);h.close();await flush();assert.equal(f.counters().cancels,1);assert.equal(f.counters().aborted,true);
});
test('A25: HTTP refusal also closes the response body and emits down once',async()=>{
 let cancels=0,downs=0;const done=defer();const f=await fixture(['substream'],{core:{invoke(){},Channel:class{}},globals:{window:{},fetch:async()=>({ok:false,status:403,body:new ReadableStream({cancel(){cancels++}})})}});
 await f.get('substream').openSubmissionStream({type:'public'},'fixture',{onReady(){},onUpdate(){},onDown:r=>{downs++;done.resolve(r)}});assert.equal(await done.promise,'HTTP 403');assert.equal(cancels,1);assert.equal(downs,1);
});
test('A25: stalled underlying cancellation cannot block a down notification',async()=>{
 let aborted=false;const down=defer();
 const f=await fixture(['substream'],{core:{invoke(){},Channel:class{}},globals:{window:{},fetch:async(_url,o)=>{o.signal.addEventListener('abort',()=>{aborted=true});return {ok:false,status:403,body:new ReadableStream({cancel(){return new Promise(()=>{})}})}}}});
 await f.get('substream').openSubmissionStream({type:'public'},'fixture',{onReady(){},onUpdate(){},onDown:down.resolve});
 assert.equal(await down.promise,'HTTP 403');assert.equal(aborted,true);
});
test('A25d: late legacy stream handles close after disposal and late REST results never paint',async()=>{
 const open=defer(),detail=defer();let closed=0,painted=0;
 const f=await fixture(['verdict'],{stubs:{'./api':{api:{submission:()=>detail.promise,submissionContest:()=>detail.promise}},'./substream':{openSubmissionStream:()=>open.promise}}});
 const stop=f.get('verdict').watchVerdict({id:1,participationId:2,token:()=> 'fixture',onState(){painted++},onTimeout(){throw Error('unexpected timeout')},onError(){throw Error('unexpected error')}});
 stop();open.resolve({close(){closed++}});detail.resolve({is_terminal:true});await flush();assert.equal(closed,1);assert.equal(painted,0);
});
let passed=0;for(const[name,run]of tests){let timeout;try{await Promise.race([run(),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error("regression timed out")),5000)})]);clearTimeout(timeout);passed++;console.log('PASS '+name)}catch(e){clearTimeout(timeout);console.error('FAIL '+name);console.error(e);process.exitCode=1;break}}
console.log(`${passed}/${tests.length} audit shared contracts passed`);
