const assert=require('node:assert/strict');
const {test}=require('node:test');
const {compare}=require('./p2_browser_compare.cjs');
const {typed}=require('./episode_compare.cjs');
const snap=(value,sequence)=>({sequence,state:{x:typed(value)},derived:{twice:typed(value*2)},dom:[String(value)],projections:{'.out':[String(value)]}});
const resources={tentativeCells:0,pendingWrites:[],pendingEffects:[],frames:0,locked:false};
test('P2 checker detects source/cache/DOM/counter, extra/missing commits and publication changes',()=>{
 const previous=snap(2,0),committed=snap(4,1),expected={outcome:'commit',commit:committed,events:[]};
 const actual={projectionCoherent:true,snapshot:committed,diagnostic:{status:'ACTIVE',resources,observerErrors:[]},
  csp:[],errors:[],boundaries:['commit'],events:[],shows:[],commits:[committed],result:true,
  mutations:[{dom:['4'],sequence:1,records:1,rootOnly:true}]};
 assert(compare(expected,actual,previous));
 const mutants=[];
 for(const field of ['state','derived','dom','projections','sequence']){
  const mutant=structuredClone(actual);mutant.snapshot[field]=field==='sequence'?9:[];mutants.push(mutant);
 }
 for(const commits of [[],[committed,committed]])mutants.push({...actual,commits});
 mutants.push({...actual,projectionCoherent:false});
 mutants.push({...actual,mutations:[{dom:['mixed'],sequence:0,records:2,rootOnly:false}]});
 mutants.push({...actual,diagnostic:{...actual.diagnostic,resources:{...resources,pendingWrites:['x']}}});
 for(const mutant of mutants)assert.throws(()=>compare(expected,mutant,previous));
});
test('P2 scalar abort must preserve coherent commit, history, authority and zero DOM mutations',()=>{
 const previous=snap(2,0),expected={outcome:'episode-abort',snapshot:previous,diagnostic:{phase:'main::step'},
  events:[{kind:'show',text:'0',scalar:typed(0)}]};
 const actual={projectionCoherent:true,snapshot:previous,diagnostic:{status:'ACTIVE',resources,observerErrors:[],fault:{code:'E_NON_FINITE_ARITHMETIC',site:'index.jtml:1:1'}},
  csp:[],errors:[],phase:'main::step',boundaries:['abort'],events:[{kind:'show',text:'0',scalar:typed(0),dom:previous.dom,committed:previous}],shows:['0'],commits:[],result:false,mutations:[]};
 assert(compare(expected,actual,previous));
 for(const mutation of [
  {events:[]},{events:[{...actual.events[0],committed:snap(0,0)}]},{shows:[]},{commits:[previous]},{boundaries:['commit']},
  {mutations:[{dom:previous.dom,sequence:0,records:1,rootOnly:true}]},
  {diagnostic:{...actual.diagnostic,status:'FAILED'}},
  {diagnostic:{...actual.diagnostic,resources:{...resources,locked:true}}}
 ])assert.throws(()=>compare(expected,{...actual,...mutation},previous));
});
