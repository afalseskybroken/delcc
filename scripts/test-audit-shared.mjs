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
test('Pending contest intents are bounded, owner-scoped, retain exact source, and acknowledge only by owner',async()=>{
 const storage=new Map(), f=await fixture(['submission-intents'],{storage});
 const m=f.get('submission-intents'), id='9a7b317f-e038-4c76-aed4-72fdd399410a';
 const intent={id,owner:'Alice',contestKey:'contest/a',problemCode:'P1',languageKey:'PY3',participationId:42,source:'print(\"x\")\n',createdAt:Date.now()};
 await m.savePendingSubmissionIntent(intent);
 assert.deepEqual(plain(await m.listPendingSubmissionIntents('alice')),[intent]);
 assert.deepEqual(plain(await m.listPendingSubmissionIntents('bob')),[]);
 await m.acknowledgePendingSubmissionIntent(id,'bob');
 assert.deepEqual(plain(await m.listPendingSubmissionIntents('alice')),[intent]);
 await m.acknowledgePendingSubmissionIntent(id.toUpperCase(),'ALICE');
 assert.deepEqual(plain(await m.listPendingSubmissionIntents('alice')),[]);
 const large={...intent,id:'4c0a22df-965e-4a5b-877b-5b8b4e587822',source:'x'.repeat(220_001)};
 await assert.rejects(m.savePendingSubmissionIntent(large),/invalid/);
});
test('Concurrent pending-intent writes serialize and preserve every distinct record',async()=>{
 const storage=new Map(),f=await fixture(['submission-intents'],{storage}),m=f.get('submission-intents');
 const mk=(id,owner)=>({id,owner,contestKey:'c',problemCode:'p',languageKey:'PY3',participationId:1,source:'x',createdAt:Date.now()});
 await Promise.all([m.savePendingSubmissionIntent(mk('9a7b317f-e038-4c76-aed4-72fdd399410a','a')),m.savePendingSubmissionIntent(mk('4c0a22df-965e-4a5b-877b-5b8b4e587822','b'))]);
 assert.equal((JSON.parse(storage.get('delcc-submission-intents-v1'))).intents.length,2);
});
test('Pending-intent cache reload observes a persisted browser record',async()=>{
 const storage=new Map(),f=await fixture(['submission-intents'],{storage}),m=f.get('submission-intents');
 const intent={id:'9a7b317f-e038-4c76-aed4-72fdd399410a',owner:'alice',contestKey:'c',problemCode:'p',languageKey:'PY3',participationId:1,source:'print(1)',createdAt:Date.now()};
 await m.savePendingSubmissionIntent(intent);m.resetPendingSubmissionIntentCacheForTests();
 assert.deepEqual(plain(await m.listPendingSubmissionIntents('alice')),[intent]);
});

test('Native-marked contest recovery rejects its first missing bridge without touching browser storage',async()=>{
 const intent={id:'9a7b317f-e038-4c76-aed4-72fdd399410a',owner:'alice',contestKey:'c',problemCode:'p',languageKey:'PY3',participationId:1,source:'print(1)',createdAt:Date.now()};
 for(const marker of['__TAURI_INTERNALS__','__TAURI__']){
  let reads=0,writes=0;
  const m=(await fixture(['submission-intents'],{globals:{window:{[marker]:{}},localStorage:{getItem(){reads++;return JSON.stringify({version:1,intents:[intent]});},setItem(){writes++;}}}})).get('submission-intents');
  for(const action of[()=>m.listPendingSubmissionIntents('alice'),()=>m.savePendingSubmissionIntent(intent),()=>m.acknowledgePendingSubmissionIntent(intent.id,'alice')])await assert.rejects(action,/secure|storage|unavailable/i);
  assert.equal(reads,0);assert.equal(writes,0);
 }
});

test('Native contest recovery roundtrips, then rejects bridge loss without replacing its recovery bytes',async()=>{
 const intent={id:'9a7b317f-e038-4c76-aed4-72fdd399410a',owner:'alice',contestKey:'c',problemCode:'p',languageKey:'PY3',participationId:1,source:'print(1)',createdAt:Date.now()};
 let bridge=true,raw=null,browserReads=0,browserWrites=0;
 const invoke=async(command,args)=>{assert.equal(args.name,'submission-intents');if(command==='secure_get')return raw;assert.equal(command,'secure_put');raw=args.plaintext;};
 const m=(await fixture(['submission-intents'],{stubs:{'./transport':{shellInvoke:async()=>bridge?invoke:null}},globals:{localStorage:{getItem(){browserReads++;return null;},setItem(){browserWrites++;}}}})).get('submission-intents');
 await m.savePendingSubmissionIntent(intent);m.resetPendingSubmissionIntentCacheForTests();
 assert.deepEqual(plain(await m.listPendingSubmissionIntents('alice')),[intent]);
 const before=raw;bridge=false;
 for(const action of[()=>m.listPendingSubmissionIntents('alice'),()=>m.savePendingSubmissionIntent({...intent,id:'4c0a22df-965e-4a5b-877b-5b8b4e587822'}),()=>m.acknowledgePendingSubmissionIntent(intent.id,'alice')])await assert.rejects(action,/secure|storage|unavailable/i);
 assert.equal(raw,before);assert.equal(browserReads,0);assert.equal(browserWrites,0);
 bridge=true;await m.acknowledgePendingSubmissionIntent(intent.id,'alice');
 assert.deepEqual(JSON.parse(raw),{version:1,intents:[]});
});

test('Genuine browser contest recovery pins its selected backend when a later probe finds a bridge',async()=>{
 const intent={id:'9a7b317f-e038-4c76-aed4-72fdd399410a',owner:'alice',contestKey:'c',problemCode:'p',languageKey:'PY3',participationId:1,source:'print(1)',createdAt:Date.now()},storage=new Map();
 let bridge=false,nativeCalls=0;
 const m=(await fixture(['submission-intents'],{storage,stubs:{'./transport':{shellInvoke:async()=>bridge?async()=>{nativeCalls++;throw Error('unexpected native access');}:null}}})).get('submission-intents');
 await m.listPendingSubmissionIntents('alice');bridge=true;await m.savePendingSubmissionIntent(intent);
 assert.deepEqual(JSON.parse(storage.get('delcc-submission-intents-v1')).intents,[intent]);
 assert.deepEqual(plain(await m.listPendingSubmissionIntents('alice')),[intent]);
 await m.acknowledgePendingSubmissionIntent(intent.id,'alice');
 assert.equal(nativeCalls,0);assert.deepEqual(JSON.parse(storage.get('delcc-submission-intents-v1')).intents,[]);
});

test('Unreadable pending-intent stores reject every mutation without replacing recovery bytes',async()=>{
 const key='delcc-submission-intents-v1',id='9a7b317f-e038-4c76-aed4-72fdd399410a';
 const intent={id,owner:'Alice',contestKey:'c',problemCode:'p',languageKey:'PY3',participationId:1,source:'print(1)',createdAt:Date.now()};
 const invalid=[['empty',''],['oversized','x'.repeat(248*1024+1)],['corrupt JSON','{broken'],['unknown version',JSON.stringify({version:2,intents:[intent]})],['wrong root','null'],['missing rows',JSON.stringify({version:1})],['invalid row',JSON.stringify({version:1,intents:[intent,{id:'bad'}]})],['too many rows',JSON.stringify({version:1,intents:Array.from({length:5},()=>intent)})],['duplicate IDs',JSON.stringify({version:1,intents:[intent,{...intent,id:id.toUpperCase()}]})]];
 const failures=[];
 for(const native of[false,true])for(const[name,raw]of invalid){
  const storage=new Map([[key,raw]]);let durable=raw,writes=0;
  const stubs=native?{'./transport':{shellInvoke:async()=>async(command,args)=>{if(command==='secure_get')return durable;assert.equal(command,'secure_put');writes++;durable=args.plaintext;}}}:{};
  const f=await fixture(['submission-intents'],{storage,stubs}),m=f.get('submission-intents');
  const operations=[()=>m.listPendingSubmissionIntents('alice'),()=>m.savePendingSubmissionIntent({...intent,id:'4c0a22df-965e-4a5b-877b-5b8b4e587822'}),()=>m.acknowledgePendingSubmissionIntent(id,'alice')];
  for(let i=0;i<operations.length;i++){try{await operations[i]();failures.push(`${native?'secure':'browser'} ${name}: operation ${i} accepted`);}catch(error){if(!/recovery data.*no record was changed/i.test(error.message))failures.push(`${native?'secure':'browser'} ${name}: operation ${i} gave an unrelated error`);}}
  if((native?durable:storage.get(key))!==raw||writes!==0)failures.push(`${native?'secure':'browser'} ${name}: recovery bytes replaced`);
  if(!native){storage.set(key,JSON.stringify({version:1,intents:[intent]}));if(JSON.stringify(plain(await m.listPendingSubmissionIntents('alice')))!==JSON.stringify([intent]))failures.push(`browser ${name}: failed read poisoned cache`);}
 }
 assert.deepEqual(failures,[]);
});

test('Existing pending-intent IDs cannot acquire another owner or a different retry payload',async()=>{
 const storage=new Map(),f=await fixture(['submission-intents'],{storage}),m=f.get('submission-intents');
 const intent={id:'9a7b317f-e038-4c76-aed4-72fdd399410a',owner:'Alice',contestKey:'c',problemCode:'p',languageKey:'PY3',participationId:1,source:'print(1)',createdAt:Date.now()};
 await m.savePendingSubmissionIntent(intent);const original=storage.get('delcc-submission-intents-v1');
 for(const change of[{owner:'Bob'},{id:intent.id.toUpperCase(),owner:'Bob'},{contestKey:'other'},{problemCode:'other'},{languageKey:'cpp'},{participationId:2},{source:'print(2)'}]){await assert.rejects(m.savePendingSubmissionIntent({...intent,...change}),/already|different/i);assert.equal(storage.get('delcc-submission-intents-v1'),original);}
 await m.savePendingSubmissionIntent({...intent,owner:'ALICE',createdAt:Date.now()+1});
 assert.equal(storage.get('delcc-submission-intents-v1'),original);
});

test('Pending-intent expiry cleanup finishes before a concurrent durable save can publish',async()=>{
 const cleanup=defer(),id='9a7b317f-e038-4c76-aed4-72fdd399410a';
 const old={id,owner:'Alice',contestKey:'c',problemCode:'p',languageKey:'PY3',participationId:1,source:'old',createdAt:Date.now()-8*24*60*60*1000};
 let durable=JSON.stringify({version:1,intents:[old]}),writes=0;
 const f=await fixture(['submission-intents'],{stubs:{'./transport':{shellInvoke:async()=>async(command,args)=>{if(command==='secure_get')return durable;assert.equal(command,'secure_put');writes++;if(writes===1)await cleanup.promise;durable=args.plaintext;}}}}),m=f.get('submission-intents');
 const reading=m.listPendingSubmissionIntents('alice');await flush();assert.equal(writes,1);
 const next={...old,id:'4c0a22df-965e-4a5b-877b-5b8b4e587822',source:'new',createdAt:Date.now()};
 const saving=m.savePendingSubmissionIntent(next);await flush();const whileHeld=writes;cleanup.resolve();
 await Promise.all([reading,saving]);assert.equal(whileHeld,1);
 assert.deepEqual(JSON.parse(durable).intents,[next]);
 m.resetPendingSubmissionIntentCacheForTests();assert.deepEqual(plain(await m.listPendingSubmissionIntents('alice')),[next]);
});
test('Public and homework warning markers survive fresh modules and isolate account, lane and problem',async()=>{
 const storage=new Map(),f=await fixture(['submission-uncertainty'],{storage}),m=f.get('submission-uncertainty');
 const scope={owner:' Alice ',scope:'public',problemCode:'A'},id='9a7b317f-e038-4c76-aed4-72fdd399410a';
 const record=await m.beginUnreceiptedSubmission(scope,id);
 assert.deepEqual(Object.keys(record).sort(),['createdAt','id','owner','problemCode','scope']);
 assert.equal(record.owner,'alice');assert.equal((await m.readUnreceiptedSubmission(scope)).inFlight,true);
 await m.finishUnreceiptedSubmission(scope,id,'uncertain');
 const reloaded=(await fixture(['submission-uncertainty'],{storage})).get('submission-uncertainty');
 assert.deepEqual(plain(await reloaded.readUnreceiptedSubmission({...scope,owner:'ALICE'})),{attempt:plain(record),inFlight:false});
 for(const change of[{owner:'bob'},{scope:'homework:c1'},{scope:'homework:c2'},{problemCode:'B'}]){
  assert.deepEqual(plain(await reloaded.readUnreceiptedSubmission({...scope,...change})),{attempt:null,inFlight:false});
 }
 const homework={...scope,scope:'homework:c1'},hwId='4c0a22df-965e-4a5b-877b-5b8b4e587822';
 await reloaded.beginUnreceiptedSubmission(homework,hwId);await reloaded.finishUnreceiptedSubmission(homework,hwId,'uncertain');
 assert.equal((await reloaded.readUnreceiptedSubmission(scope)).attempt.id,id);
 assert.equal((await reloaded.readUnreceiptedSubmission(homework)).attempt.id,hwId);
 record.owner='other';assert.equal((await m.readUnreceiptedSubmission(scope)).attempt.owner,'alice');
});

test('Canonical warning owners stay bounded after Unicode case expansion and every accepted owner reloads',async()=>{
 const storage=new Map(),scope={owner:'İ'.repeat(200),scope:'public',problemCode:'A'},id='9a7b317f-e038-4c76-aed4-72fdd399410a';
 const m=(await fixture(['submission-uncertainty'],{storage})).get('submission-uncertainty');
 assert.throws(()=>m.beginUnreceiptedSubmission(scope,id),/scope is invalid/i);assert.equal(storage.size,0);
 const accepted={...scope,owner:'İ'.repeat(100)};
 const attempt=plain(await m.beginUnreceiptedSubmission(accepted,id));
 assert.equal(attempt.owner.length,200);
 await m.finishUnreceiptedSubmission(accepted,id,'uncertain');
 const fresh=(await fixture(['submission-uncertainty'],{storage})).get('submission-uncertainty');
 assert.deepEqual(plain(await fresh.readUnreceiptedSubmission(accepted)),{attempt,inFlight:false});
});

test('Unreceipted warning preflight rejects failed writes without publishing an in-flight submission',async()=>{
 for(const native of[false,true]){
  let fail=true,durable=null;const storage=new Map();
  const stubs=native?{'./transport':{shellInvoke:async()=>async(command,args)=>{if(command==='submission_warning_get')return durable;assert.equal(command,'submission_warning_put');if(fail)throw Error('disk unavailable');durable=args.plaintext;}}}:{};
  const globals=native?{}:{localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>{if(fail)throw Error('quota');storage.set(k,v);}}};
  const f=await fixture(['submission-uncertainty'],{storage,stubs,globals}),m=f.get('submission-uncertainty');
  const scope={owner:'alice',scope:'public',problemCode:'A'},id='9a7b317f-e038-4c76-aed4-72fdd399410a';
  await assert.rejects(m.beginUnreceiptedSubmission(scope,id));
  assert.deepEqual(plain(await m.readUnreceiptedSubmission(scope)),{attempt:null,inFlight:false});
  assert.equal(native?durable:storage.get('delcc-submission-uncertainty-v1:alice')??null,null);
  fail=false;await m.beginUnreceiptedSubmission(scope,id);assert.equal((await m.readUnreceiptedSubmission(scope)).inFlight,true);
 }
});

test('Native-marked warning storage never falls back to browser bytes when its initial bridge is absent',async()=>{
 for(const marker of['__TAURI_INTERNALS__','__TAURI__']){
  let browserReads=0,browserWrites=0;
  const m=(await fixture(['submission-uncertainty'],{globals:{window:{[marker]:{}},localStorage:{getItem(){browserReads++;return null;},setItem(){browserWrites++;}}}})).get('submission-uncertainty');
  const scope={owner:'alice',scope:'public',problemCode:'A'},id='9a7b317f-e038-4c76-aed4-72fdd399410a';
  for(const action of[()=>m.readUnreceiptedSubmission(scope),()=>m.beginUnreceiptedSubmission(scope,id),()=>m.listUnreceiptedSubmissions('alice')])await assert.rejects(action,/secure|storage|unavailable/i);
  assert.equal(browserReads,0);assert.equal(browserWrites,0);
 }
});

test('An established native warning store keeps its mode when the bridge disappears',async()=>{
 let bridge=true,browserReads=0,browserWrites=0;const durable=new Map();
 const invoke=async(command,args)=>{if(command==='submission_warning_get')return durable.get(args.name)??null;assert.equal(command,'submission_warning_put');durable.set(args.name,args.plaintext);};
 const m=(await fixture(['submission-uncertainty'],{stubs:{'./transport':{shellInvoke:async()=>bridge?invoke:null}},globals:{localStorage:{getItem(){browserReads++;return null;},setItem(){browserWrites++;}}}})).get('submission-uncertainty');
 const scope={owner:'alice',scope:'public',problemCode:'A'},id='9a7b317f-e038-4c76-aed4-72fdd399410a';
 await m.beginUnreceiptedSubmission(scope,id);await m.finishUnreceiptedSubmission(scope,id,'uncertain');bridge=false;
 await assert.rejects(m.readUnreceiptedSubmission(scope));await assert.rejects(m.beginUnreceiptedSubmission(scope,'4c0a22df-965e-4a5b-877b-5b8b4e587822',id));
 assert.equal(browserReads,0);assert.equal(browserWrites,0);assert.equal(durable.size,1);
});

test('Malformed unreceipted warning data blocks reads and mutations without resetting stored evidence',async()=>{
 const scope={owner:'alice',scope:'public',problemCode:'A'},id='9a7b317f-e038-4c76-aed4-72fdd399410a';
 const attempt={...scope,id,createdAt:Date.now()};
 const invalid=['','{broken','x'.repeat(64*1024+1),'null',JSON.stringify({version:2,attempts:[attempt]}),JSON.stringify({version:1,attempts:[attempt],source:'must preserve unknown envelope data'}),JSON.stringify({version:1}),JSON.stringify({version:1,attempts:[{...attempt,source:'must not be accepted'}]}),JSON.stringify({version:1,attempts:[attempt,{...attempt,id:'4c0a22df-965e-4a5b-877b-5b8b4e587822'}]}),JSON.stringify({version:1,attempts:[attempt,{...attempt,problemCode:'B'}]}),JSON.stringify({version:1,attempts:[{...attempt,scope:'contest:c1'}]})];
 for(const native of[false,true])for(const raw of invalid){
  let durable=raw,writes=0;const key='delcc-submission-uncertainty-v1:alice',storage=new Map([[key,raw]]);
  const stubs=native?{'./transport':{shellInvoke:async()=>async(command,args)=>{if(command==='submission_warning_get')return durable;assert.equal(command,'submission_warning_put');writes++;durable=args.plaintext;}}}:{};
  const m=(await fixture(['submission-uncertainty'],{storage,stubs})).get('submission-uncertainty');
  for(const action of[()=>m.readUnreceiptedSubmission(scope),()=>m.beginUnreceiptedSubmission(scope,id),()=>m.acknowledgeUnreceiptedSubmission(scope,id),()=>m.finishUnreceiptedSubmission(scope,id,'accepted')])await assert.rejects(action);
  assert.equal(native?durable:storage.get(key),raw);assert.equal(writes,0);
 }
});

test('Unreceipted warning attempts serialize competing sends and require the exact acknowledged predecessor',async()=>{
 const storage=new Map(),m=(await fixture(['submission-uncertainty'],{storage})).get('submission-uncertainty');
 const scope={owner:'alice',scope:'homework:c1',problemCode:'A'},first='9a7b317f-e038-4c76-aed4-72fdd399410a',second='4c0a22df-965e-4a5b-877b-5b8b4e587822';
 const results=await Promise.allSettled([m.beginUnreceiptedSubmission(scope,first),m.beginUnreceiptedSubmission(scope,second)]);
 assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.equal((await m.readUnreceiptedSubmission(scope)).attempt.id,first);
 await assert.rejects(m.acknowledgeUnreceiptedSubmission(scope,first),/in flight/i);
 await m.finishUnreceiptedSubmission(scope,first,'uncertain');
 await assert.rejects(m.beginUnreceiptedSubmission(scope,second),/history/i);
 await assert.rejects(m.beginUnreceiptedSubmission(scope,second,'8a7b317f-e038-4c76-aed4-72fdd399410a'),/history/i);
 const replacement=plain(await m.beginUnreceiptedSubmission(scope,second,first.toUpperCase()));
 await m.finishUnreceiptedSubmission(scope,first,'accepted');
 const afterStale=plain(await m.readUnreceiptedSubmission(scope));
 assert.ok(afterStale.attempt,'stale completion must preserve the replacement marker');
 assert.deepEqual(afterStale,{attempt:replacement,inFlight:true});
 await m.finishUnreceiptedSubmission(scope,second,'uncertain');
 await assert.rejects(m.acknowledgeUnreceiptedSubmission(scope,first),/changed/i);
 await m.acknowledgeUnreceiptedSubmission(scope,second.toUpperCase());
 assert.deepEqual(plain(await m.readUnreceiptedSubmission(scope)),{attempt:null,inFlight:false});
});

test('Unreceipted accepted, rejected and never-sent outcomes clear only their own scoped marker',async()=>{
 for(const outcome of['accepted','rejected','not-sent']){
  const storage=new Map(),m=(await fixture(['submission-uncertainty'],{storage})).get('submission-uncertainty');
  const a={owner:'alice',scope:'public',problemCode:'A'},b={...a,scope:'homework:c1'},id='9a7b317f-e038-4c76-aed4-72fdd399410a',other='4c0a22df-965e-4a5b-877b-5b8b4e587822';
  await m.beginUnreceiptedSubmission(a,id);await m.beginUnreceiptedSubmission(b,other);
  await m.finishUnreceiptedSubmission(a,id,outcome);
  assert.deepEqual(plain(await m.readUnreceiptedSubmission(a)),{attempt:null,inFlight:false});
  assert.equal((await m.readUnreceiptedSubmission(b)).attempt.id,other);assert.equal((await m.readUnreceiptedSubmission(b)).inFlight,true);
 }
});

test('Unreceipted completion and acknowledgement write failures preserve warning bytes for a remount',async()=>{
 let durable=null,fail=false;const scope={owner:'alice',scope:'public',problemCode:'A'},id='9a7b317f-e038-4c76-aed4-72fdd399410a';
 const stubs={'./transport':{shellInvoke:async()=>async(command,args)=>{if(command==='submission_warning_get')return durable;assert.equal(command,'submission_warning_put');if(fail)throw Error('write refused');durable=args.plaintext;}}};
 const m=(await fixture(['submission-uncertainty'],{stubs})).get('submission-uncertainty');
 await m.beginUnreceiptedSubmission(scope,id);const before=durable;fail=true;
 await assert.rejects(m.finishUnreceiptedSubmission(scope,id,'accepted'));assert.equal(durable,before);
 assert.equal((await m.readUnreceiptedSubmission(scope)).inFlight,false);
 await assert.rejects(m.acknowledgeUnreceiptedSubmission(scope,id));assert.equal(durable,before);
 const fresh=(await fixture(['submission-uncertainty'],{stubs})).get('submission-uncertainty');
 assert.equal((await fresh.readUnreceiptedSubmission(scope)).attempt.id,id);
 fail=false;await fresh.acknowledgeUnreceiptedSubmission(scope,id);assert.equal((await fresh.readUnreceiptedSubmission(scope)).attempt,null);
});

test('Unreceipted warning listeners follow their exact scope and unsubscribe on disposal',async()=>{
 const m=(await fixture(['submission-uncertainty'])).get('submission-uncertainty');
 const scope={owner:'alice',scope:'public',problemCode:'A'},id='9a7b317f-e038-4c76-aed4-72fdd399410a';
 let events=0,other=0;const off=m.onUnreceiptedSubmissionChange({...scope,owner:'ALICE'},()=>events++);
 m.onUnreceiptedSubmissionChange({...scope,scope:'homework:c1'},()=>other++);
 m.onUnreceiptedSubmissionChange(scope,()=>{throw Error('retired UI');});
 await m.beginUnreceiptedSubmission(scope,id);await m.finishUnreceiptedSubmission(scope,id,'uncertain');
 assert.equal(events,2);assert.equal(other,0);off();await m.acknowledgeUnreceiptedSubmission(scope,id);assert.equal(events,2);
});

test('Unreceipted warning capacity belongs to each owner and manager lists inaccessible scopes without replay data',async()=>{
 for(const native of[false,true]){
  const storage=new Map(),durable=new Map();
  const stubs=native?{'./transport':{shellInvoke:async()=>async(command,args)=>{assert.match(args.name,/^submission-warning-[A-Za-z0-9_-]{43}$/);assert.ok(args.name.length<=64);if(command==='submission_warning_get')return durable.get(args.name)??null;assert.equal(command,'submission_warning_put');durable.set(args.name,args.plaintext);}}}:{};
  const m=(await fixture(['submission-uncertainty'],{storage,stubs})).get('submission-uncertainty');
  for(let i=0;i<32;i++){const scope={owner:'alice',scope:'homework:inaccessible-'+i,problemCode:'A'},id=`${i.toString(16).padStart(8,'0')}-e038-4c76-aed4-72fdd399410a`;await m.beginUnreceiptedSubmission(scope,id);await m.finishUnreceiptedSubmission(scope,id,'uncertain');}
  await assert.rejects(m.beginUnreceiptedSubmission({owner:'alice',scope:'public',problemCode:'overflow'},'9a7b317f-e038-4c76-aed4-72fdd399410a'),/too many/i);
  const bob={owner:'bob',scope:'public',problemCode:'A'},id='4c0a22df-965e-4a5b-877b-5b8b4e587822';
  await m.beginUnreceiptedSubmission(bob,id);
  const a=await m.listUnreceiptedSubmissions(' ALICE '),b=await m.listUnreceiptedSubmissions('bob');
  assert.equal(a.length,32);assert.equal(b.length,1);assert.equal(b[0].attempt.id,id);assert.equal(b[0].inFlight,true);
  assert.ok(a.every(x=>x.attempt.scope.startsWith('homework:inaccessible-')&&!x.inFlight));
  assert.ok(a.every(x=>JSON.stringify(Object.keys(x.attempt).sort())===JSON.stringify(['createdAt','id','owner','problemCode','scope'])));
  await m.acknowledgeUnreceiptedSubmission(a[0].attempt,a[0].attempt.id);
  assert.equal((await m.listUnreceiptedSubmissions('alice')).length,31);assert.equal((await m.listUnreceiptedSubmissions('bob')).length,1);
 }
});

test('Workspace reads send both opening parameters or neither',async()=>{
 const urls=[];
 const f=await fixture(['api'],{stubs:{'./device':{deviceId:()=>'device-fixture'},'./server-clock':{observeServerTime(){}},
  './transport':{transport:async(method,url)=>{assert.equal(method,'GET');urls.push(url);return{status:200,json:{},text:'{}'}}}}});
 const {api}=f.get('api');
 for(const options of [undefined,{participation_id:42},{problem_code:'B'},{participation_id:42,problem_code:'  '},
   ...[null,0,-1,1.5,'42',Number.MAX_SAFE_INTEGER+1].map(participation_id=>({participation_id,problem_code:'B'}))]){
  await api.workspace('fixture-token','contest/a',options);
  assert.match(urls.at(-1),/\/contests\/contest%2Fa\/workspace$/);
 }
 await api.workspace('fixture-token','contest/a',{participation_id:42,problem_code:'B&1'});
 assert.match(urls.at(-1),/\/workspace\?participation_id=42&problem_code=B%261$/);
});
test('Contest submission receipt recovery reuses the original idempotency key and required contract fields',async()=>{
 const calls=[];const response={detail:'accepted',submission_id:73,replaced_existing:false};
 const f=await fixture(['api'],{stubs:{'./device':{deviceId:()=>'device-fixture'},'./server-clock':{observeServerTime(){}},'./transport':{transport:async(...args)=>{calls.push(args);return{status:200,json:response,text:JSON.stringify(response)}}}}});
 const a=f.get('api'),key='9a7b317f-e038-4c76-aed4-72fdd399410a';
 assert.deepEqual(plain(await a.api.submitContest('fixture-token','contest/a','P 1','PY3','print(1)',42,key)),response);
 assert.deepEqual(plain(await a.api.contestSubmissionIntent('fixture-token','contest/a','P 1',42,key)),response);
 assert.equal(calls.length,2);
 const [method,url,headers,body]=calls[0];assert.equal(method,'POST');assert.match(url,/contests/);assert.match(url,/contest%2Fa/);assert.match(url,/P%201/);
 assert.equal(headers['Idempotency-Key'],key);assert.equal(headers['X-Device-Id'],'device-fixture');assert.equal(JSON.parse(body).participation_id,42);
 const [readMethod,readUrl,readHeaders,readBody]=calls[1];assert.equal(readMethod,'GET');assert.equal(readBody,undefined);
 assert.match(readUrl,/contest%2Fa/);assert.match(readUrl,/P%201/);assert.match(readUrl,/participation_id=42/);
 assert.equal(readHeaders['Idempotency-Key'],key);assert.equal(readHeaders['X-Device-Id'],'device-fixture');assert.equal(readHeaders.Authorization,'Bearer fixture-token');
});
test('Explicit pending retry reuses the saved payload and key exactly once',async()=>{
 const calls=[], response={detail:'accepted',submission_id:74,replaced_existing:false};
 const key='4c0a22df-965e-4a5b-877b-5b8b4e587826';
 const f=await fixture(['api'],{stubs:{'./device':{deviceId:()=>'device-fixture'},'./server-clock':{observeServerTime(){}},'./transport':{transport:async(...args)=>{calls.push(args);return{status:200,json:response,text:JSON.stringify(response)}}}}});
 const result=await f.get('api').api.retryContestSubmissionIntent('fixture-token','c','p','PY3','print(1)\n',7,key);
 assert.equal(result.submission_id,74); assert.equal(calls.length,1);
 assert.equal(calls[0][0],'POST'); assert.equal(calls[0][2]['Idempotency-Key'],key);
 assert.equal(JSON.parse(calls[0][3]).source,'print(1)\n');
});
test('Ambiguous contest submit recovers a 5xx commit with the identical key and never retries the POST',async()=>{
 const calls=[],key='4c0a22df-965e-4a5b-877b-5b8b4e587822',receipt={detail:'accepted',submission_id:91,replaced_existing:true};
 const f=await fixture(['api'],{stubs:{'./device':{deviceId:()=>'device-fixture'},'./server-clock':{observeServerTime(){}},'./transport':{transport:async(...args)=>{calls.push(args);return calls.length===1?{status:503,json:{detail:'temporary'},text:'temporary'}:{status:200,json:receipt,text:JSON.stringify(receipt)}}}}});
 assert.deepEqual(plain(await f.get('api').api.submitContestRecovering('fixture-token','c','p','PY3','print(1)',7,key)),receipt);
 assert.equal(calls.length,2);assert.equal(calls[0][0],'POST');assert.equal(calls[1][0],'GET');
 assert.equal(calls[0][2]['Idempotency-Key'],key);assert.equal(calls[1][2]['Idempotency-Key'],key);assert.match(calls[1][1],/participation_id=7/);
});
test('Unconfirmed receipt is visible and no second submit is sent; 408 recovers while other 4xx does not query receipt',async()=>{
 for(const statuses of [[502,404],[408,404],[400]]){const calls=[],key='4c0a22df-965e-4a5b-877b-5b8b4e587823';
  const f=await fixture(['api'],{stubs:{'./device':{deviceId:()=>'device-fixture'},'./server-clock':{observeServerTime(){}},'./transport':{transport:async(...args)=>{calls.push(args);return{status:statuses[calls.length-1],json:{detail:'failure'},text:'failure'}}}}});
  await assert.rejects(f.get('api').api.submitContestRecovering('fixture-token','c','p','PY3','print(1)',7,key),e=>e.name==='SubmissionOutcomeUncertainError'||e.status===400);
  assert.equal(calls.length,statuses.length);assert.equal(calls[0][0],'POST');if(statuses.length===2)assert.equal(calls[1][0],'GET');
 }
});
test('Malformed successful submit response checks one receipt and preserves uncertainty',async()=>{
 const calls=[], key='4c0a22df-965e-4a5b-877b-5b8b4e587824';
 const f=await fixture(['api'],{stubs:{'./device':{deviceId:()=>'device-fixture'},'./server-clock':{observeServerTime(){}},'./transport':{transport:async(...args)=>{calls.push(args);return calls.length===1?{status:200,json:{detail:'accepted'},text:'accepted'}:{status:200,json:{detail:'accepted'},text:'accepted'}}}}});
 await assert.rejects(f.get('api').api.submitContestRecovering('fixture-token','c','p','PY3','print(1)',7,key),e=>e.name==='SubmissionOutcomeUncertainError');
 assert.deepEqual(calls.map(x=>x[0]),['POST','GET']);
});
test('Expired pending intents are excluded before a new record is admitted',async()=>{
 const storage=new Map(), f=await fixture(['submission-intents'],{storage});
 const m=f.get('submission-intents'), old={id:'9a7b317f-e038-4c76-aed4-72fdd399410b',owner:'Alice',contestKey:'c',problemCode:'p',languageKey:'PY3',participationId:1,source:'x',createdAt:Date.now()-8*24*60*60*1000};
 storage.set('delcc-submission-intents-v1',JSON.stringify({version:1,intents:[old]}));
 assert.deepEqual(plain(await m.listPendingSubmissionIntents('alice')),[]);
 await m.savePendingSubmissionIntent({...old,id:'4c0a22df-965e-4a5b-877b-5b8b4e587825',createdAt:Date.now()});
 assert.equal((await m.listPendingSubmissionIntents('alice')).length,1);
});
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
test('Tool detection retries a failed desktop scan and retains the last good result on rescan failure',async()=>{
 const calls=[];
 const core={Channel:class{},invoke:async(cmd,{force})=>{
  assert.equal(cmd,'cph_detect');calls.push(force);
  if(calls.length!==2)throw Error('detection unavailable');
  return [{lang_key:'cpp',binary:'cached-compiler'}];
 }};
 const f=await fixture(['transport','cph'],{core,globals:{window:{__TAURI_INTERNALS__:{}}}});
 const c=f.get('cph');
 await assert.rejects(c.detectOnce(),/detection unavailable/);
 assert.equal((await c.detectOnce())[0].binary,'cached-compiler');
 await assert.rejects(c.forceRedetect(),/detection unavailable/);
 assert.equal((await c.detectOnce())[0].binary,'cached-compiler');
 assert.deepEqual(calls,[false,false,true]);
 const browser=await fixture(['transport','cph'],{core,globals:{window:{}}});
 assert.deepEqual(plain(await browser.get('cph').detectOnce()),[]);
});
test('Settings rescan and concurrent reads share the latest toolchain result',async()=>{
 const initial=defer(),rescan=defer(),calls=[];
 const core={Channel:class{},invoke:async(cmd,{force})=>{
  assert.equal(cmd,'cph_detect');calls.push(force);return force?rescan.promise:initial.promise;
 }};
 const f=await fixture(['transport','cph'],{core,globals:{window:{__TAURI_INTERNALS__:{}}}});
 const c=f.get('cph'),first=c.detectOnce(),refresh=c.forceRedetect(),second=c.forceRedetect(),read=c.detectOnce();
 rescan.resolve([{lang_key:'cpp',binary:'new'}]);await flush();
 initial.resolve([{lang_key:'cpp',binary:'old'}]);await first;
 for(const rows of await Promise.all([refresh,second,read,c.detectOnce()]))assert.equal(rows[0].binary,'new');
 assert.equal(c.toolchainFor('cpp').binary,'new');assert.deepEqual(calls,[false,true]);
});
test('Case pool imports never erase unreadable or partly invalid stored data',async()=>{
 const pool=JSON.stringify({format:'delcc-cases',version:1,cases:[{input:'new'}]});
 for(const raw of ['bad JSON','{}',JSON.stringify([{id:'valid',input:'old'},null])]){
  const f=await fixture(['cph'],{storage:new Map([['cph-tc:x',raw]])});
  assert.throws(()=>f.get('cph').importCasePool('x',pool),/could not be read/);
  assert.equal(f.storage.get('cph-tc:x'),raw);
 }
 let writes=0;
 const f=await fixture(['cph'],{globals:{localStorage:{getItem(){throw Error('storage offline')},setItem(){writes++}}}});
 assert.throws(()=>f.get('cph').importCasePool('x',pool),/could not be read/);assert.equal(writes,0);
});
test('Duplicate-only case imports leave the original pool untouched even when storage is full',async()=>{
 const pool=JSON.stringify({format:'delcc-cases',version:1,cases:[{input:'old'}]});let writes=0;
 const f=await fixture(['cph'],{globals:{localStorage:{getItem:()=>JSON.stringify([{id:'valid',input:'old'}]),setItem(){writes++;throw Error('quota')}}}});
 assert.deepEqual(plain(f.get('cph').importCasePool('x',pool)),{added:0,skipped:1});assert.equal(writes,0);
});
test('Development and malformed manifests cannot consume an installer notice',async()=>{
 const manifest={required_version:'1.0.1',installer_url:'fixture',release_id:'first',platform:'windows-x64'};
 let feed=manifest;
 const f=await fixture(['updater'],{stubs:{'./api':{api:{release:async()=>feed}}}}),check=f.get('updater').checkForUpdate;
 assert.equal(await check(),null);
 for(const bad of [{required_version:'1.0.2',development:true},{required_version:'1.0.2'},{...manifest,required_version:123}]){
  feed=bad;assert.equal(await check(),null);assert.equal(f.storage.get('delcc-last-seen-release'),'1.0.1');
 }
 feed={...manifest,required_version:'1.0.2'};
 const notice=await check();assert.equal(notice.prevVersion,'1.0.1');assert.equal(notice.version,'1.0.2');assert.equal(await check(),null);
});
test('Browser streams stop on a terminal event, including events followed by more frames in the same chunk',async()=>{
 const f=await streamFixture(['event: down\ndata: end\n\nevent: ready\ndata: {}\n\nevent: update\ndata: 1\n\n']);
 const handle=await f.handle();assert.equal(await f.down,'end');await flush();
 assert.equal(f.ready.length,0);assert.equal(f.updates.length,0);assert.equal(f.counters().cancels,1);handle.close();
});
test('Closing while fetch is opening cancels a late silent stream without calling onDown',async()=>{
 const response=defer(),events=[];let cancels=0;
 const f=await fixture(['substream'],{core:{invoke(){},Channel:class{}},globals:{window:{},fetch:()=>response.promise}});
 const handle=await f.get('substream').openSubmissionStream({type:'public'},'fixture',{onReady:()=>events.push('ready'),onUpdate:()=>events.push('update'),onDown:()=>events.push('down')});
 handle.close();handle.close();
 const body=new ReadableStream({cancel(){cancels++}});response.resolve({ok:true,status:200,body});await flush();
 assert.equal(cancels,1);assert.equal(body.locked,false);assert.deepEqual(events,[]);
});
test('Terminal native events before IPC resolves close once, suppress later messages and never enter browser fallback',async()=>{
 let channel,fetches=0;const stops=[],events=[];
 const core={Channel:class{},invoke:async(cmd,args)=>{
  if(cmd==='submission_stream_stop'){stops.push(args.id);return;}
  channel=args.onEvent;
  channel.onmessage(JSON.stringify({event:'down',data:'HTTP 503'}));
  channel.onmessage(JSON.stringify({event:'ready',data:'{}'}));return 42;
 }};
 const f=await fixture(['substream'],{core,globals:{window:{__TAURI_INTERNALS__:{}},fetch(){fetches++}}});
 const handle=await f.get('substream').openSubmissionStream({type:'public'},'fixture',{onReady:()=>events.push('ready'),onUpdate:()=>events.push('update'),onDown:r=>events.push(r)});
 channel.onmessage(JSON.stringify({event:'closed',data:'EOF'}));
 assert.deepEqual(stops,[42]);handle.close();handle.close();assert.deepEqual(stops,[42]);assert.deepEqual(events,['HTTP 503']);assert.equal(fetches,0);
});
test('Verdict updates during a pending detail request schedule one immediate follow-up and release timers',async()=>{
 const first=defer(),second=defer(),states=[];let handlers,closed=0,reads=0;
 const f=await fixture(['verdict'],{stubs:{'./api':{api:{submission:()=>++reads===1?first.promise:second.promise}},'./substream':{openSubmissionStream:async(_kind,_token,h)=>{handlers=h;return {close(){closed++}}}}}});
 const stop=f.get('verdict').watchVerdict({id:1,participationId:2,token:()=> 'fixture',onState:s=>states.push(s.is_terminal),onTimeout:assert.fail,onError:assert.fail});
 handlers.onReady({});handlers.onUpdate();handlers.onUpdate();first.resolve({is_terminal:false});await flush();
 assert.equal(reads,2);assert.deepEqual(states,[false]);second.resolve({is_terminal:true});await flush();
 stop();assert.deepEqual(states,[false,true]);assert.equal(closed,1);assert.equal(f.timers.size,0);
});
test('Verdict deadline covers an unresolved detail and rejects late results, including late stream handles',async()=>{
 const open=defer(),detail=defer(),events=[];let closed=0;
 const f=await fixture(['verdict'],{stubs:{'./api':{api:{submission:()=>detail.promise}},'./substream':{openSubmissionStream:()=>open.promise}}});
 f.get('verdict').watchVerdict({id:1,participationId:2,maxMs:750,token:()=> 'fixture',onState:()=>events.push('state'),onTimeout:last=>events.push(last),onError:assert.fail});
 const timer=[...f.timers.values()].find(t=>t.ms===750);assert.ok(timer);timer.fn();
 open.resolve({close(){closed++}});detail.resolve({is_terminal:true});await flush();
 assert.deepEqual(events,[null]);assert.equal(closed,1);assert.equal(f.timers.size,0);
});
test('Verdict watcher stops before a poll if the session vanished',async()=>{
 let reads=0,active=true;
 const f=await fixture(['verdict'],{stubs:{'./api':{api:{submission:async()=>{reads++;return {is_terminal:false}}}},'./substream':{openSubmissionStream:assert.fail}}});
 f.get('verdict').watchVerdict({id:1,token:()=>active?'fixture':null,onState(){},onTimeout:assert.fail,onError:assert.fail});
 await flush();active=false;const poll=[...f.timers.values()].find(t=>t.ms===2000);assert.ok(poll);poll.fn();await flush();
 assert.equal(reads,1);assert.equal(f.timers.size,0);
});
test('Export and import preserve the expected-output checkbox state',async()=>{
 const f=await fixture(['cph']),c=f.get('cph');
 c.saveCases('x',[{id:'one',input:'1',expected:null},{id:'two',input:'2',expected:''}]);
 c.importCasePool('y',c.exportCasePool('x'));
 assert.deepEqual(plain(c.loadCases('y').map(row=>row.expected)),[null,'']);
});
test('Profile write outcomes are snapshot-based, ordered, and recover after failure',async()=>{
 const held=defer(),writes=[];let fail=false;
 const f=await fixture(['profiles','vault'],{stubs:{'./transport':{shellInvoke:async()=>async()=>null},
  './secure':{secureGet:async()=> '[]',securePut:async(_name,json)=>{writes.push(JSON.parse(json));if(writes.length===1)await held.promise;return !fail;}}}});
 const p=f.get('profiles');await p.initProfiles();
 const rows=[{id:'fixture',username:'first',locked:false,lockHash:null,savedPwEnc:null,needsReauth:false,token:null}];
 const first=p.saveProfiles(rows);await flush();rows[0].username='second';const second=p.saveProfiles(rows);
 assert.equal(writes.length,1);held.resolve();assert.equal(await first,true);assert.equal(await second,true);
 assert.deepEqual(writes.map(x=>x[0].username),['first','second']);
 fail=true;assert.equal(await p.saveProfiles(rows),false);fail=false;assert.equal(await p.saveProfiles(rows),true);
});

test('Logout waits for profile durability and reports failed writes with confirmed or offline revocation',async()=>{
 for(const [failed,offline] of [[true,false],[true,true],[false,false]]){
  const profile={id:'fixture',username:'fixture',locked:false,lockHash:null,savedPwEnc:null,needsReauth:false,token};
  const disk=new Map([['auth',JSON.stringify(token)],['profiles',JSON.stringify([profile])]]),held=defer();let profileWrite=false;
  const stubs={...authStubs(),'./transport':{shellInvoke:async()=>async()=>null},
   './api':{...authStubs()['./api'],api:{logout:async()=>{if(offline)throw Error('offline fixture');}}},
   './secure':{secureGet:async name=>disk.get(name)??null,secureDel:async name=>{disk.delete(name);return true;},securePut:async(name,json)=>{if(name==='profiles'){profileWrite=true;await held.promise;if(failed)return false;}disk.set(name,json);return true;}}};
  const f=await fixture(['auth','profiles','vault'],{stubs,globals:{navigator:{onLine:!offline}}});
  const a=f.get('auth'),p=f.get('profiles');await a.initAuthStore();await p.initProfiles();
  a.onTokenChange(value=>{const rows=p.loadProfiles();rows[0].token=value;return p.saveProfiles(rows);});
  let state,settled=false;const pending=a.logout(value=>state=value).then(value=>{settled=true;return value;});
  await flush();assert.equal(profileWrite,true);assert.equal(settled,false);assert.equal(a.accessToken(),null);
  held.resolve();assert.equal(await pending,!failed);assert.equal(state,offline?'offline':'confirmed');
  const restart=await fixture(['profiles','vault'],{stubs});await restart.get('profiles').initProfiles();
  assert.equal(restart.get('profiles').loadProfiles()[0].token!==null,failed);
 }
});

test('Public and homework ambiguous submissions send one POST, expose uncertainty, and never invent receipt reads',async()=>{
 for(const homework of [false,true])for(const status of [200,408,502,400]){
  const calls=[];const f=await fixture(['api'],{stubs:{'./device':{deviceId:()=>'fixture-device'},'./server-clock':{observeServerTime(){}},
   './transport':{transport:async(...args)=>{calls.push(args);return{status,json:{detail:'fixture'},text:'fixture'};}}}});
  const a=f.get('api').api;
  await assert.rejects(homework?a.submitHomework('fixture-token','c','p','PY3','print(1)'):a.submitPublic('fixture-token','p','PY3','print(1)'),e=>status===400?e.status===400:e.name==='SubmissionOutcomeUncertainError');
  assert.equal(calls.length,1);assert.equal(calls[0][0],'POST');
 }
});

test('Explicit empty expectations remain distinct from unscored cases through import and export',async()=>{
 const f=await fixture(['cph']);const c=f.get('cph');assert.equal(c.newCase().expected,null);
 assert.equal(c.importCasePool('empty',JSON.stringify({format:'delcc-cases',version:1,cases:[{input:'',expected:null},{input:'',expected:''}]})).added,2);
 assert.deepEqual(plain(c.loadCases('empty').map(x=>x.expected)),[null,'']);
 assert.equal(c.importCasePool('again',c.exportCasePool('empty')).added,2);
 assert.deepEqual(plain(c.loadCases('again').map(x=>x.expected)),[null,'']);
});

test('Historical version-1 blank expectations require explicit review and retain intentional no-output checks',async()=>{
 const original=JSON.stringify([
  {id:'legacy-blank',input:'unknown old answer',expected:''},
  {id:'intentional-blank',input:'must print nothing',expected:''},
  {id:'unscored',input:'input only',expected:null},
 ]);
 const storage=new Map([['cph-tc:upgrade',original]]);
 const f=await fixture(['cph'],{storage});const c=f.get('cph');
 const rows=c.loadCases('upgrade');
 assert.deepEqual(plain(rows.map(x=>x.expected)),['','',null]);
 assert.equal(storage.get('cph-tc:upgrade'),original,'reading must not rewrite ambiguous historical data');
 const backup=c.exportCasePool('upgrade');
 assert.equal(JSON.parse(backup).version,1);
 assert.deepEqual(JSON.parse(backup).cases.map(x=>x.expected),['','',null]);
 // Corrected reimport is append-only: it cannot identify and remove an old
 // scored-empty row merely because the same input now has no known answer.
 assert.equal(c.importCasePool('upgrade',JSON.stringify({format:'delcc-cases',version:1,cases:[{input:'unknown old answer',expected:null}]})).added,1);
 assert.deepEqual(plain(c.loadCases('upgrade').filter(x=>x.input==='unknown old answer').map(x=>x.expected)),['',null]);
 // The user reviews the old row and explicitly marks only that row unscored.
 const reviewed=c.loadCases('upgrade');reviewed.find(x=>x.id==='legacy-blank').expected=null;
 assert.equal(c.saveCases('upgrade',reviewed),true);
 assert.deepEqual(plain(c.loadCases('upgrade').map(x=>x.expected)),[null,'',null,null]);
 assert.equal(c.importCasePool('reviewed',c.exportCasePool('upgrade')).added,3);
 assert.deepEqual(plain(c.loadCases('reviewed').map(x=>x.expected)),[null,'',null]);
 assert.equal(c.importCasePool('backup',backup).added,3);
 assert.deepEqual(plain(c.loadCases('backup').map(x=>x.expected)),['','',null]);
});

test('Public and homework successful receipts retain encoded destinations, payloads and IDs',async()=>{
 for(const homework of [false,true]) {
  const calls=[],receipt={submission_id:314,detail:'accepted'};
  const f=await fixture(['api'],{stubs:{'./device':{deviceId:()=>'fixture-device'},'./server-clock':{observeServerTime(){}},
   './transport':{transport:async(...args)=>{calls.push(args);return{status:200,json:receipt,text:JSON.stringify(receipt)};}}}});
  const a=f.get('api').api;
  const result=await (homework?a.submitHomework('fixture-token','contest/a','P 1','PY3','print(1)\n'):a.submitPublic('fixture-token','P 1','PY3','print(1)\n'));
  assert.deepEqual(plain(result),receipt);assert.equal(calls.length,1);assert.match(calls[0][1],/P%201\/submit$/);
  if(homework)assert.match(calls[0][1],/contest%2Fa\/homework/);
  assert.deepEqual(JSON.parse(calls[0][3]),{language_key:'PY3',source:'print(1)\n'});
 }
});

test('Browser body failures reject successful reads and retain the known HTTP error status',async()=>{
 let status=200;const f=await fixture(['transport'],{core:{invoke(){}},globals:{window:{},AbortSignal,fetch:async()=>({status,ok:status===200,text:async()=>{throw Error('interrupted')}})}});
 const t=f.get('transport');
 await assert.rejects(t.transport('GET','fixture',{}),/interrupted/);
 await assert.rejects(t.siteGet('/fixture'),/interrupted/);
 status=503;assert.deepEqual(plain(await t.transport('GET','fixture',{})),{status:503,text:'',json:{}});
});
test('Browser asset fetch cancels rejected bodies and releases accepted and oversized readers',async()=>{
 let response,cancels=0;const f=await fixture(['transport'],{core:{invoke(){}},globals:{window:{},AbortSignal,fetch:async()=>response}});
 for(const [ok,type,size,expected]of [[false,'image/png',1,null],[true,'text/html',1,null],[true,'image/png',2000001,null],[true,'image/png',1,'data:image/png;base64,AA==']]){
  const body=new ReadableStream({start(c){c.enqueue(new Uint8Array(size));if(expected)c.close()},cancel(){cancels++;return new Promise(()=>{})}});
  response={ok,body,headers:{get:()=>type}};
  assert.equal(await f.get('transport').fetchAsset('fixture'),expected);assert.equal(body.locked,false);
 }
 assert.equal(cancels,3);
});
let passed=0;for(const[name,run]of tests){let timeout;try{await Promise.race([run(),new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error("regression timed out")),5000)})]);clearTimeout(timeout);passed++;console.log('PASS '+name)}catch(e){clearTimeout(timeout);console.error('FAIL '+name);console.error(e);process.exitCode=1;break}}
console.log(`${passed}/${tests.length} audit shared contracts passed`);
