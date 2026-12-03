import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const repo=fileURLToPath(new URL('../',import.meta.url));
const require=createRequire(path.join(repo,'package.json'));
const ts=require('typescript');
const read=file=>fs.readFileSync(path.join(repo,file),'utf8');
const compile=(code,file='fixture.ts')=>ts.transpileModule(code,{fileName:file,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
function declaration(file,name){const sf=ts.createSourceFile(file,read(file),ts.ScriptTarget.Latest,true);let found;function walk(n){if(!found&&ts.isFunctionDeclaration(n)&&n.name?.text===name)found=n;ts.forEachChild(n,walk);}walk(sf);assert.ok(found);return found.getText(sf).replace(/^export\s+/,'');}
// Current regression checks for the PF01/PF02/PF09 fixes. The historical defect
// assertions remain reproducible from a matching 8229aee checkout.
// These source fixtures do not establish full Tauri/WebView/platform behavior.
const observations=[];
{
  const removed=[],writes=[];
  const auth=vm.runInNewContext(compile(`let cur={access_token:'fixture-valid-access',refresh_token:'fixture-valid-refresh',access_expires_in:3600,refresh_expires_in:86400,obtained_at:1};let useShell=null,storeInit=null,sessionTokens=new Set();const LS='fixture-auth',SEC_NAME='auth';\n${declaration('src/lib/auth.ts','normalizedToken')}\n${declaration('src/lib/auth.ts','initAuthStore')}\n({initAuthStore,current:()=>cur});`),{shellInvoke:async()=>()=>{},secureGet:async()=>JSON.stringify({access_token:'',refresh_token:''}),securePut:async(_key,value)=>{writes.push(value);return true;},localStorage:{removeItem:key=>removed.push(key)},logInfo(){}});
  await auth.initAuthStore();
  assert.equal(auth.current().access_token,'fixture-valid-access');
  assert.equal(removed.length,1);
  assert.equal(writes.length,1);
  assert.equal(JSON.parse(writes[0]).refresh_token,'fixture-valid-refresh');
  observations.push({probe:'PF01-empty-secure-token-retains-valid-legacy',regressionPassed:true,historicalDefectAt:'8229aee',currentAccessEmpty:false,legacyRemovedAfterMigration:true,legacyMigrated:true});
}
{
  const values=new Map(),roots=[],labels=new Map();
  const element=id=>({id,type:'rectangle'});
  values.set('delcc-sketch-scene',JSON.stringify({version:2,elements:[element('old-scene')],files:{}}));
  const document={baseURI:'https://fixture.invalid/',createElement:()=>({dataset:{},setAttribute(){}})};
  const createRoot=host=>{const root={rendered:[],render(value){this.rendered.push(value);},unmount(){}};roots.push(root);return root;};
  const module={exports:{}};
  const req=id=>id==='react-dom/client'?{createRoot}:id==='react'?{createElement:(component,props)=>({component,props})}:id==='../i18n'?{t:key=>key}:id.endsWith('.css')?{}:id==='@excalidraw/excalidraw'?{Excalidraw(){}}:(()=>{throw Error(id);})();
  vm.runInNewContext(compile(read('src/tmath/sketch.tsx'),'sketch.tsx'),{module,exports:module.exports,require:req,document,window:{EXCALIDRAW_ASSET_PATH:'local/',addEventListener(){}},URL,localStorage:{getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)},setTimeout,clearTimeout});
  const sketch=module.exports;
  const host=()=>({parentElement:{querySelector:()=>labels.get('status')??null},insertAdjacentElement(_where,label){labels.set('status',label);}});
  await sketch.mountSketch(host(),false);
  const files=Object.fromEntries(Array.from({length:129},(_,i)=>{const id=`file-${i}`;return[id,{id,mimeType:'image/png',dataURL:'data:image/png;base64,YQ==',created:1}];}));
  const newer=Array.from({length:129},(_,i)=>({id:`image-${i}`,type:'image',fileId:`file-${i}`,isDeleted:false}));
  roots[0].rendered[0].props.onChange(newer,{},files);
  assert.equal(labels.get('status').hidden,false);
  sketch.unmountSketch();
  await sketch.mountSketch(host(),false);
  const restored=roots[1].rendered[0].props.initialData;
  assert.equal(restored.elements,newer);
  assert.equal(Object.keys(restored.files).length,129);
  assert.equal(labels.get('status').hidden,false);
  assert.equal(JSON.parse(values.get('delcc-sketch-scene')).elements[0].id,'old-scene');
  observations.push({probe:'PF02-rejected-sketch-preserves-live-recovery',regressionPassed:true,historicalDefectAt:'8229aee',unsavedBeforeUnmount:true,newestElements:129,restoredElements:restored.elements.length,restoredOldScene:false,unsavedAfterRemount:true,durableSnapshotUnchanged:true});
  sketch.unmountSketch();
}
{
  const {createOutputCapture,outputPreview}=await import(new URL('../scripts/worker-output.mjs',import.meta.url));
  const input='\uFEFFanswer\n',capture=createOutputCapture();capture.append(Buffer.from(input));const result=capture.result();
  const preview=outputPreview(input,4000);const match=read('scripts/delcc-worker.mjs').match(/const normalize = (.+);/);
  assert.ok(match,'production normalizer exists');const normalize=vm.runInNewContext(match[1]);
  assert.equal(input.codePointAt(0),65279);assert.equal(result.text.codePointAt(0),65279);assert.equal(preview.codePointAt(0),65279);assert.equal(result.truncated,false);
  const falseAccept=normalize(result.text)===normalize('answer\n');const falseReject=normalize(result.text)!==normalize(input);assert.equal(falseAccept,false);assert.equal(falseReject,false);
  observations.push({probe:'PF09-worker-preserves-leading-BOM-for-judgment',regressionPassed:true,historicalDefectAt:'8229aee',inputFirst:65279,capturedFirst:65279,previewFirst:65279,truncated:false,falseAccept,falseReject});
}
for(const observation of observations)console.log(JSON.stringify(observation));
