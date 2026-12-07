// Real compiler-emitted P2 assets vs the separately authored Python AST oracle.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const http=require('node:http'),{spawnSync}=require('node:child_process'),{createRequire}=require('node:module');
const {createHash}=require('node:crypto');
const {fixtures}=require('../reference_model/p2_browser_fixtures.cjs');
const {typed,typedRecord}=require('../reference_model/episode_compare.cjs');
const {compare}=require('../reference_model/p2_browser_compare.cjs');
const compiler=process.env.JTML_P2_COMPILER;
assert(compiler && process.env.JTML_BROWSER_BENCH_PLAYWRIGHT_ROOT && process.env.JTML_BENCH_BROWSER,'P2 compiler and Chromium required');
const {chromium}=createRequire(path.join(process.env.JTML_BROWSER_BENCH_PLAYWRIGHT_ROOT,'package.json'))('playwright');
const root=path.resolve(__dirname,'../..'),work=fs.mkdtempSync(path.join(os.tmpdir(),'jtml-p2-runtime-'));
const report={scope:'private compiled root P2; scalar aborts recover, publication exceptions terminate after owned restoration',cases:[],activation:[],rejections:[]};
const csp="script-src 'self'; object-src 'none'; base-uri 'none'";
let target;
const server=http.createServer((request,response)=>{
 if(request.url==='/favicon.ico')return response.writeHead(204).end();
 const file=path.resolve(target,'.'+new URL(request.url,'http://localhost').pathname);
 if(!file.startsWith(target+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return response.writeHead(404).end();
 response.writeHead(200,{'Content-Security-Policy':csp,'Content-Type':file.endsWith('.js')?'text/javascript':'text/html'}).end(fs.readFileSync(file));
});
function install(program) {
 const events=[],boundaries=[],commits=[],mutations=[],shows=[],csp=[];
 const ids=program.declarations;
 const effectIds=Object.fromEntries(program.effects.map(effect=>['__effect_'+effect.watch.slice(6)+'_'+(effect.source.line-1),effect.id]));
 const dom=()=>[...document.querySelectorAll('.out')].map(node=>node.textContent.trim());
 const translate=(snapshot,observedDom=dom())=>snapshot && ({sequence:snapshot.sequence,
  state:Object.fromEntries(ids.filter(d=>d.kind==='let').map(d=>[d.id,snapshot.source[d.name]])),
  derived:Object.fromEntries(ids.filter(d=>d.kind==='get').map(d=>[d.id,snapshot.derived[d.name]])),
  dom:observedDom,projections:{'.out':observedDom}});
 const log=console.log;
 console.log=(message,...args)=>{if(typeof message==='string' && message.startsWith('[SHOW] '))shows.push(message.slice(7));Reflect.apply(log,console,[message,...args]);};
 document.addEventListener('securitypolicyviolation',e=>csp.push(e.effectiveDirective));
 new MutationObserver(records=>{
  const view=document.getElementById('__jtml_p2_view');
  const relevant=records.filter(record=>record.target===view || view?.contains(record.target));
  if(relevant.length)mutations.push({dom:dom(),sequence:window.jtml?.snapshot()?.sequence,
   records:relevant.length,rootOnly:relevant.every(record=>record.target===view && record.type==='childList'),addedText:relevant.flatMap(record=>[...record.addedNodes].map(node=>node.textContent))});
 }).observe(document,{subtree:true,childList:true,characterData:true});
 window.__jtml_p2_observe=(kind,data)=>{
  if(['initialize','commit','abort','publication-error','fatal-error','initialization-error'].includes(kind)) {
   boundaries.push(kind);
   if(kind==='initialize'||kind==='commit')commits.push(translate(data.snapshot));
   return;
  }
  const common={kind,dom:dom(),committed:translate(jtml.snapshot())};
  if(kind==='show')events.push({...common,value:data.value,text:data.text});
  else if(kind==='effect-exit')events.push({...common,effect:effectIds[data.action],outcome:data.outcome});
  else events.push({...common,effect:effectIds[data.action],value:data.value});
 };
 window.readP2=()=>{
  const diagnostic=jtml.diagnostic();
  const phase=diagnostic.fault && (diagnostic.fault.phase==='action'?'main::'+diagnostic.fault.action:
   diagnostic.fault.phase==='effects'?effectIds[diagnostic.fault.effect]:diagnostic.fault.phase);
  return {projectionCoherent:jtml.snapshot()===null || jtml.snapshot().projections.join('')===document.getElementById('__jtml_p2_view').textContent,
    snapshot:translate(jtml.snapshot()),diagnostic,phase,events:events.splice(0),boundaries:boundaries.splice(0),
   commits:commits.splice(0),mutations:mutations.splice(0),shows:shows.splice(0),csp:csp.splice(0)};
 };
}
function normalize(raw,errors,result=null) {
 const snap=s=>s && {...s,state:typedRecord(s.state),derived:typedRecord(s.derived)};
 return {...raw,snapshot:snap(raw.snapshot),commits:raw.commits.map(snap),result,errors,
  events:raw.events.map(event=>{const {value,...rest}=event;rest.committed=snap(rest.committed);return Object.hasOwn(event,'value')?{...rest,scalar:typed(value)}:rest;})};
}
function build(fixture) {
 const base=path.join(work,fixture.id);fs.mkdirSync(base);
 const input=path.join(base,'index.jtml');fs.writeFileSync(input,fixture.source);
 const out=path.join(base,'app');
 const r=spawnSync(compiler,[input,out],{encoding:'utf8',timeout:60000});assert.equal(r.status,0,r.stderr);
 const runtime=fs.readFileSync(path.join(out,'jtml-runtime.js'));
 assert(runtime.length<=273000);
 for(const asset of ['jtml-runtime.js','app.js'])assert(!/\beval\s*\(|\bnew\s+Function\b/.test(fs.readFileSync(path.join(out,asset),'utf8')));
 report.runtime={raw:runtime.length,gzip:require('node:zlib').gzipSync(runtime,{level:9,mtime:0}).length,sha256:createHash('sha256').update(runtime).digest('hex')};
 return out;
}
async function read(page,errors,result=null) {
 // Drain native MutationObserver callbacks before recording the settled boundary.
 await page.evaluate(()=>new Promise(resolve=>queueMicrotask(resolve)));
 return normalize(await page.evaluate(()=>readP2()),errors.splice(0),result);
}
async function execute(browser,fixture,model) {
 target=build(fixture);
 const row={id:fixture.id,sourceSHA256:fixture.digest,model,phases:[]};report.cases.push(row);
 const page=await browser.newPage();const errors=[],network=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('requestfailed',r=>network.push(r.url()));
 page.on('response',r=>{if(!r.ok())network.push(r.url());});
 try {
  await page.addInitScript(install,fixture.program);
  const response=await page.goto('http://127.0.0.1:'+server.address().port+'/index.html');assert.equal(response.headers()['content-security-policy'],csp);
  await page.evaluate(()=>window.controlNodes=[...document.querySelectorAll('#__jtml_p2_controls button')]);
  let actual=await read(page,errors);
  row.phases.push(actual);
  if(model.initial)compare(model.initial,actual,null,true);
  else {
   assert.equal(actual.diagnostic.status,'FAILED');assert.equal(actual.snapshot,null);
   assert.deepEqual(actual.boundaries,['initialization-error']);assert.deepEqual(actual.commits,[]);
   assert.deepEqual(actual.errors,[]);
  }
  for(const [i,entry]of fixture.steps.entries()) {
   const previous=actual.snapshot;
   let result=null;
   if(fixture.direct||!model.initial) result=await page.evaluate(({name,args})=>jtml.runAction(name,...args),
    {name:entry.action.slice(6),args:entry.args.map(arg=>Number(arg.literal.value))});
   else await page.getByRole('button',{name:entry.button,exact:true}).click();
   actual=await read(page,errors,result);row.phases.push(actual);
   compare(model.steps[i],actual,previous);
   assert.deepEqual(network,[]);
   assert.equal(await page.evaluate(()=>controlNodes.every((n,i)=>document.querySelectorAll('#__jtml_p2_controls button')[i]===n)),true,'controls retain identity');
  }
  assert.equal(await page.evaluate(()=>Object.isFrozen(jtml.snapshot()?.source)||jtml.snapshot()===null),true);
  row.status='P2 BOUNDED MATCH';
 } finally {await page.close();}
}
async function activation(browser,fixture,mode) {
 target=build({...fixture,id:'activation-'+mode});
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 try {
  await page.addInitScript(install,fixture.program);
  await page.goto('http://127.0.0.1:'+server.address().port+'/index.html');
  const before=await read(page,errors);
  await page.evaluate(mode=>{
   const view=document.getElementById('__jtml_p2_view'),native=view.replaceChildren;
   window.oldOwnedNodes=[...view.childNodes];window.buttonBefore=document.querySelector('button');
   view.replaceChildren=function(...args) {
    if(mode==='after')native.apply(this,args);
    window.activationSample={dom:[...document.querySelectorAll('.out')].map(n=>n.textContent.trim()),
     sequence:jtml.snapshot().sequence,reentry:jtml.runAction('noop',7)};
    throw Error('Injected activation exception '+mode);
   };
  },mode);
  const result=await page.evaluate(()=>jtml.runAction('step',4));
  const after=await read(page,errors,result);
  assert.equal(result,false);assert.equal(after.diagnostic.status,'FAILED');
  assert.equal(after.diagnostic.fault.code,'E_P2_PUBLICATION');assert.equal(after.diagnostic.fault.restored,true);
  assert.deepEqual(after.snapshot,before.snapshot);assert.deepEqual(after.boundaries,['publication-error']);
  assert.deepEqual(after.commits,[]);assert.deepEqual(after.errors,[]);
  assert.deepEqual(after.diagnostic.resources,{tentativeCells:0,pendingWrites:[],pendingEffects:[],frames:0,locked:false});
  const sample=await page.evaluate(()=>({activation:activationSample,identity:oldOwnedNodes.every((n,i)=>document.getElementById('__jtml_p2_view').childNodes[i]===n),
   controls:buttonBefore===document.querySelector('button'),denied:jtml.runAction('step',4)}));
  assert(sample.identity&&sample.controls);assert.equal(sample.denied,false);assert.equal(sample.activation.reentry,false);
  if(mode==='after') {
   assert.notDeepEqual(sample.activation.dom,before.snapshot.dom);
   assert.equal(after.mutations.reduce((n,m)=>n+m.records,0),2);
   assert(after.mutations.some(m=>m.addedText.includes(sample.activation.dom.join(''))),'Mutation records retain attempted projection');
  }
  for(const observation of after.mutations) {assert.deepEqual(observation.dom,before.snapshot.dom);assert.equal(observation.sequence,0);}
  report.activation.push({mode,before,after,sample,
   boundary:'Synchronous activation hook sees tentative DOM; MutationObserver records retain attempted nodes, callbacks see restored committed DOM. Not arbitrary-host or record-history atomicity.'});
 } finally {await page.close();}
}
async function authority(browser,fixture) {
 target=build({...fixture,id:'authority'});
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 try {
  await page.addInitScript(install,fixture.program);
  await page.goto('http://127.0.0.1:'+server.address().port+'/index.html');
  const before=await read(page,errors);
  const denied=await page.evaluate(()=>[
   jtml.runAction('missing'),jtml.runAction('step'),jtml.runAction('step','4'),
   jtml.runAction('step',Infinity),jtml.runAction('step',NaN),
   jtml.runAction('__effect_x_5'),jtml.runAction(42),
   Reflect.set(jtml.snapshot().source,'x',999),Reflect.set(jtml.state,'x',999)
  ]);
  assert.deepEqual(denied,Array(9).fill(false));
  const after=await read(page,errors);
  assert.deepEqual(after.snapshot,before.snapshot);assert.deepEqual(after.events,[]);
  assert.deepEqual(after.boundaries,[]);assert.deepEqual(after.mutations,[]);
  assert.equal(after.diagnostic.status,'ACTIVE');
  report.authority={before,after,denied};
 } finally {await page.close();}
}
function rejectCases(good) {
 const cases={
  component:fs.readFileSync(path.join(root,'tests/fixtures/core_reference/p2-publication-boundary.jtml'),'utf8'),
  collection:'jtml 2\nlet xs = [1,2]\npage\n  text xs\n',
  conditional:'jtml 2\nlet yes = true\npage\n  if yes\n    text "yes"\n',
  asyncAction:'jtml 2\nlet x = 1\nasync when step\n  x = 2\npage\n  button \"Step\" click step\n',
  routing:'jtml 2\nroute \"/\" as Home\nmake Home\n  text \"home\"\npage\n  text \"root\"\n',
  host:'jtml 2\nlet job = fetch "/api/job" lazy\npage\n  text "x"\n',
  type:'jtml 2\nlet x = 1\nwhen step\n  x = "two"\npage\n  button "Step" click step\n',
  effectCycle:'jtml 2\nlet x = 0\nlet y = 0\neffect x\n  y = 1\neffect y\n  x = 1\npage\n  text x\n',
  cycle:'jtml 2\nget a = b + 1\nget b = a + 1\npage\n  text a\n',
  lateControl:'jtml 2\nlet x = 1\nwhen step\n  x = 2\npage\n  button \"Step\" click step\n  text x\n',
  dynamicLabel:'jtml 2\nlet x = 1\nwhen step\n  x = 2\npage\n  button x click step\n',
  import:'jtml 2\nuse thing from "./dependency.jtml"\npage\n  text thing\n',
 };
 for(const [name,source]of Object.entries(cases)) {
  const base=path.join(work,'reject-'+name);fs.mkdirSync(base);fs.writeFileSync(path.join(base,'index.jtml'),source);
  fs.writeFileSync(path.join(base,'dependency.jtml'),'jtml 2\nexport let thing = 1\n');
  const output=path.join(base,'out'),args=[path.join(base,'index.jtml'),output];
  const r=spawnSync(compiler,args,{encoding:'utf8'});assert.notEqual(r.status,0);assert.match(r.stderr,/(E_PRIVATE_P2|E_STRICT_SCALAR|E_DERIVED_CYCLE|import|unsupported)/i);
  assert(!fs.existsSync(path.join(output,'app.js')));
  // Rejection also preserves a prior complete application byte-for-byte.
  fs.cpSync(good,output,{recursive:true});
  const assets=['index.html','jtml-runtime.js','app.js','components/index.js'];
  const before=assets.map(asset=>fs.readFileSync(path.join(output,asset)));
  assert.notEqual(spawnSync(compiler,args,{encoding:'utf8'}).status,0);
  assert.deepEqual(assets.map(asset=>fs.readFileSync(path.join(output,asset))),before);
  report.rejections.push({name,diagnostic:r.stderr,status:'REJECTED; prior assets preserved'});
 }
}
(async()=>{
 await new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
 const browser=await chromium.launch({executablePath:process.env.JTML_BENCH_BROWSER,headless:true});
 try {
  report.browser=browser.version();const rows=fixtures();
  const model=spawnSync('python3',[path.join(root,'tests/reference_model/run_episodes.py')],{input:JSON.stringify({policy:'experimental-P2',programs:rows.map(f=>[f.program,f.steps.map(({action,args})=>({action,args}))])}),encoding:'utf8'});
  assert.equal(model.status,0,model.stderr);const traces=JSON.parse(model.stdout);
  for(const [i,f]of rows.entries())await execute(browser,f,traces[i]);
  const basic=rows.find(f=>f.id==='p2-multi');
  await authority(browser,rows.find(f=>f.id==='p2-action'));
  await activation(browser,basic,'before');await activation(browser,basic,'after');
  rejectCases(target);
  console.log('PASS compiler-emitted P2:',report.cases.length,'cases',report.cases.reduce((n,r)=>n+r.phases.length,0),'phases; activation ownership, MutationObserver, reentry and rejection controls');
 } finally {await browser.close();}
})().catch(error=>{report.infrastructureError=String(error);console.error(error);process.exitCode=1;})
.finally(async()=>{if(server.listening)await new Promise(resolve=>server.close(resolve));fs.rmSync(work,{recursive:true,force:true});
 const output=path.join(root,'dist/core-reference/p2-browser.json');fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');});
