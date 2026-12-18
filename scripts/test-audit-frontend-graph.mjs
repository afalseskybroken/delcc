import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(path.join(repo,'package.json'));
const ts=require('typescript');
const source=p=>fs.readFileSync(path.join(repo,p),'utf8');
const compile=(s,file='fixture.ts')=>ts.transpileModule(s,{fileName:file,compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
function loader(mocks={},globals={}){const cache=new Map();return function load(relative){const file=path.isAbsolute(relative)?relative:path.join(repo,relative);if(cache.has(file))return cache.get(file);const mod={exports:{}};cache.set(file,mod.exports);const req=id=>{if(Object.hasOwn(mocks,id))return mocks[id];if(id.endsWith('.css'))return {};if(id.startsWith('.')){const p=path.resolve(path.dirname(file),id);const resolved=[p,p+'.ts',p+'.tsx',path.join(p,'index.ts')].find(f=>fs.existsSync(f)&&fs.statSync(f).isFile());if(!resolved)throw Error('missing '+id+' in '+file);return load(resolved);}throw Error('unmocked '+id);};vm.runInNewContext(compile(fs.readFileSync(file,'utf8'),file),{module:mod,exports:mod.exports,require:req,console,performance,...globals},{filename:file,timeout:5000});return mod.exports;};}
function nodeFor(file,name){const sf=ts.createSourceFile(file,source(file),ts.ScriptTarget.Latest,true);let found;function walk(n){if(!found&&n.name?.getText(sf)===name&&(ts.isFunctionDeclaration(n)||ts.isVariableDeclaration(n)))found=n;ts.forEachChild(n,walk);}walk(sf);assert.ok(found,name);return{node:found,sf};}
function fn(file,name){const{node,sf}=nodeFor(file,name);return node.getText(sf);}
let count=0;async function test(name,run){await run();count++;console.log('PASS '+name);}
const load=loader();
const base='src/vendor/age/components/';
const parse=load(base+'parseGraphInput.ts');const utils=load(base+'utils.ts');const bi=load(base+'graphBipartite.ts');
await test('A33b isolated-endpoint sentinel is independent of first declaration',()=>{for(const input of ['1 1','1\n1 1','1 1 4','1\n1 1 4']){const p=parse.parseGraphInputEdges('',input,'',1);assert.equal(p.status,'OK');assert.equal(p.graph.nodes.length,1);assert.equal(p.graph.edges.length,0);}for(const roots of ['', '1']){const p=parse.parseGraphInputParentChild(roots,'1','1','','',1);assert.equal(p.status,'OK');assert.equal(p.graph.edges.length,0);}});
await test('A34c original names and ownership round-trip without prefix collision',()=>{for(const name of ['ρx','⋅x','aρb','a⋅b','"x"','5',''])for(const mode of ['edges','parentChild']){const id=utils.padNode(name,12,mode);assert.equal(utils.stripNode(id),name);assert.equal(utils.getTestCase(id),12);}assert.notEqual(utils.padNode('⋅x',0,'edges'),utils.padNode('x',1,'edges'));const p=parse.parseGraphInputEdges('','ρx y','first second',1).graph;assert.equal(p.nodeLabels.size,2);for(const u of p.nodes)assert.ok(p.nodeLabels.has(u));assert.deepEqual(Array.from(utils.sortNodes(p.nodes)).sort(),['y','ρx'].sort());});
await test('A33a iterative bipartite analysis handles long paths and odd cycles',()=>{const n=32000;const nodes=Array.from({length:n},(_,i)=>String(i));const adj=new Map(nodes.map((u,i)=>[u,i+1<n?[String(i+1)]:[]]));assert.equal(bi.buildBipartite(nodes,adj)[0],true);adj.get('2').push('0');assert.equal(bi.buildBipartite(nodes,adj)[0],false);});
await test('A33a parser rejects byte, identifier, vertex and edge budget overflow',()=>{assert.equal(parse.parseGraphInputEdges('','x'.repeat(524289),'',1).status,'BAD');assert.equal(parse.parseGraphInputEdges('','x'.repeat(129)+' y','',1).status,'BAD');assert.equal(parse.parseGraphInputEdges('',Array.from({length:1001},(_,i)=>String(i)).join('\n'),'',1).status,'BAD');assert.equal(parse.parseGraphInputEdges('',Array(5001).fill('0 1').join('\n'),'',1).status,'BAD');const valid=parse.parseGraphInputEdges('',Array(5000).fill('0 1').join('\n'),'',1);assert.equal(valid.status,'OK');assert.equal(valid.graph.edges.length,5000);});
await test('A34a transformed width is stable and restored even when stroke throws',()=>{const{TransformedRenderer}=load(base+'drawingTools.ts');for(const scale of [.5,1,2,4]){const seen=[];const renderer={lineWidth:2,stroke(){seen.push(this.lineWidth);}};const t=new TransformedRenderer(renderer,()=>({scale,ox:0,oy:0}));t.stroke();t.stroke();assert.deepEqual(seen,[2*scale,2*scale]);assert.equal(renderer.lineWidth,2);renderer.stroke=()=>{throw Error('draw failed');};assert.throws(()=>t.stroke());assert.equal(renderer.lineWidth,2);}});
await test('A34b random graph generation is bounded and has no rejection loop',()=>{const{generateRandomGraph}=load(base+'generator.ts');const config={nodeCount:'10',edgeCount:'9',tree:false,connected:true,indexing:0};const edges=generateRandomGraph(config);assert.equal(edges.length,9);const seen=new Set([0]);for(let j=0;j<10;j++)for(const[u,v]of edges)if(seen.has(u)||seen.has(v)){seen.add(u);seen.add(v);}assert.equal(seen.size,10);assert.equal(generateRandomGraph({...config,nodeCount:'1000',edgeCount:'0',connected:false}).length,0);assert.throws(()=>generateRandomGraph({...config,nodeCount:'1000000',edgeCount:'0'}));assert.throws(()=>generateRandomGraph({...config,nodeCount:'1',edgeCount:'1',connected:false}));assert.throws(()=>generateRandomGraph({...config,edgeCount:'5001'}));assert.equal(generateRandomGraph({...config,nodeCount:'0',tree:true}).length,0);});
const roots=[];const reactMocks={'react-dom/client':{createRoot(host){const r={host,renders:[],unmounted:false,render(v){this.renders.push(v);},unmount(){this.unmounted=true;}};roots.push(r);return r;}},react:{useState:f=>[f()]},'react/jsx-runtime':{jsx:(type,props)=>({type,props}),jsxs:(type,props)=>({type,props})},'./components/GraphCanvas':{GraphCanvas(){}}};
const embedLoad=loader(reactMocks);const embed=embedLoad('src/vendor/age/age-embed.tsx');
const data=edgesText=>({rootsText:'',edgesText,labelOffset:0,directed:false,tree:false,lock:false,dark:false});
await test('A33c stats use the actual parser model including roots and string vertices',()=>{const host={};for(const[edges,extra,n,m]of [['0 1','',2,1],['10 20','',2,1],['a b','',2,1],['7','',1,0],['0 1','42',3,1]]){const stats=embed.mountAge(host,{...data(edges),rootsText:extra});assert.equal(stats.nodes,n);assert.equal(stats.edges,m);}});
await test('A33d failed parse preserves last successful graph and explicit empty input clears',()=>{const host={};embed.mountAge(host,data('a b'));const r=roots.at(-1);const before=r.renders.length;assert.throws(()=>embed.updateAge(data('1 2 3 4'),host));assert.equal(r.renders.length,before);const empty=embed.updateAge(data(''),host);assert.equal(empty.nodes,0);assert.equal(empty.edges,0);});
await test('A16b an old host cannot unmount or update its replacement root',()=>{const a={},b={};embed.mountAge(a,data('a b'));const old=roots.at(-1);embed.mountAge(b,data('c d'));const current=roots.at(-1);assert.equal(old.unmounted,true);embed.unmountAge(a);assert.equal(current.unmounted,false);assert.equal(embed.updateAge(data('x y'),a),undefined);});
const settle=()=>new Promise(resolve=>setImmediate(resolve));
await test('A16b tools graph import and delayed resize are disposed with the owning panel',async()=>{let resolve;const promise=new Promise(r=>resolve=r);let mounts=0,updates=0,events=0;const cleanups=[],timers=[];const fields={};const root={isConnected:true,querySelector(selector){return fields[selector]??=(selector.includes('edges')||selector.includes('roots')?{value:''}:selector.includes('relabel')?{value:'0'}:{hidden:true,checked:false,textContent:''});}};const mod={mountAge(){mounts++;return{nodes:0,edges:0};},updateAge(){updates++;return{nodes:0,edges:0};}};const run=vm.runInNewContext(compile(fn('src/tmath/tools.ts','wireGraph')+'\nwireGraph;'),{require:()=>promise,panelResizeCleanups:cleanups,t:(_k,v)=>JSON.stringify(v),logError(){},document:{documentElement:{classList:{contains:()=>false}}},window:{dispatchEvent(){events++;}},Event:class{},setTimeout:f=>(timers.push(f),timers.length),clearTimeout(){}});const push=run(root);push();cleanups.forEach(f=>f());root.isConnected=false;resolve(mod);await settle();assert.equal(mounts,0);assert.equal(events,0);
const cleanups2=[];const run2=vm.runInNewContext(compile(fn('src/tmath/tools.ts','wireGraph')+'\nwireGraph;'),{require:()=>mod,panelResizeCleanups:cleanups2,t:(_k,v)=>JSON.stringify(v),logError(){},document:{documentElement:{classList:{contains:()=>false}}},window:{dispatchEvent(){events++;}},Event:class{},setTimeout:f=>(timers.push(f),timers.length),clearTimeout(){}});root.isConnected=true;run2(root)();await settle();assert.equal(mounts,1);cleanups2.forEach(f=>f());for(const f of timers)f();await settle();assert.equal(updates,0);});
await test('A21b undo ignores hidden graph and editable or unrelated focus',()=>{const{node,sf}=nodeFor('src/vendor/age/components/animateGraph.ts','keydownHandler');const arrow=node.initializer.getText(sf);class Element{constructor(edit=false){this.edit=edit;}closest(){return this.edit?this:null;}}const pane={hidden:true};const canvas=new Element();canvas.isConnected=true;canvas.closest=selector=>selector === "[data-pane]" ? pane : null;canvas.getClientRects=()=>[{}];canvas.contains=x=>x===canvas;const annotation=new Element();annotation.contains=x=>x===annotation;const doc={activeElement:canvas};let undos=0;const factory=vm.runInNewContext(compile(`let undoMS=0;const keydownHandler=${arrow};keydownHandler;`),{Element,document:doc,canvas,canvasAnnotation:annotation,performance:{now:()=>1000},undo:()=>undos++});const event=target=>({target,key:'z',ctrlKey:true,metaKey:false,preventDefault(){}});factory(event(canvas));assert.equal(undos,0);pane.hidden=false;doc.activeElement=new Element(true);factory(event(doc.activeElement));assert.equal(undos,0);doc.activeElement=new Element(false);factory(event(doc.activeElement));assert.equal(undos,0);doc.activeElement=canvas;factory(event(canvas));assert.equal(undos,1);});

await test('Tools grid ticks advance across large offsets and subnormal spans', () => {
  const ticks = vm.runInNewContext(compile(fn('src/tmath/tools.ts', 'plotTicks') + '\nplotTicks;'));
  assert.deepEqual(Array.from(ticks(-10, 10)), [-10, -8, -6, -4, -2, 0, 2, 4, 6, 8, 10]);
  for (const [min, max] of [[1e16, 1e16 + 2], [-1e16 - 2, -1e16], [0, Number.MIN_VALUE]]) {
    const values = Array.from(ticks(min, max));
    assert.ok(values.length > 0 && values.length <= 16);
    assert.ok(values.every((v, i) => v >= min && v <= max && (!i || v > values[i - 1])));
  }
});

await test('Calculator respects bitwise precedence, arity and numeric return values', () => {
  const tools = loader({ '../i18n': {}, './ui': {}, '../lib/applog': {} })('src/tmath/tools.ts');
  assert.equal(tools.evalExpr('1 | 1 xor 1', false), 1);
  assert.equal(tools.evalExpr('2 ^ 3 ^ 2', false), 512);
  assert.equal(tools.evalExpr('gcd(18, 27)', false), 9);
  assert.equal(tools.evalExpr('min(3, 2, 1)', false), 1);
  assert.equal(tools.evalExpr('atan2(1, 1)', true), 45);
  for (const expr of ['min()', 'gcd(8)', 'sin(0, 1)', 'constructor', 'toString()']) {
    assert.throws(() => tools.evalExpr(expr, true));
  }
});

await test('Graph updates and draws without access to persistent storage', () => {
  const unavailable = () => { throw new Error('storage unavailable'); };
  const engine = loader({}, { localStorage: { getItem: unavailable, setItem: unavailable } })(base + 'animateGraph.ts');
  const graph = parse.parseGraphInputEdges('', 'a b 3', '', 1).graph;
  engine.resizeGraph(600, 400);
  engine.updateGraph(new Map([[1, { graphEdges: graph, graphParChild: utils.getDefaultGraph(), inputFormat: 'edges' }]]));
  const labels = [];
  const renderer = new Proxy({ fillText: value => labels.push(value) }, { get: (target, key) => target[key] ?? (() => {}) });
  engine.renderGraphToRenderer(renderer);
  assert.deepEqual(labels.sort(), ['3', 'a', 'b']);
});
console.log(`frontend graph: ${count} checks passed`);
