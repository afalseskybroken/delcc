import fs from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import ts from 'typescript';

function declaration(file,name) {
  const sf=ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true);
  let found;
  function walk(n){ if(ts.isVariableDeclaration(n)&&n.name.getText(sf)===name)found=n; n.forEachChild(walk); }
  walk(sf);
  assert.ok(found,'Missing production declaration '+name);
  return 'const '+found.getText(sf)+';';
}
const source=declaration('src/tmath/ui.ts','esc')+'\n'+declaration('src/tmath/solve.ts','ioCell')+'\nglobalThis.render=ioCell;';
const javascript=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2021}}).outputText;
let checked=0;
for(const method of ['file',undefined])for(const side of ['input','output'])for(const value of [
  'sample.in','<b id="marker">file</b>','"><img src=x onerror=alert(1)>',"a&b'\"<>",
]) {
  const context=vm.createContext({problem:{io_method:{method,[side]:value}},text:()=> 'not provided'});
  vm.runInContext(javascript,context);
  const actual=context.render(side);
  assert.ok(!/[<>]/.test(actual),'Unescaped markup: '+actual);
  assert.equal(actual,(method==='file'?'File: ':'')+value.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]));
  checked++;
}
for(const side of ['input','output']){
  const context=vm.createContext({problem:{io_method:{method:'standard',[side]:'<b>ignored</b>'}},text:()=> 'not provided'});
  vm.runInContext(javascript,context);
  assert.equal(context.render(side),side==='input'?'stdin':'stdout');
  checked++;
}
console.log('PASS F04 I/O metadata escaping: '+checked+' production-function cases');

// pass #78 (Sonnet S7): the About sanitizer fails CLOSED — a sanitizer crash renders
// the pane empty and logs, never returns unsanitized HTML. The real sanitizeAbout is
// extracted from src/tmath/app.ts; purify/logError are stubbed per case.
function makeAboutContext(purifyStub) {
  const src = 'const logError = (m) => { globalThis.__lastLog = String(m); };\n'
    + 'const purify = __purifyStub;\n'
    + declaration('src/tmath/profile-content.ts','sanitizeAbout')
    + '\nglobalThis.sanitizeAbout = sanitizeAbout;';
  const context=vm.createContext({ __purifyStub: purifyStub });
  vm.runInContext(ts.transpileModule(src,{compilerOptions:{target:ts.ScriptTarget.ES2021}}).outputText, context);
  return context;
}
let aboutChecked=0;
const throwing=makeAboutContext({ sanitize: () => { throw new Error('boom-injection'); } });
assert.equal(throwing.sanitizeAbout('<b>hi</b><script>alert(1)</script>'), '', 'fail-closed must render empty');
assert.ok(String(throwing.__lastLog).includes('boom-injection'), 'failure must reach the diagnostics log');
aboutChecked++;
const passing=makeAboutContext({ sanitize: (h) => 'clean:'+h });
assert.equal(passing.sanitizeAbout('<b>hi</b>'), 'clean:<b>hi</b>', 'healthy sanitizer passes through');
aboutChecked++;
const hooked=makeAboutContext({ hooks: 0, addHook() { this.hooks++; }, sanitize: (h) => h });
hooked.sanitizeAbout('a'); hooked.sanitizeAbout('b');
assert.equal(hooked.__purifyStub.hooks, 0, 'hook registration is module-scope — sanitizeAbout never re-registers');
aboutChecked++;
console.log('PASS S7 About-sanitizer fail-closed: '+aboutChecked+' production-function cases');

// A29: exercise actual production interpolation expressions. text() escapes t()
// once; pre-escaping a variable displays entities and must fail this regression.
const appSource = fs.readFileSync('src/tmath/app.ts','utf8');
const solveSource = fs.readFileSync('src/tmath/solve.ts','utf8');
const i18nFile='src/i18n/index.ts';
const i18nAst=ts.createSourceFile(i18nFile,fs.readFileSync(i18nFile,'utf8'),ts.ScriptTarget.Latest,true);
const translator=i18nAst.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text==='t');
assert.ok(translator,'Missing production translator');
const helpers=declaration('src/tmath/ui.ts','esc')+'\n'+translator.getText(i18nAst).replace(/^export\s+/,'')+'\n'+declaration('src/tmath/ui.ts','text');
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
let semanticCases=0;
for(const [file,key,template,vars] of [
  ['src/tmath/app.ts','subs.showDetails','Details {n}',raw=>({s:{id:raw}})],
  ['src/tmath/app.ts','contests.acBanner','{n} accepted; {r} required',raw=>({workspace:{accepted_problem_count:raw,next_problem_requirement:raw}})],
  ['src/tmath/solve.ts','problem.confirmBody','Submit {name}?',raw=>({problem:{name:raw},args:{code:'fallback'}})],
  ['src/tmath/solve.ts','drafts.deleteConfirm','Delete {name}?',raw=>({d:{name:raw}})],
]) {
  const sf=ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true), calls=[];
  const walk=n=>{if(ts.isCallExpression(n)&&n.expression.getText(sf)==='text'&&ts.isStringLiteral(n.arguments[0])&&n.arguments[0].text===key)calls.push(n.getText(sf));n.forEachChild(walk);};
  walk(sf); assert.equal(calls.length,1,'Expected one production HTML translation call for '+key);
  for(const raw of ['A & B',`\"><img src=x onerror='bad()'>`]) {
    const context=vm.createContext({DICTS:{'en-US':{[key]:template}},current:'en-US',...vars(raw)});
    vm.runInContext(ts.transpileModule(helpers+'\nglobalThis.actual='+calls[0]+';',{compilerOptions:{target:ts.ScriptTarget.ES2021}}).outputText,context);
    assert.equal(context.actual,escape(template.replace(/\{[^}]+\}/g,()=>raw)),key+' must escape exactly once');
    semanticCases++;
  }
}
// Separate raw HTML attributes/labels still need their own escape.
assert.match(appSource,/data-sub="\$\{esc\(s\.id\)\}"/);
assert.match(appSource,/>\$\{esc\(this\.probLabel\(p, i\)\)\}</);
console.log('PASS A29 HTML interpolation semantics: '+semanticCases+' cases + 2 raw-sink guards');
