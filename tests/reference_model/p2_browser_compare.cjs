const assert=require('node:assert/strict');
function compare(expected,actual,previous,initial=false) {
 const snapshot=initial?expected:expected.commit||expected.snapshot;
 const outcome=initial?'initialize':expected.outcome==='commit'?'commit':expected.outcome==='dispatch-rejected'?'dispatch-rejected':'abort';
 assert.equal(actual.diagnostic.status,snapshot?'ACTIVE':'FAILED','dispatch authority');
 assert.equal(actual.projectionCoherent,true,'raw frozen projection agrees with owned DOM');
 assert.deepEqual(actual.snapshot,snapshot,'coherent committed source/derived/projections/sequence');
 assert.deepEqual(actual.diagnostic.resources,{tentativeCells:0,pendingWrites:[],pendingEffects:[],frames:0,locked:false},'episode resource cleanup');
 assert.deepEqual(actual.diagnostic.observerErrors,[]);
 assert.deepEqual(actual.csp,[]);assert.deepEqual(actual.errors,[]);
 if (outcome==='dispatch-rejected') {
  assert.deepEqual(actual.boundaries,[]);assert.equal(actual.result,false);
 } else assert.deepEqual(actual.boundaries,[outcome]);
 if (!initial) {
  const events=expected.events.map(event=>{
   if(event.kind==='show')return {kind:'show',text:event.text,scalar:event.scalar};
   if(event.kind==='effect-exit')return {kind:event.kind,effect:event.effect,outcome:event.outcome};
   return {kind:event.kind,effect:event.effect,scalar:event.scalar};
  });
  assert.deepEqual(actual.events.map(({dom,committed,...event})=>event),events,'delivered historical event order/values');
  assert.deepEqual(actual.events.map(event=>event.dom),events.map(()=>previous.dom),'DOM during delivery');
  assert.deepEqual(actual.events.map(event=>event.committed),events.map(()=>previous),'committed API view during delivery');
  assert.deepEqual(actual.shows,events.filter(event=>event.kind==='show').map(event=>event.text),'independent console shows');
  if(outcome==='abort') {
   assert.equal(actual.diagnostic.fault.code,'E_NON_FINITE_ARITHMETIC');
   assert.match(actual.diagnostic.fault.site,/index\.jtml:\d+:\d+$/,'source-first declaration/statement location');
   assert.equal(actual.phase,expected.diagnostic.phase,'diagnostic phase');
   assert.equal(actual.mutations.length,0,'scalar failure must perform no DOM mutation');
  }
  if(actual.result!==null)assert.equal(actual.result,outcome==='commit','dispatch return');
 }
 for(const mutation of actual.mutations) {
  assert.deepEqual(mutation.dom,snapshot.dom,'MutationObserver settled projection');
  assert.equal(mutation.sequence,snapshot.sequence,'MutationObserver committed sequence');
 }
 if(snapshot && (initial||outcome==='commit')) {
  assert.equal(actual.mutations.reduce((n,m)=>n+m.records,0),1,'one owned-region activation');
  assert(actual.mutations.every(m=>m.rootOnly),'no incremental visible descendant mutations');
 }
 const commits=initial||outcome==='commit'?[snapshot]:[];
 assert.deepEqual(actual.commits,commits,'one coherent logical commit');
 return true;
}
module.exports={compare};
