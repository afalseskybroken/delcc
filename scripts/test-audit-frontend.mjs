// Offline, source-extracted regressions for the December 2 frontend repairs.
// Only the named source declarations are evaluated; no app/network/native work runs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { webcrypto } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(path.join(repo,'package.json'));
const ts=require('typescript');
const source=file=>fs.readFileSync(path.join(repo,file),'utf8');
const compile=(code,file='fixture.ts')=>ts.transpileModule(code,{fileName:file,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
function ast(file){return ts.createSourceFile(file,source(file),ts.ScriptTarget.Latest,true,file.endsWith('tsx')?ts.ScriptKind.TSX:ts.ScriptKind.TS);}
function find(file,name){const sf=ast(file);let found;function walk(n){if(!found&&n.name?.getText(sf)===name&&(ts.isVariableDeclaration(n)||ts.isFunctionDeclaration(n)||ts.isMethodDeclaration(n)||ts.isPropertyDeclaration(n)))found=n;ts.forEachChild(n,walk);}walk(sf);assert.ok(found,`${file}: ${name}`);return{node:found,sf};}
function declaration(file,name){const{node,sf}=find(file,name);if(ts.isVariableDeclaration(node))return node.parent.parent.getText(sf);return node.getText(sf);}
function method(file,name,env={}){const{node,sf}=find(file,name);const code=`${node.modifiers?.some(m=>m.kind===ts.SyntaxKind.AsyncKeyword)?'async ':''}function ${name}(${node.parameters.map(p=>p.getText(sf)).join(',')}) ${node.body.getText(sf)}\n${name};`;return vm.runInNewContext(compile(code),{console,URLSearchParams,Map,Set,...env});}
function expression(file,name){const{node,sf}=find(file,name);return node.initializer.getText(sf);}
function variables(file,names){return [...new Set(names.map(n=>declaration(file,n)))].join('\n');}
const defer=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
const settle=()=>new Promise(resolve=>setImmediate(resolve));
let checks=0;async function test(name,run){if(process.env.AUDIT_FRONTEND_ONLY&&!name.includes(process.env.AUDIT_FRONTEND_ONLY))return;await run();checks++;console.log('PASS '+name);}
const APP='src/tmath/app.ts', SOLVE='src/tmath/solve.ts', MAIN='src/main.ts';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const t=(key,vars={})=>key+':'+Object.values(vars).join('|');
function contestRecoveryHarness() {
  const read=defer(), action=defer(), writes=[], buttons=[];
  const row={id:'9a7b317f-e038-4c76-aed4-72fdd399410a',owner:'alice',contestKey:'contest/a',problemCode:'A',languageKey:'PY3',participationId:42,source:'print(1)\n',createdAt:Date.now()};
  const other={...row,id:'4c0a22df-965e-4a5b-877b-5b8b4e587822',owner:'bob'};
  const original=JSON.stringify({version:1,intents:[row,other]});
  let durable=original, failAcknowledge=false, reads=0, puts=0, posts=0, lookups=0, redirects=0;
  const context=vm.createContext({exports:{},window:{__TAURI_INTERNALS__:{},confirm:()=>true},TextEncoder,
    require:id=>{assert.equal(id,'./transport');return {shellInvoke:async()=>async(command,args)=>{
      assert.equal(args.name,'submission-intents');
      if(command==='secure_get'){reads++;await read.promise;return durable;}
      assert.equal(command,'secure_put');puts++;
      if(failAcknowledge)throw Error('fixture write unavailable');
      durable=args.plaintext;
    }};},
    localStorage:{getItem(){assert.fail('native recovery must not read browser storage');},setItem(){assert.fail('native recovery must not write browser storage');}},
  });
  vm.runInContext(compile(source('src/lib/submission-intents.ts')),context);
  const store=context.exports;
  const record=kind=>writes.push({kind,session:context.session});
  function element(tag) {
    let hidden=true,disabled=false,value='';
    const el={tag,children:[],className:'',get isConnected(){return pane.isConnected;},
      get hidden(){return hidden;},set hidden(next){hidden=next;record('hidden');},
      get disabled(){return disabled;},set disabled(next){disabled=next;record('disabled');},
      get textContent(){return value;},set textContent(next){value=next;record('text');},
      append(child){this.children.push(child);record('append');},
      replaceChildren(){this.children=[];record('replace');},
    };
    if(tag==='button')buttons.push(el);
    return el;
  }
  const pane=element('pane');Object.defineProperty(pane,'isConnected',{value:true,writable:true});
  class SubmissionOutcomeUncertainError extends Error {}
  Object.assign(context,{session:1,disposed:false,submitting:false,pendingBusy:false,pendingLoading:false,unresolved:false,
    noReceiptScope:null,pendingOwner:'alice',contestMode:true,
    args:{contestKey:row.contestKey,code:row.problemCode,participationId:42,onSubmissions:()=>redirects++},
    problem:{can_submit:true,allowed_languages:['PY3']},
    ownsSession:()=>context.session===1,pendingHost:()=>pane,contestEligible:()=>true,violates:()=>false,
    controls(){if(!context.disposed&&context.session===1)record('controls');},
    document:{createElement:element},t:key=>key,token:()=>'fixture-token',
    note:()=>record('note'),SubmissionOutcomeUncertainError,
    listPendingSubmissionIntents:store.listPendingSubmissionIntents,
    acknowledgePendingSubmissionIntent:store.acknowledgePendingSubmissionIntent,
    api:{
      contestSubmissionIntent:(_token,contest,problem,participation,id)=>{lookups++;assert.deepEqual([contest,problem,participation,id],[row.contestKey,row.problemCode,row.participationId,row.id]);return action.promise;},
      retryContestSubmissionIntent:(_token,contest,problem,language,code,participation,id)=>{posts++;assert.deepEqual([contest,problem,language,code,participation,id],[row.contestKey,row.problemCode,row.languageKey,row.source,row.participationId,row.id]);return action.promise;},
    },
  });
  vm.runInContext(compile(variables(SOLVE,['canRetryPending','paintPending'])+'\nglobalThis.run=paintPending;'),context);
  return {context,pane,buttons,writes,read,action,row,other,original,store,
    failAcknowledge(){failAcknowledge=true;},
    get durable(){return durable;},get counts(){return {reads,puts,posts,lookups,redirects};},
  };
}
await test('Contest recovery reads preserve records and fence late success or rejection by UI lifetime',async()=>{
  for(const rejectRead of [false,true])for(const replaceSession of [true,false])for(const disposed of [false,true])for(const connected of [true,false]) {
    const h=contestRecoveryHarness(),pending=h.context.run();await settle();
    assert.equal(h.counts.reads,1);h.writes.length=0;
    h.context.session=replaceSession?2:1;h.context.disposed=disposed;h.pane.isConnected=connected;
    if(rejectRead)h.read.reject(Error('fixture read unavailable'));else h.read.resolve();
    await pending;
    const alive=!replaceSession&&!disposed&&connected;
    assert.equal(h.writes.length>0,alive);
    assert.equal(h.durable,h.original);assert.equal(h.counts.puts,0);assert.equal(h.counts.posts,0);assert.equal(h.counts.lookups,0);
    if(alive){
      assert.equal(h.context.pendingLoading,false);assert.equal(h.context.unresolved,true);assert.equal(h.pane.hidden,false);
      if(rejectRead)assert.match(h.pane.textContent,/pendingNotConfirmed.*fixture read unavailable/);
      else assert.equal(h.buttons.length,2);
    }
    h.read.resolve();h.store.resetPendingSubmissionIntentCacheForTests();
    if(!rejectRead){assert.deepEqual(JSON.parse(JSON.stringify(await h.store.listPendingSubmissionIntents('alice'))),[h.row]);}
  }
});
await test('Contest recovery stale buttons cannot dispatch a lookup or retry',async()=>{
  for(const resend of [false,true])for(const replaceSession of [false,true])for(const disposed of [false,true])for(const connected of [false,true]) {
    if(!replaceSession&&!disposed&&connected)continue;
    const h=contestRecoveryHarness(),pending=h.context.run();h.read.resolve();await pending;
    h.writes.length=0;h.context.session=replaceSession?2:1;h.context.disposed=disposed;h.pane.isConnected=connected;
    h.buttons[resend?1:0].onclick();await settle();
    assert.equal(h.counts.posts,0);assert.equal(h.counts.lookups,0);assert.equal(h.writes.length,0);
    assert.equal(h.counts.puts,0);assert.equal(h.durable,h.original);assert.equal(h.context.pendingBusy,false);
  }
});
await test('Contest recovery action finalizers retain durable acknowledgement but suppress stale controls',async()=>{
  for(const resend of [false,true])for(const outcome of ['confirmed','unconfirmed','ack-failed'])for(const replaceSession of [false,true])for(const disposed of [false,true])for(const connected of [false,true]) {
    const h=contestRecoveryHarness(),pending=h.context.run();h.read.resolve();await pending;
    assert.equal(h.buttons.length,2);h.buttons[resend?1:0].onclick();await settle();
    assert.equal(h.context.pendingBusy,true);assert.equal(h.counts.posts,resend?1:0);assert.equal(h.counts.lookups,resend?0:1);
    h.writes.length=0;h.context.session=replaceSession?2:1;h.context.disposed=disposed;h.pane.isConnected=connected;
    if(outcome==='ack-failed')h.failAcknowledge();
    if(outcome==='unconfirmed')h.action.reject(Error('fixture unconfirmed'));else h.action.resolve({submission_id:123});
    await settle();
    const alive=!replaceSession&&!disposed&&connected;
    assert.equal(h.context.pendingBusy,false);assert.equal(h.writes.length>0,alive);
    assert.equal(h.counts.redirects,alive&&outcome==='confirmed'?1:0);
    assert.equal(h.counts.posts,resend?1:0);assert.equal(h.counts.lookups,resend?0:1);
    if(outcome==='confirmed')assert.deepEqual(JSON.parse(h.durable).intents,[h.other]);
    else assert.equal(h.durable,h.original);
    assert.equal(h.counts.puts,outcome==='unconfirmed'?0:1);
  }
});
await test('Uncertain submit status cannot cross a session switch during a deferred recovery repaint',async()=>{
  for(const homework of [false,true]) for(const replaceSession of [false,true]) {
    const storage=new Map(),repaint=defer(),writes=[];let repainting=false,posts=0,redirects=0;
    class ApiError extends Error {}
    class SubmissionOutcomeUncertainError extends Error {}
    const context=vm.createContext({exports:{},window:{},crypto:webcrypto,TextEncoder,btoa,
      require:id=>{assert.equal(id,'./transport');return {shellInvoke:async()=>null};},
      localStorage:{getItem:key=>storage.get(key)??null,setItem:(key,value)=>storage.set(key,value)},
    });
    vm.runInContext(compile(source('src/lib/submission-uncertainty.ts')),context);
    const store=context.exports;
    const status={hidden:true,classList:{toggle(){}},set textContent(value){writes.push({value,session:context.session});}};
    const scope={owner:'alice',scope:homework?'homework:c1':'public',problemCode:'A'};
    const id='9a7b317f-e038-4c76-aed4-72fdd399410a';
    Object.assign(context,{ApiError,SubmissionOutcomeUncertainError,session:1,
      submitting:false,debugging:false,debugBusy:false,disposed:false,switchingLanguage:false,language:'PY3',
      pendingLoading:false,pendingBusy:false,noReceiptInFlight:false,noReceiptBlocked:false,
      noReceiptScope:scope,contestMode:false,pendingOwner:'alice',problem:{can_submit:true},
      ownsSession:()=>context.session===1,source:()=> 'print(1)',violates:()=>false,contestEligible:()=>true,
      args:{code:'A',contestKey:homework?'c1':null,onSubmissions:()=>redirects++},
      token:()=> 'fixture-token',saved(){},controls(){},t:key=>key,$:()=>status,
      newSubmissionIntentKey:()=>id,
      beginUnreceiptedSubmission:store.beginUnreceiptedSubmission,
      finishUnreceiptedSubmission:store.finishUnreceiptedSubmission,
      paintPending:async()=>{repainting=true;await repaint.promise;},
    });
    const dispatch=async(language,code)=>{
      posts++;assert.equal(language,'PY3');assert.equal(code,'print(1)');
      assert.equal((await store.readUnreceiptedSubmission(scope)).attempt.id,id);
      throw new SubmissionOutcomeUncertainError();
    };
    context.api={submitPublic:(_token,_code,language,code)=>dispatch(language,code)};
    if(homework)context.args.submit=dispatch;
    vm.runInContext(compile(variables(SOLVE,['note'])+'\n'+declaration(SOLVE,'submit')+'\nglobalThis.run=submit;'),context);
    const pending=context.run();await settle();
    assert.equal(repainting,true);assert.equal(posts,1);
    assert.deepEqual(writes,[{value:'problem.submitting',session:1}]);
    const before=await store.readUnreceiptedSubmission(scope);
    assert.equal(before.attempt.id,id);assert.equal(before.inFlight,false);
    if(replaceSession)context.session++; // Keep the pane mounted to isolate session ownership.
    repaint.resolve();await pending;
    assert.deepEqual(writes,replaceSession?[{value:'problem.submitting',session:1}]:[
      {value:'problem.submitting',session:1},{value:'problem.submitUncertainNoReceipt',session:1},
    ]);
    assert.equal(redirects,0);assert.equal(posts,1);assert.equal(context.submitting,false);
    const after=await store.readUnreceiptedSubmission(scope);
    assert.equal(after.attempt.id,id);assert.equal(after.inFlight,false);
  }
});
await test('A05 HTML interpolation escapes hostile variables exactly once',()=>{const keys=new Set(['problem.confirmBody','drafts.deleteConfirm','subs.showDetails','contests.acBanner']);const payload='A & <tag> "quotes" &amp;';const env={text:(key,vars)=>esc(t(key,vars)),problem:{name:payload},args:{code:'fallback'},d:{name:payload},s:{id:payload},workspace:{accepted_problem_count:payload,next_problem_requirement:payload},String};let seen=0;for(const file of[APP,SOLVE]){const sf=ast(file);function walk(n){if(ts.isCallExpression(n)&&n.expression.getText(sf)==='text'&&ts.isStringLiteral(n.arguments[0])&&keys.has(n.arguments[0].text)){const key=n.arguments[0].text;const result=vm.runInNewContext(compile(n.getText(sf)),env);const expected=esc(t(key,key==='contests.acBanner'?{n:payload,r:payload}:{v:payload}));assert.equal(result,expected,key);seen++;}ts.forEachChild(n,walk);}walk(sf);}assert.equal(seen,4);});
await test('A05 textContent and direct ARIA/title sinks do not use HTML translations',()=>{for(const file of[APP,'src/tmath/settings.ts','src/tmath/community.ts']){const sf=ast(file);function walk(n){if(ts.isBinaryExpression(n)&&ts.isPropertyAccessExpression(n.left)&&['textContent','title'].includes(n.left.name.text)&&ts.isCallExpression(n.right))assert.notEqual(n.right.expression.getText(sf),'text',file);if(ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression)&&n.expression.name.text==='setAttribute'&&ts.isStringLiteral(n.arguments[0])&&['title','aria-label'].includes(n.arguments[0].text)&&ts.isCallExpression(n.arguments[1]))assert.notEqual(n.arguments[1].expression.getText(sf),'text',file);ts.forEachChild(n,walk);}walk(sf);}});
await test('A06 retained fulfilled identity cannot cross a session switch or bind a profile',async()=>{const bootstrap=defer();let version=1,token='fixture-A',writes=0;const auth={sessionVersion:()=>version,accessToken:()=>token,getToken:()=>({access_token:token})};const app={user:null,stopped:false,go(){},syncContestState(){}};app.identify=method(APP,'identify',{auth,api:{me:async()=>({username:'A',gravatar_hash:'present'})},raw:()=>bootstrap.promise});const finish=vm.runInNewContext(compile(`(function(){const finish=${expression(APP,'finish')};return finish;})`),{auth,alive:()=>true,loadProfiles:()=>[],upsertProfile:(_,p)=>[p],saveProfiles:()=>writes++,setActiveId(){},boundOwner:null,logInfo(){}}).call(app);const pending=finish();await settle();version=2;token='fixture-B';bootstrap.reject(Error('session changed'));await pending;assert.equal(app.user,null);assert.equal(writes,0);});
function legacyGoogleHarness(){const identity=defer(),button={textContent:''},writes=[],logins=[];let version=1,current=null;const raw={access_token:'fixture-A',refresh_token:'refresh-A',access_expires_in:'3600',refresh_expires_in:'86400',obtained_at:'1'};const auth={sessionVersion:()=>version,getToken:()=>current,seed(value){version++;current=value?{...value,access_expires_in:Number(value.access_expires_in),refresh_expires_in:Number(value.refresh_expires_in),obtained_at:Number(value.obtained_at)}:null;},rotate(value){current=value;}};const context=vm.createContext({gAbort:null,authedId:'old-owner',profiles:[],S:{layout:'wip'},AbortController,auth,document:{getElementById:()=>button},require:()=>({googleLogin:async()=>raw,GoogleAbort:class extends Error{}}),api:{me:()=>identity.promise},msg(){},openExternal:async()=>true,humanError:String,profList:()=>writes.at(-1)??[],upsertProfile:(_list,p)=>[p],setProfList:list=>writes.push(list),setActiveId(){},paintProfiles(){},afterLogin:async name=>logins.push(name)});vm.runInContext(compile(declaration(MAIN,'wireGoogle')+'\nwireGoogle();'),context);return{identity,button,writes,logins,auth,context,raw};}
await test('A06 legacy Google identity completion cannot bind across a newer session or logout',async()=>{for(const logout of[false,true]){const h=legacyGoogleHarness();const pending=h.button.onclick();await settle();h.auth.seed(logout?null:{...h.raw,access_token:'fixture-B',refresh_token:'refresh-B'});h.context.authedId='new-owner';if(logout)h.identity.reject(Error('session changed'));else h.identity.resolve({username:'A'});await pending;assert.equal(h.writes.length,0);assert.equal(h.logins.length,0);assert.equal(h.context.authedId,'new-owner');assert.equal(h.auth.getToken()?.access_token??null,logout?null:'fixture-B');}});
await test('A06 legacy Google profiles persist the current normalized and rotated token pair',async()=>{const h=legacyGoogleHarness();const pending=h.button.onclick();await settle();assert.equal(typeof h.auth.getToken().access_expires_in,'number');const rotated={...h.auth.getToken(),access_token:'rotated-A',refresh_token:'rotated-refresh-A'};h.auth.rotate(rotated);h.identity.resolve({username:'A'});await pending;assert.equal(h.writes.length,1);assert.equal(h.writes[0][0].token,rotated);assert.equal(typeof h.writes[0][0].token.refresh_expires_in,'number');assert.deepEqual(h.logins,['A']);});
function legacyPasswordHarness(phase){const held=defer(),writes=[],logins=[],finished=[],active=[];const profile={id:'profile-A',username:'A',locked:true,lockHash:'hash',savedPwEnc:'stored-cipher',needsReauth:true,token:{access_token:'stored-A'}};let version=1,current={access_token:'old-live'};const auth={sessionVersion:()=>version,getToken:()=>current,accessToken:()=>current?.access_token??null,seed(value){version++;current=value;},rotate(value){current=value;},login(name){logins.push(name);version++;current={access_token:'fixture-A',refresh_token:'refresh-A'};return phase==='login'?held.promise:Promise.resolve(current);},silentRefresh:()=>held.promise};const fields={stepUser:{value:'A'},stepPass:{value:'fixture-password'}};const context=vm.createContext({legacyLoginGeneration:0,viewGen:1,authedId:'old-owner',profiles:[profile],pendingUnlock:phase==='encrypt'?'A':null,pendingLockPw:phase==='encrypt'?'lock-key':null,gAbort:null,auth,$:id=>fields[id],msg(){},humanError:error=>error.message,SessionChangedError:class extends Error{},ApiError:class extends Error{},api:{me:async()=>({username:'A'})},vault:{verifyLockPw:()=>phase==='verify'?held.promise:Promise.resolve(true),decryptWithLockPw:()=>phase==='decrypt'?held.promise:Promise.resolve('saved-password'),encryptWithLockPw:()=>held.promise},setPhase(){},passPromptFor:()=> 'password',profList:()=>context.profiles,setProfList:list=>{writes.push(list);context.profiles=list;},upsertProfile:(list,p)=>[...list.filter(x=>x.id!==p.id),p],setActiveId:id=>active.push(id),paintProfiles(){},showView(){},afterLogin:async name=>finished.push(name)});vm.runInContext(compile(['bpLogin','resumeProfile','doStepLogin'].map(name=>declaration(MAIN,name)).join('\n')+'\nglobalThis.step=doStepLogin;globalThis.base=bpLogin;globalThis.resume=resumeProfile;'),context);return{held,writes,logins,finished,active,profile,context,auth,switchSession(){auth.seed({access_token:'fixture-B',refresh_token:'refresh-B'});context.authedId='new-owner';}};}
await test('A06 dormant WIP crypto cannot start login after its session changes',async()=>{for(const phase of['verify','decrypt']){const h=legacyPasswordHarness(phase);const pending=h.context.step();await settle();h.switchSession();h.held.resolve(phase==='verify'?true:'saved-password');await pending;assert.equal(h.logins.length,0);assert.equal(h.writes.length,0);assert.equal(h.finished.length,0);assert.equal(h.context.authedId,'new-owner');assert.equal(h.profile.token.access_token,'stored-A');}});
await test('A06 dormant WIP encryption cannot mutate or bind a profile after account switch',async()=>{const h=legacyPasswordHarness('encrypt');const pending=h.context.step();await settle();assert.equal(h.profile.token.access_token,'stored-A');assert.equal(h.profile.savedPwEnc,'stored-cipher');h.switchSession();h.held.resolve('new-cipher');await pending;assert.equal(h.writes.length,0);assert.equal(h.active.length,0);assert.equal(h.finished.length,0);assert.equal(h.context.authedId,'new-owner');assert.equal(h.profile.token.access_token,'stored-A');assert.equal(h.profile.savedPwEnc,'stored-cipher');});
await test('A06 dormant WIP commits a private profile with the latest same-session pair',async()=>{const h=legacyPasswordHarness('encrypt');const pending=h.context.step();await settle();const rotated={access_token:'rotated-A',refresh_token:'rotated-refresh-A'};h.auth.rotate(rotated);h.held.resolve('new-cipher');await pending;assert.equal(h.writes.length,1);assert.notEqual(h.writes[0][0],h.profile);assert.equal(h.writes[0][0].token,rotated);assert.equal(h.writes[0][0].savedPwEnc,'new-cipher');assert.equal(h.profile.savedPwEnc,'stored-cipher');assert.deepEqual(h.finished,['A']);});
await test('A06 legacy baseplate and profile resume discard fulfilled stale completion',async()=>{for(const phase of['login','refresh']){const h=legacyPasswordHarness(phase);const pending=phase==='login'?h.context.base('A','fixture-password'):h.context.resume(h.profile);await settle();h.switchSession();h.held.resolve({access_token:'late-A'});await pending;assert.equal(h.writes.length,0);assert.equal(h.finished.length,0);assert.equal(h.context.authedId,'new-owner');}});
await test('A09 stale route completion cannot dispatch a second route or replace its disposer',async()=>{const held=defer();const content={innerHTML:'',querySelector:()=>null};const active=()=>{};const app={stopped:false,generation:0,disposeView:null,oauth:null,next:'contests',host:{querySelector:()=>content,querySelectorAll:()=>[]},currentRoute(){this.route=this.next;return new URLSearchParams();},shell(){},contests:()=>held.promise,homework(){this.disposeView=active;this.calls=(this.calls??0)+1;}};const render=method(APP,'render',{auth:{accessToken:()=> 'fixture'},loading:()=>'',logError(){},openExternal(){}});const first=render.call(app);app.next='homework';await render.call(app);assert.equal(app.calls,1);held.resolve();await first;assert.equal(app.calls,1);assert.equal(app.disposeView,active);});
function draftHarness(){const persisted=new Map(),status={textContent:'Saved'},retry={textContent:'Save'};let allowWrite=false;const code=variables(SOLVE,['unsavedDrafts','draftVersions','MAX_DRAFT_SOURCE','MAX_DRAFT_STORE','warnUnsaved'])+'\n'+declaration(SOLVE,'keepUnsaved')+`\nfunction mount(){let dirty=false;const draftsStoreKey='drafts';const langKey='language';const draftKey=k=>'legacy:'+k;let draftsStore=null;let draftVersion=draftVersions.get(draftsStoreKey)??0;let blockedDraftStore=false;\n`+variables(SOLVE,['sanitizeDraft','loadDraftsStore','activeDraft','persistDraftsStore'])+`\nreturn{load(){return loadDraftsStore();},get store(){return draftsStore;},get dirty(){return dirty;},put(value){activeDraft().source=value;return persistDraftsStore();},persist(){return persistDraftsStore();}};}\n({mount,unsavedDrafts});`;const harness=vm.runInNewContext(compile(code),{disposed:false,$:selector=>selector==='[data-draft]'?status:retry,window:{removeEventListener(){},addEventListener(){}},read:(k,f='')=>persisted.get(k)??f,write:(k,v)=>{if(!allowWrite)return false;persisted.set(k,v);return true;},t:key=>key==='drafts.main'?'main':key});return{...harness,persisted,status,retry,allow:()=>allowWrite=true,deny:()=>allowWrite=false};}
const draftRaw=value=>JSON.stringify({active:'main',drafts:[{id:'main',name:'main',language:'CPP20',source:value}]});
await test('A07 recovery wins on remount and stale panes cannot delete newer recovery',()=>{const h=draftHarness();h.persisted.set('drafts',draftRaw('OLD'));const a=h.mount();a.load();assert.equal(a.put('NEW'),false);const b=h.mount();b.load();assert.equal(b.store.drafts[0].source,'NEW');assert.equal(b.dirty,true);assert.equal(b.put('NEWER'),false);assert.equal(a.put('STALE'),false);assert.equal(JSON.parse(h.unsavedDrafts.get('drafts')).drafts[0].source,'NEWER');h.allow();assert.equal(b.put('NEWER'),true);assert.equal(h.unsavedDrafts.size,0);const c=h.mount();c.load();assert.equal(c.store.drafts[0].source,'NEWER');});
await test('A15 source size boundary is enforced before save without discarding existing oversized work',()=>{for(const length of[262143,262144,262145]){const h=draftHarness();h.allow();h.persisted.set('drafts',draftRaw('x'.repeat(length)));const a=h.mount();a.load();assert.equal(a.store.drafts[0].source.length,length);assert.equal(a.persist(),length<=262144);const b=h.mount();b.load();assert.equal(b.store.drafts[0].source.length,length);if(length>262144){assert.equal(b.dirty,true);assert.equal(b.put('recovered'),true);assert.equal(JSON.parse(h.persisted.get('drafts')).drafts[0].source,'recovered');}}});
await test('A15 over-budget stored records are not silently overwritten by an empty default',()=>{const h=draftHarness();h.allow();const raw=' '.repeat(16*1024*1024+1);h.persisted.set('drafts',raw);const a=h.mount();a.load();assert.equal(a.persist(),false);assert.equal(h.persisted.get('drafts'),raw);});
await test('A15 direct named-draft persistence failure clears stale Saved acknowledgement',()=>{for(const oversized of[false,true]){const h=draftHarness();h.allow();const a=h.mount();a.load();assert.equal(a.put('saved source'),true);const named={id:'named',name:'Named',language:'CPP20',source:oversized?'x'.repeat(262145):'saved source'};a.store.drafts.push(named);a.store.active='named';if(!oversized)h.deny();assert.equal(a.persist(),false);assert.equal(a.dirty,true);assert.equal(h.status.textContent,'problem.unsaved');assert.equal(h.retry.textContent,'problem.retrySave');const b=h.mount();b.load();assert.equal(b.store.active,'named');assert.equal(b.store.drafts[1].source,named.source);}});

function solveDraftHarness(mode) {
  const store = {active:'main', drafts:[
    {id:'main', name:'Main', language:'CPP20', source:'original'},
    {id:'later', name:'Later', language:'PY3', source:'print(42)'},
  ]};
  const fallback = {hidden:true, value:'original'};
  const snapshots = [];
  const globals = {
    draftsStore:store, fallback, language:mode==='no-languages'?'':'CPP20',
    disposed:false, switchingLanguage:false, switchingSource:null, submitting:false,
    running:false, debugging:false, debugBusy:false, revision:0, draftTimer:null,
    dirty:true, lastResults:new Map(), lastScore:null, allowed:['CPP20','PY3'],
    ownsSession:()=>true, localStorage:{setItem(){}}, langKey:'language', draftKey:k=>k,
    persistDraftsStore:()=>{ snapshots.push(structuredClone(store)); return true; },
    t:k=>k, $:()=>({}), controls(){}, validateWords(){}, paintLangMenu(){}, button:()=>'', text:k=>k,
  };
  const editor = {
    getValue:()=> 'unsaved edit', dispose(){},
    setLanguage(){
      if (mode==='fallback') throw Error('Monaco failed');
      if (mode==='dispose') { globals.disposed=true; actions.saved(); }
    },
  };
  globals.editor=editor;
  const names=['source','activeDraft','saved','loadDraftIntoEditor','switchDraft'];
  const actions=vm.runInNewContext(compile(variables(SOLVE,names)+'\n({saved,switchDraft,loadDraftIntoEditor});'),globals);
  return {actions, store, fallback, snapshots, globals};
}
await test('Solve draft switch or delete cannot overwrite a survivor during Monaco disposal',()=>{
  for (const deleting of [false,true]) {
    const h=solveDraftHarness('dispose');
    if (deleting) h.actions.loadDraftIntoEditor(h.store.drafts[1],'main');
    else h.actions.switchDraft('later');
    assert.ok(h.snapshots.length>0);
    for (const snapshot of h.snapshots) {
      assert.equal(snapshot.active,'main');
      assert.deepEqual(snapshot.drafts.map(d=>d.source),['unsaved edit','print(42)']);
    }
  }
});
await test('Solve Monaco fallback switches source and language together and saves without allowed languages',()=>{
  const h=solveDraftHarness('fallback');
  h.actions.switchDraft('later');
  assert.equal(h.fallback.hidden,false);
  assert.equal(h.fallback.value,'print(42)');
  assert.equal(h.globals.language,'PY3');
  assert.deepEqual(h.snapshots.at(-1).drafts.map(d=>[d.language,d.source]),[['CPP20','unsaved edit'],['PY3','print(42)']]);
  const closed=solveDraftHarness('no-languages');
  closed.actions.saved();
  assert.equal(closed.snapshots.at(-1).drafts[0].source,'unsaved edit');
  assert.equal(closed.snapshots.at(-1).drafts[0].language,'CPP20');
});
await test('Solve delayed case file reads cannot write into a retired or running pane',async()=>{
  for (const outcome of ['success','disposed','account','running','error']) {
    const file=defer(), writes=[], notes=[];
    const input={files:[{size:20,text:()=>file.promise}],value:'cases.json'};
    const event={currentTarget:input};
    const state={disposed:false,running:false,ownsSession:()=>true,args:{code:'A'},
      unsavedDrafts:new Map(),caseStorageKey:"cph-tc:A",lastScore:{passed:1,total:1},lastResults:new Map([['a',{}]]),runMarks:new Map(),revision:1,cases:[],
      cph:{importCasePool:(code,text)=>{writes.push([code,text]);return{added:1,skipped:0};},loadCases:()=>[]},
      paintCases(){},note:key=>notes.push(key),t:key=>key};
    const read=vm.runInNewContext(compile(expression(SOLVE,'importCases')),state);
    const pending=read(event);
    event.currentTarget=null; // DOM dispatch has returned before File.text() settles.
    if(outcome==='disposed') state.disposed=true;
    if(outcome==='account') state.ownsSession=()=>false;
    if(outcome==='running') state.running=true;
    if(outcome==='error') file.reject(Error('read failed')); else file.resolve('file contents');
    await pending;
    assert.equal(input.value,'');
    assert.deepEqual(writes,outcome==='success'?[['A','file contents']]:[]);
    if(outcome==='success'){assert.equal(state.lastScore,null);assert.equal(state.lastResults.size,0);}
    if(outcome==='disposed'||outcome==='account')assert.equal(notes.length,0);
    if(outcome==='error')assert.deepEqual(notes,['cph.importFailed']);
  }
});
await test('Solve recovery retains edits across navigation, prevents stale imports, and exports the live pool',async()=>{
  const beforeUnload=new Set(), warning={hidden:true}, key='cph-tc:A';
  const old=[{id:'old',input:'old',expected:null}], current=[{id:'new',input:'new',expected:'42',timeLimitMs:250},{id:'empty',input:'blank output',expected:''}];
  const state={args:{code:'A'},caseStorageKey:key,cases:current,disposed:false,running:false,ownsSession:()=>true,
    window:{addEventListener:(_,fn)=>beforeUnload.add(fn),removeEventListener:(_,fn)=>beforeUnload.delete(fn)},
    $:()=>warning,note(){},t:k=>k};
  let stored=old, canSave=false, imports=0;
  state.cph={saveCases:(_code,cases)=>{if(!canSave)return false;stored=structuredClone(cases);return true;},
    loadCases:()=>stored,sanitizeCases:cases=>cases,importCasePool:()=>{imports++;},
    exportCasePool:(_code,cases=stored)=>JSON.stringify({format:'delcc-cases',version:1,source:'A',cases:cases.map(c=>({input:c.input,expected:c.expected??null}))})};
  const names=['unsavedDrafts','warnUnsaved','keepUnsaved','loadCasePool','saveCasePool','exportCurrentCases','importCases'];
  const api=vm.runInNewContext(compile(variables(SOLVE,names)+'\n({loadCasePool,saveCasePool,exportCurrentCases,importCases,unsavedDrafts});'),state);
  assert.equal(api.saveCasePool(),false);
  assert.equal(warning.hidden,false);
  assert.equal(beforeUnload.size,1);
  assert.deepEqual(stored,old);
  state.cases=api.loadCasePool();
  assert.deepEqual(JSON.parse(JSON.stringify(state.cases)),current);
  assert.deepEqual(JSON.parse(api.exportCurrentCases()).cases,[{input:'new',expected:'42'},{input:'blank output',expected:''}]);
  await api.importCases({currentTarget:{files:[{size:10,text:async()=>''}]}});
  assert.equal(imports,0);
  assert.equal(api.unsavedDrafts.has(key),true);
  canSave=true;
  assert.equal(api.saveCasePool(),true);
  assert.equal(api.unsavedDrafts.has(key),false);
  assert.equal(beforeUnload.size,0);
  assert.equal(warning.hidden,true);
  assert.deepEqual(stored,current);
});
await test('Solve debugger distinguishes unknown exit status from successful exit',()=>{
  for(const [exit,expected] of [[null,'—'],[undefined,'—'],[0,0],[4,4]]) {
    const status={};
    const paint=method(SOLVE,'paintDebug',{debugExited:false,editor:null,controls(){},
      $:sel=>sel==='[data-debug-status]'?status:{},t:(key,vars)=>key==='debug.exited'?vars.n:key});
    paint({exited:true,exit_code:exit,locals:[],output:''});
    assert.equal(status.textContent,expected);
  }
});
await test('Solve Stop can retry a missed cancellation and holds the job until acknowledgement',async()=>{
  for(const first of ['false','reject']) {
    const requests=[];
    const state={running:true,stopping:null,disposed:false,ownsSession:()=>true,controls(){},
      cph:{stopRun(){const d=defer();requests.push(d);return d.promise;}}};
    const actions=vm.runInNewContext(compile(variables(SOLVE,['stopLocal','finishLocal'])+'\n({stopLocal,finishLocal});'),state);
    const missed=actions.stopLocal();
    await actions.stopLocal();
    assert.equal(requests.length,1);
    if(first==='false')requests[0].resolve(false);else requests[0].reject(Error('IPC failed'));
    await missed;
    const retry=actions.stopLocal();
    assert.equal(requests.length,2);
    const done=actions.finishLocal();
    await settle();
    assert.equal(state.running,true);
    requests[1].resolve(true);
    await Promise.all([retry,done]);
    assert.equal(state.running,false);
    assert.equal(state.stopping,null);
  }
});

function debugHarness(){const starts=[],steps=[],stops=[];let serial=0,painted=0,session=1;const cleanupCalls={save:0,unsubscribe:0,abort:0,editor:0};const panel={hidden:true};const host={dataset:{},querySelector:()=>panel};const functions=['cancelStaleDebug','startDebug','stopDebug','debugStep'].map(name=>declaration(SOLVE,name)).join('\n');const sf=ast(SOLVE);const mount=find(SOLVE,'mountSolve').node;const cleanup=mount.body.statements.filter(ts.isReturnStatement).at(-1).expression.getText(sf);const code=`let running=false,debugging=false,debugBusy=false,submitting=false,disposed=false,switchingLanguage=false,debugExited=false,debugRequestId=null,stopInFlight=false;const language='CPP20';const canRunHere=()=>true;const saved=()=>{cleanupCalls.save++;};const unsubscribeUncertainty=()=>{cleanupCalls.unsubscribe++;};const listeners={abort(){cleanupCalls.abort++;}};const statement=null;\n${variables(SOLVE,['solveSession','ownsSession'])}\n${functions}\nconst dispose=${cleanup};\n({startDebug,stopDebug,debugStep,dispose,get state(){return{debugging,debugBusy,debugRequestId,disposed};}});`;const cph={cphLangKey:()=> 'cpp',cphSupported:()=>true,toolchainFor:()=>({}),debugStart:(_l,_s,_i,_std,id)=>{const d=defer();starts.push({id,...d});return d.promise;},debugStop:async id=>{stops.push(id);},debugStep:(kind,count,id)=>{const d=defer();steps.push({kind,count,id,...d});return d.promise;},stopRun:async()=>{}};const api=vm.runInNewContext(compile(code),{cph,cleanupCalls,auth:{sessionVersion:()=>session},crypto:{randomUUID:()=>`debug-${++serial}`},host,source:()=> 'code',stdFor:()=>'',controls(){},note(){},logError(){},t:k=>k,$:()=>({value:'',textContent:''}),paintDebug:()=>painted++,stepCount:()=>1,editor:{debugLine(){},dispose(){cleanupCalls.editor++;}}});return{api,starts,steps,stops,cph,cleanupCalls,switchSession:()=>session++,painted:()=>painted};}
await test('A22 Stop cancels pending startup by stable request ID and ignores its late response',async()=>{const h=debugHarness();const p=h.api.startDebug();assert.ok(h.api.state.debugRequestId);await h.api.stopDebug();assert.equal(h.api.state.debugging,false);assert.equal(h.stops[0],h.starts[0].id);h.starts[0].resolve({});await p;assert.equal(h.painted(),0);assert.equal(h.api.state.debugging,false);assert.ok(h.stops.every(id=>typeof id==='string'));});
await test('A22 disposal cancels preparation before a debug session exists',async()=>{const h=debugHarness();const p=h.api.startDebug();h.api.dispose();h.api.dispose();assert.equal(h.stops[0],h.starts[0].id);assert.equal(h.stops.length,1);assert.deepEqual(h.cleanupCalls,{save:1,unsubscribe:1,abort:1,editor:1});h.starts[0].resolve({});await p;assert.equal(h.painted(),0);assert.equal(h.api.state.debugging,false);assert.deepEqual(h.cleanupCalls,{save:1,unsubscribe:1,abort:1,editor:1});});
await test('A22 a late old step cannot paint into a newer debug owner',async()=>{const h=debugHarness();const first=h.api.startDebug();h.starts[0].resolve({});await first;const step=h.api.debugStep('over');await h.api.stopDebug();const next=h.api.startDebug();h.starts[1].resolve({});await next;const count=h.painted();h.steps[0].resolve({});await step;assert.equal(h.painted(),count);assert.equal(h.api.state.debugRequestId,h.starts[1].id);});
await test('PF05 every step carries its startup owner through Stop and replacement',async()=>{const h=debugHarness();const first=h.api.startDebug();h.starts[0].resolve({});await first;const oldStep=h.api.debugStep('over');assert.deepEqual({kind:h.steps[0].kind,count:h.steps[0].count,id:h.steps[0].id},{kind:'over',count:1,id:h.starts[0].id});await h.api.stopDebug();const second=h.api.startDebug();h.starts[1].resolve({});await second;const nextStep=h.api.debugStep('into');assert.equal(h.steps[1].id,h.starts[1].id);assert.notEqual(h.steps[0].id,h.steps[1].id);h.steps[0].resolve({});h.steps[1].resolve({});await Promise.all([oldStep,nextStep]);});
await test('A22 failed Stop retains a stoppable owner and cannot revive a late startup',async()=>{const h=debugHarness();const p=h.api.startDebug();h.cph.debugStop=async id=>{h.stops.push(id);throw Error('IPC failed');};await h.api.stopDebug();assert.equal(h.api.state.debugRequestId,h.starts[0].id);assert.equal(h.api.state.debugging,true);h.starts[0].resolve({});await p;assert.equal(h.painted(),0);});
await test('A22 account switch cancels held startup and prevents old-pane restart',async()=>{for(const rejects of[false,true]){const h=debugHarness();const pending=h.api.startDebug();h.switchSession();if(rejects)h.starts[0].reject(Error('startup failed'));else h.starts[0].resolve({});await pending;assert.equal(h.painted(),0);assert.equal(h.api.state.debugRequestId,null);assert.equal(h.api.state.debugging,false);assert.deepEqual(h.stops,[h.starts[0].id]);await h.api.startDebug();assert.equal(h.starts.length,1);}const next=debugHarness();const pending=next.api.startDebug();next.starts[0].resolve({});await pending;assert.equal(next.painted(),1);});
await test('A22 account switch cancels a held step without publishing its result',async()=>{const h=debugHarness();const start=h.api.startDebug();h.starts[0].resolve({});await start;const before=h.painted();const step=h.api.debugStep('over');h.switchSession();h.steps[0].resolve({});await step;assert.equal(h.painted(),before);assert.equal(h.api.state.debugRequestId,null);assert.deepEqual(h.stops,[h.starts[0].id]);});
await test('A21a debugger ownership suppresses capture fullscreen while preserving later key routing',()=>{const code=expression(APP,'f11Key');let prevented=0;const app={host:{querySelector:()=>({})}};const handler=vm.runInNewContext(compile(`(function(){return ${code};})`),{}).call(app);handler({key:'F11',preventDefault(){prevented++;}});assert.equal(prevented,1);});
await test('A22 primary and panel Stop stay enabled during startup',()=>{const sf=ast(SOLVE);const controls=find(SOLVE,'controls').node;const assignments=[];function walk(n){if(ts.isBinaryExpression(n)&&ts.isPropertyAccessExpression(n.left)&&n.left.name.text==='disabled'&&['stopBtn','debugStopBtn'].includes(n.left.expression.getText(sf)))assignments.push(n.right.getText(sf));ts.forEachChild(n,walk);}walk(controls);assert.equal(assignments.length,2);for(const exp of assignments)assert.equal(vm.runInNewContext(exp,{debugRequestId:'pending',stopInFlight:false,running:false,stopping:false}),false);});
function sketchLoader(storage,mocks={}){const roots=[];const labels=new Map();const document={baseURI:'https://fixture.invalid/',createElement:()=>({dataset:{},setAttribute(){}})};const events=new Map();const window={EXCALIDRAW_ASSET_PATH:'local/',addEventListener:(name,callback)=>events.set(name,callback)};const createRoot=host=>{const r={host,rendered:[],unmounted:false,render(element){this.rendered.push(element);},unmount(){this.unmounted=true;}};roots.push(r);return r;};const module={exports:{}};const req=id=>id==='react-dom/client'?{createRoot}:id==='react'?{createElement:(component,props)=>({component,props})}:id==='../i18n'?{t:k=>k}:id.endsWith('.css')?{}:id==='@excalidraw/excalidraw'?(mocks.component??{Excalidraw(){}}):(()=>{throw Error(id);})();vm.runInNewContext(compile(source('src/tmath/sketch.tsx'),'sketch.tsx'),{module,exports:module.exports,require:req,document,window,URL,localStorage:storage,setTimeout,clearTimeout,console},{timeout:5000});const host=()=>({parentElement:{querySelector:()=>labels.get('status')??null},insertAdjacentElement(_where,label){labels.set('status',label);}});return{...module.exports,roots,host,labels,events};}
const image={id:'img',type:'image',fileId:'file',isDeleted:false};const files={file:{id:'file',mimeType:'image/png',dataURL:'data:image/png;base64,aGVsbG8=',created:1}};
await test('A08 scene image bytes survive unmount and fresh-module reload',async()=>{const values=new Map();const storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};const a=sketchLoader(storage);await a.mountSketch(a.host(),false);a.roots[0].rendered[0].props.onChange([image],{},files);a.unmountSketch();const saved=JSON.parse(values.get('delcc-sketch-scene'));assert.equal(saved.files.file.dataURL,files.file.dataURL);const b=sketchLoader(storage);await b.mountSketch(b.host(),true);assert.equal(b.roots[0].rendered[0].props.initialData.files.file.dataURL,files.file.dataURL);b.unmountSketch();});
await test('A08 failed scene save keeps image recovery in memory and surfaces unsaved status',async()=>{const a=sketchLoader({getItem:()=>null,setItem(){throw Error('quota');}});await a.mountSketch(a.host(),false);a.roots[0].rendered[0].props.onChange([image],{},files);a.unmountSketch();await a.mountSketch(a.host(),false);assert.equal(a.roots[1].rendered[0].props.initialData.files.file.dataURL,files.file.dataURL);assert.equal(a.labels.get('status').hidden,false);a.unmountSketch();assert.equal(a.normalizeSketchScene({elements:[null],files:{}}),null);assert.equal(a.normalizeSketchScene({elements:[image],files:{file:{...files.file,dataURL:'https://fixture.invalid/image'}}}),null);});
await test('PF02 rejected scene remains recoverable through unmount/theme/remount and valid reduction',async()=>{const old={version:2,elements:[{id:'old',type:'rectangle'}],files:{}};const values=new Map([['delcc-sketch-scene',JSON.stringify(old)]]);let writes=0;const a=sketchLoader({getItem:k=>values.get(k)??null,setItem:(k,v)=>{writes++;values.set(k,v);}});await a.mountSketch(a.host(),false);const initial=a.roots[0].rendered.at(-1).props;initial.onChange([{id:'pending',type:'rectangle'}],{},{});const many=Object.fromEntries(Array.from({length:129},(_,i)=>{const id='file-'+i;return[id,{...files.file,id}];}));const elements=Object.keys(many).map((fileId,i)=>({...image,id:'image-'+i,fileId}));initial.onChange(elements,{},many);assert.equal(a.labels.get('status').hidden,false);a.unmountSketch();assert.equal(writes,0);assert.equal(values.get('delcc-sketch-scene'),JSON.stringify(old));await a.mountSketch(a.host(),false);assert.equal(a.roots[1].rendered.at(-1).props.initialData.elements,elements);assert.equal(Object.keys(a.roots[1].rendered.at(-1).props.initialData.files).length,129);assert.equal(a.labels.get('status').hidden,false);await a.updateSketchTheme(true);assert.equal(a.roots[1].rendered.at(-1).props.initialData.elements,elements);let prevented=0;const event={preventDefault(){prevented++;},returnValue:null};a.events.get('beforeunload')(event);assert.equal(prevented,1);assert.equal(event.returnValue,'');a.roots[1].rendered.at(-1).props.onChange([image],{},files);a.unmountSketch();assert.equal(writes,1);assert.equal(a.labels.get('status').hidden,true);const b=sketchLoader({getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)});await b.mountSketch(b.host(),false);assert.equal(b.roots[0].rendered.at(-1).props.initialData.elements[0].id,image.id);b.unmountSketch();});
await test('PF02 byte-over-limit live work is retained once without widening durable limits',async()=>{const a=sketchLoader({getItem:()=>null,setItem(){throw Error('must not save oversized scene');}});await a.mountSketch(a.host(),false);const oversized={...files.file,dataURL:'data:image/png;base64,'+'A'.repeat(16*1024*1024)};const liveFiles={file:oversized};a.roots[0].rendered[0].props.onChange([image],{},liveFiles);assert.equal(a.normalizeSketchScene({elements:[image],files:liveFiles}),null);a.unmountSketch();await a.mountSketch(a.host(),false);assert.equal(a.roots[1].rendered[0].props.initialData.files,liveFiles);assert.equal(a.labels.get('status').hidden,false);a.unmountSketch();});
await test('A16a sketch import cannot render after unmount or through another root',async()=>{const component=defer();const a=sketchLoader({getItem:()=>null,setItem(){}},{component:component.promise});const oldHost=a.host();const pending=a.mountSketch(oldHost,false);await settle();a.unmountSketch(oldHost);const newHost=a.host();const replacement=a.mountSketch(newHost,false);component.resolve({Excalidraw(){}});await Promise.all([pending,replacement]);assert.equal(a.roots[0].rendered.length,0);assert.equal(a.roots[1].rendered.length,1);a.unmountSketch(oldHost);assert.equal(a.roots[1].unmounted,false);a.unmountSketch(newHost);});
await test('A17 index completion does not rebuild a solve route sharing the list name',async()=>{const held=defer();let renders=0,calls=0;const location={hash:'#/problems'};const app={generation:1,user:{username:'u'},route:'problems',problemsIndexOwner:'u',problemsSweep:null,problemsAttempts:0,problemsProgress:[],async sweepWalk(_max,_url,_token,batch){calls++;if(calls===1){await held.promise;batch([{code:'A',name:'A'}]);}return{stopped:true,failures:0};},render(){renders++;},dropProblemsIndex(){}};const warm=method(APP,'warmProblemsIndex',{location,auth:{accessToken:()=> 'fixture',sessionVersion:()=>1},raw:async()=>({solved_problems:[]}),list:x=>Array.isArray(x)?x:[]});const p=warm.call(app);app.generation++;location.hash='#/problems?code=A';held.resolve();await p;assert.equal(app.problemsIndex,undefined);assert.equal(renders,0);});
await test('A11 boot storage failures offer one retry dialog and resume the same initialization',async()=>{const preserved=[{id:'app'},{id:'sig'}];const body={nodes:[...preserved],append(node){this.nodes.push(node);}};class Element{constructor(tag){this.tag=tag;this.style={};this.children=[];this.attrs={};}setAttribute(k,v){this.attrs[k]=v;}addEventListener(){}append(...children){this.children.push(...children);}showModal(){this.open=true;}close(){this.open=false;}focus(){}remove(){body.nodes=body.nodes.filter(n=>n!==this);}}let authCalls=0,profileCalls=0;const expected=[{id:'profile-fixture'}];const code=variables(MAIN,['localStoreInitialization'])+'\n'+declaration(MAIN,'waitForStoreRetry')+'\n'+declaration(MAIN,'initializeLocalStores')+'\ninitializeLocalStores;';const initialize=vm.runInNewContext(compile(code),{document:{body,createElement:tag=>new Element(tag)},humanError:error=>error.message,auth:{async initAuthStore(){if(++authCalls===1)throw Error('auth storage unavailable');}},async initProfiles(){if(++profileCalls===1)throw Error('profile conversion unavailable');return expected;}});const a=initialize(),b=initialize();assert.equal(a,b);await settle();assert.equal(body.nodes.length,3);assert.equal(authCalls,1);assert.equal(profileCalls,0);let dialog=body.nodes.at(-1);assert.equal(dialog.children[2].textContent,'auth storage unavailable');dialog.children.at(-1).onclick();await settle();assert.equal(body.nodes.length,3);assert.equal(authCalls,2);assert.equal(profileCalls,1);dialog=body.nodes.at(-1);assert.equal(dialog.children[2].textContent,'profile conversion unavailable');dialog.children.at(-1).onclick();assert.equal(await a,expected);assert.equal(await b,expected);assert.equal(authCalls,3);assert.equal(profileCalls,2);assert.equal(body.nodes.length,2);assert.equal(body.nodes[0],preserved[0]);assert.equal(body.nodes[1],preserved[1]);assert.equal(initialize(),a);});
await test('A18 late legacy submit cannot poll using the replacement problem context',async()=>{const response=defer();const a={code:'A'},b={code:'B'};let session=1,polls=0;const env={S:{problem:a},submitCtx:{problem:a,contest:null,part:null,join:'public'},viewGen:1,auth:{sessionVersion:()=>session,accessToken:()=> 'fixture'},api:{submitPublic:()=>response.promise},getEditorValue:()=> 'code',$:()=>({value:'CPP20',textContent:'',className:''}),ApiError:class{},humanError:String,poll(){polls++;}};const context=vm.createContext(env);vm.runInContext(compile(declaration(MAIN,'onSubmit')+'\nglobalThis.run=onSubmit;'),context);const p=context.run();context.viewGen++;context.S.problem=b;context.submitCtx={problem:b,contest:'contest-B',part:2,join:'contest'};response.resolve({submission_id:7});await p;assert.equal(polls,0);});
await test('A18 legacy verdict watcher callbacks are session/view-owned',()=>{const problem={code:'A',_join:'contest'};let watched,paints=0;const context=vm.createContext({S:{problem,contest:'contest-A',part:3},submitCtx:{problem,contest:'contest-A',part:3,join:'contest'},viewGen:1,cancelWatch:null,auth:{sessionVersion:()=>1,accessToken:()=> 'fixture'},watchVerdict:config=>(watched=config,()=>{}),paintVerdict(){paints++;},$:()=>({}),humanError:String});vm.runInContext(compile(declaration(MAIN,'poll')+'\npoll(7);'),context);assert.equal(watched.contestKey,'contest-A');context.viewGen++;context.S.problem={code:'B'};watched.onState({},'poll',true);assert.equal(paints,0);assert.equal(watched.token(),null);});
await test('A18 every legacy view invalidation immediately disposes its verdict watcher once',async()=>{for(const entry of['openContest','openProblem','doLogout']){const sentinel=new Error('fixture boundary');let stopped=0,cancelled=0;const fail=()=>{throw sentinel;};const context=vm.createContext({viewGen:1,submitCtx:{problem:{}},cancelWatch:()=>stopped++,cancelLegacyRun:()=>cancelled++,S:{contest:'old',problem:{}},joined:true,cmsgSet:fail,$:fail,gAbort:null,profiles:[],authedId:null,auth:{logout:async()=>{throw sentinel;},sessionVersion:()=>1,accessToken:()=>null}});vm.runInContext(compile(declaration(MAIN,'bumpView')+'\n'+declaration(MAIN,entry)+`\nglobalThis.run=${entry};`),context);await assert.rejects(context.run(entry==='openProblem'?{code:'new'}:'new'),error=>error===sentinel);assert.equal(context.viewGen,2,entry);assert.equal(context.submitCtx,null,entry);assert.equal(context.cancelWatch,null,entry);assert.equal(stopped,1,entry);assert.equal(cancelled,1,entry);vm.runInContext('bumpView();',context);assert.equal(stopped,1,entry);}});
await test('A19 switching problems keeps busy ownership and discards outgoing results',async()=>{const run=defer(),stop=defer();const elements=new Map();const $=id=>{if(!elements.has(id))elements.set(id,{hidden:false,disabled:false,value:'2000',textContent:''});return elements.get(id);};const state={problemCode:'A',cases:[{id:'a',input:'',expected:''}],results:new Map(),running:false,generation:0};const env={cphUi:state,cphImportState:{},cancelLegacyRun:null,viewGen:1,auth:{sessionVersion:()=>1},cphCurrentLangKey:()=> 'cpp',getEditorValue:()=> 'code',cph:{cphSupported:()=>true,toolchainFor:()=>({}),loadCases:()=>[{id:'b',input:'',expected:''}],runAll:()=>run.promise,stopRun:()=>stop.promise},$,paintCphStatus:async()=>{},renderCphCases(){}};const ctx=vm.createContext(env);vm.runInContext(compile(declaration(MAIN,'cphExecute')+'\n'+declaration(MAIN,'cphResetFor')+'\nglobalThis.execute=cphExecute;globalThis.reset=cphResetFor;'),ctx);const pending=ctx.execute(state.cases,false);ctx.reset('B');assert.equal(state.running,true);assert.equal(await ctx.execute(state.cases,false),null);run.resolve({compile_ok:true,results:[{id:'a',verdict:'AC'}]});await settle();assert.equal(state.running,true);stop.resolve();assert.equal(await pending,null);assert.equal(state.running,false);assert.equal(state.results.size,0);assert.equal(state.problemCode,'B');});
await test('A19 late toolchain detection cannot overwrite replacement view status',async()=>{const detection=defer();const status={textContent:''},button={disabled:false};const state={generation:1,running:false};const run=method(MAIN,'paintCphStatus',{cphUi:state,cphCurrentLangKey:()=> 'cpp',cph:{cphSupported:()=>true,detectOnce:()=>detection.promise,toolchainFor:()=>({label:'compiler',version:'fixture'})},$:id=>id==='cphStatus'?status:button,window:{__TAURI_INTERNALS__:{}},humanError:String});const p=run();state.generation++;status.textContent='new view';detection.resolve([{}]);await p;assert.equal(status.textContent,'new view');state.running=true;await run();assert.equal(button.disabled,true);assert.ok(status.textContent.includes('running'));});
await test('A20a numeric submission ID bypasses problem-name refinement',async()=>{const code=variables(APP,['problemQ','subId','pQ','pGet','uGet','literalFilter','refineRows','refine'])+'\nrefine;';const refine=vm.runInNewContext(compile(code),{problem:'1234',user:'',regexMatchInWorker:async(q,values)=>values.flatMap((v,i)=>v.includes(q)?[i]:[])});const result=await refine([{id:1234,problem:'unrelated',problem_name:'Different'},{id:1235,problem:'other'}]);assert.equal(result.length,1);assert.equal(result[0].id,1234);});
await test('A20a contest numeric ID matching follows normalization and retains result restrictions',()=>{for(const result of['','AC']){const code=variables(APP,['normContest','applyContestFilters'])+'\napplyContestFilters;';const filter=vm.runInNewContext(compile(code),{historyWanted:false,subId:'1234',result,scopeProblem:'1234'});const rows=filter([{submission_id:1234,problemCode:'unrelated',result:'WA'},{submission_id:1235,problemCode:'1234',result:'AC'}]);assert.equal(rows.length,result?0:1);if(!result)assert.equal(rows[0].id,1234);}});
await test('A20b contest pager uses explicit total and disables Next on the last slice',()=>{const sf=ast(APP),submissions=find(APP,'submissions').node;let call;function walk(n){if(ts.isCallExpression(n)&&n.expression.getText(sf)==='this.pager'&&n.arguments.length===6)call=n;ts.forEachChild(n,walk);}walk(submissions);assert.ok(call);let args;const invoke=vm.runInNewContext(compile(`(function(){${call.getText(sf)};})`),{host:{},page:3,pageView:()=>Array(5),params:new URLSearchParams(),pageSize:20,isContestScope:true,historyWanted:false,historyHasMore:false,rows:Array(45)});invoke.call({pager:(...values)=>args=values});assert.equal(args[2],5);assert.equal(args[5],45);const prev={},next={};const host={querySelectorAll:()=>[],insertAdjacentHTML(){},querySelector:selector=>selector.includes('prev')?prev:next};method(APP,'pager',{button:()=>'',text:()=>'',PAGE_SIZE:20}).call({go(){}},host,...args.slice(1));assert.equal(next.disabled,true);});
await test('A20c public_practice is canonical before UI and request construction',()=>{const code=variables(APP,['requestedScope','scopeRaw'])+'\nscopeRaw;';const normalized=vm.runInNewContext(compile(code),{params:new URLSearchParams('scope=public_practice')});assert.equal(normalized,'public');});
await test('A20d sample output marks mismatches and preserves line boundaries',()=>{const code=variables(SOLVE,['normLine','firstDiffLine','markedOutput'])+'\n({firstDiffLine,markedOutput});';const helpers=vm.runInNewContext(compile(code),{esc});assert.equal(helpers.firstDiffLine('same\r\nwrong  \r\n','same\nright\n'),1);assert.equal(helpers.markedOutput('same\nwrong','same\nright'),'same\n<span class="tm-diff-line" role="mark">wrong</span>');assert.equal(helpers.markedOutput('actual',''),'<span class="tm-diff-line" role="mark">actual</span>');});
await test('A20e history rows normalize documented id/date fields and fail closed on permission flags',()=>{const code=variables(APP,['normContest','normHistory'])+'\n({normContest,normHistory});';const helpers=vm.runInNewContext(compile(code),{String,Date});const row=helpers.normHistory.call({user:{username:'self',display_name:'Self'}},{id:91,problem:'A',problem_name:'Alpha',is_terminal:true,can_view_detail:true,can_view_source:false,user:'other',date:'2026-12-21T00:00:00Z',language:'CPP',version:2});assert.equal(row.id,91);assert.equal(row.date,'2026-12-21T00:00:00Z');assert.equal(row.rawDate,row.date);assert.equal(row.language,'CPP');assert.equal(row.can_view_source,false);const incomplete=helpers.normHistory.call({user:null},{id:92,problem:'B',problem_name:'Beta',can_view_detail:undefined,can_view_source:undefined});assert.equal(incomplete.can_view_detail,false);assert.equal(incomplete.can_view_source,false);});
await test('A20d metadata leaderboard response retains rows and server problem metadata',()=>{const code=variables(APP,['metadata'])+'\nmetadata ? {rows:list(metadata.rows),problems:list(metadata.problems)} : null;';const payload={rows:[{rank:'1'}],problems:[{code:'A',label:'A',points:100}]};const parsed=vm.runInNewContext(compile(code),{lb:payload,list:value=>Array.isArray(value)?value:[]});assert.deepEqual(JSON.parse(JSON.stringify(parsed)),payload);});
await test('A20e history rows map the documented id/date fields and permission flags',()=>{const code=variables(APP,['normContest','normHistory'])+'\n({normContest,normHistory});';const helpers=vm.runInNewContext(compile(code),{user:{username:'self',display_name:'Self'},esc});const row=helpers.normHistory({id:4321,problem:'A',problem_name:'Addition',problem_label:'A',user:'other',user_display_name:'Other',date:'2026-12-21T00:00:00Z',language:'CPP20',is_terminal:true,can_view_detail:true,can_view_source:false,version:4,status:'WA',result:'WA',points:0});assert.equal(row.id,4321);assert.equal(row.date,'2026-12-21T00:00:00Z');assert.equal(row.rawDate,'2026-12-21T00:00:00Z');assert.equal(row.language,'CPP20');assert.equal(row.can_view_detail,true);assert.equal(row.can_view_source,false);});await test('A23 legacy case attributes remain inert with malformed stored values',()=>{const host={innerHTML:'',querySelectorAll:()=>[]};const render=method(MAIN,'renderCphCases',{cphUi:{cases:[{id:'" onmouseover="x',input:'<input>',expected:'',timeLimitMs:'" autofocus="'}],results:new Map()},$:id=>id==='cphCases'?host:{value:'" bad="'},esc,CASE_TEXT_LIMIT:100_000,paintCphIncludedCount(){}});render();assert.ok(host.innerHTML.includes('data-id="&quot; onmouseover=&quot;x"'));assert.ok(host.innerHTML.includes('value="&quot; autofocus=&quot;"'));assert.ok(!host.innerHTML.includes('data-id="" onmouseover="x"'));assert.ok(host.innerHTML.includes('&lt;input&gt;'));});
await test('A25 rejected and partial scope streams retain polling until every scope is ready',async()=>{const sf=ast(APP);let loop;function walk(n){if(ts.isForOfStatement(n)&&n.expression.getText(sf)==='streamKinds.entries()')loop=n;ts.forEachChild(n,walk);}walk(sf);assert.ok(loop);const failures=defer(),callbacks=[],logs=[];let polls=0,stops=0;const code=variables(APP,['lastStreamUpdate','streams','streamHealth','syncPolling'])+'\n'+loop.getText(sf)+'\nsyncPolling();';vm.runInNewContext(compile(code),{streamKinds:[{type:'public'},{type:'participation',id:1}],historyWanted:false,alive:()=>true,startPoll:()=>polls++,stopPoll:()=>stops++,logError:message=>logs.push(message),auth:{accessToken:()=> 'fixture'},openSubmissionStream:(_kind,_token,cb)=>{callbacks.push(cb);return callbacks.length===1?Promise.resolve({close(){}}):failures.promise;},quietRefresh:async()=>{},Date});callbacks[0].onReady();assert.equal(stops,0);failures.reject(Error('fixture-secret'));await settle();assert.ok(polls>0);assert.equal(stops,0);assert.deepEqual(logs,['submissions: stream unavailable; fallback polling remains active']);callbacks[1].onReady();assert.equal(stops,1);callbacks[1].onDown();assert.ok(polls>1);});
await test('A25 history feed disables own-participation streams and their fallback poll',()=>{const sf=ast(APP);let loop;function walk(n){if(ts.isForOfStatement(n)&&n.expression.getText(sf)==='streamKinds.entries()')loop=n;ts.forEachChild(n,walk);}walk(sf);assert.ok(loop);let starts=0,stops=0,opens=0;const code=variables(APP,['lastStreamUpdate','streams','streamHealth','syncPolling'])+'\n'+loop.getText(sf)+'\nsyncPolling(); streamHealth;';const health=vm.runInNewContext(compile(code),{streamKinds:[],historyWanted:true,scheduleHistory(){},alive:()=>true,startPoll:()=>starts++,stopPoll:()=>stops++,logError(){},auth:{accessToken:()=> 'fixture'},openSubmissionStream:()=>{opens++;return Promise.resolve({close(){}});},quietRefresh:async()=>{},Date});assert.equal(opens,0);assert.equal(starts,0);assert.ok(stops>=1);assert.deepEqual(health,[]);});
await test('A25 disposal before rejected stream open suppresses diagnostics and polling changes',async()=>{const sf=ast(APP);let loop;function walk(n){if(ts.isForOfStatement(n)&&n.expression.getText(sf)==='streamKinds.entries()')loop=n;ts.forEachChild(n,walk);}walk(sf);const failure=defer(),logs=[];let live=true,polls=0;const code=variables(APP,['lastStreamUpdate','streams','streamHealth','syncPolling'])+'\n'+loop.getText(sf)+'\nsyncPolling();';vm.runInNewContext(compile(code),{streamKinds:[{type:'public'}],historyWanted:false,alive:()=>live,startPoll:()=>polls++,stopPoll(){},logError:message=>logs.push(message),auth:{accessToken:()=> 'fixture'},openSubmissionStream:()=>failure.promise,quietRefresh:async()=>{},Date});assert.equal(polls,1);live=false;failure.reject(Error('fixture-secret'));await settle();assert.equal(polls,1);assert.equal(logs.length,0);});
console.log(`frontend audit: ${checks} checks passed`);
