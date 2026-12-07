// Separate authored source-to-AST crosswalk. No compiler output is an oracle.
const fs=require('node:fs'), path=require('node:path');
const {loadFixtures,verifySource,sourceAST}=require('./episode_fixtures.cjs');
const n=v=>['literal','number',String(v)], r=id=>['read',id];
const op=(operator,left,right)=>['binary',operator,left,right];
const d=(kind,line,id,expr)=>({kind,line,id,expr});
const set=(line,id,expr)=>[line,['assign',id,expr]], show=(line,expr)=>[line,['show',expr]];
const action=(line,id,params,...body)=>({line,id,params,body});
const effect=(line,id,watch,...body)=>({line,id,watch,body});
const step=(button,id,...args)=>({button,action:id,args:args.map(n)});
const out=(...ids)=>ids.flatMap((id,i)=>i?[['literal','string','|'],r(id)]:[r(id)]);
const cases=[
 ['action','cd48e6aaa301bf61bbf25f6e965a549eeeb826de26972a42b68b6ced446d2bb7',{
  declarations:[d('let',2,'x',n(2)),d('let',3,'sum',n(0)),d('get',4,'inverse',op('/',n(1),r('x'))),d('get',5,'double',op('*',r('x'),n(2)))],
  effects:[effect(6,'E1','x',show(7,r('inverse')))],
  actions:[action(8,'step',['step::n'],set(9,'sum',op('+',r('sum'),n(1))),set(10,'x',r('step::n')),show(11,r('sum')),show(12,r('double')),set(13,'sum',op('/',n(1),r('x')))),
   action(14,'noop',['noop::n'],set(15,'noop::n',op('+',r('noop::n'),n(1))))],
  textLine:18,text:out('x','sum','inverse','double'),steps:[step('Good','step',4),step('Fail','step',0),step('Good','step',4),step('Noop','noop',7)]
 }],
 ['effects','d301abb667729c64723f555f76aae139b0b4a0cc0ffb7e94f3a1470be6ea9e39',{
  declarations:[d('let',2,'trigger',n(0)),d('let',3,'divisor',n(2)),d('let',4,'delivered',n(0)),d('let',5,'blocked',n(0)),d('get',6,'quotient',op('/',n(1),r('divisor')))],
  effects:[effect(7,'E1','trigger',set(8,'delivered',op('+',r('delivered'),n(1))),show(9,r('quotient')),set(10,'divisor',r('trigger'))),
   effect(11,'E2','trigger',show(12,r('quotient'))),effect(13,'E3','trigger',set(14,'blocked',op('+',r('blocked'),n(1))))],
  actions:[action(15,'step',['step::n'],set(16,'trigger',r('step::n')))],
  textLine:19,text:out('divisor','delivered','blocked','quotient'),steps:[step('Good','step',4),step('Fail','step',0),step('Good','step',4)]
 }],
 ['stabilization','9da237eb45ee9b26d7850a7a7f898b71d4a366adc42c4b8767b11504bc2794ea',{
  declarations:[d('let',2,'divisor',n(2)),d('let',3,'trigger',n(0)),d('let',4,'count',n(0)),d('get',5,'quotient',op('/',n(1),r('divisor'))),d('get',6,'chain',op('*',r('quotient'),n(2))),d('get',7,'safe',op('*',r('count'),n(2)))],
  effects:[effect(8,'E1','trigger',set(9,'count',op('+',r('count'),n(1))),set(10,'divisor',r('trigger')),show(11,r('count')))],
  actions:[action(12,'step',['step::n'],set(13,'trigger',r('step::n')))],
  textLine:16,text:out('chain','safe'),steps:[step('Good','step',4),step('Fail','step',0),step('Good','step',4)]
 }],
];
// Four separately compiled native text nodes in one observed projection region.
cases.push(['multi','46df38b4b2f62cf9305c0495d22b69e83150697978b7b1704dc65abeb62be2fd',cases[0][2]]);
function fixtures() {
 const fresh=cases.map(([id,digest,spec])=>{
  const source=fs.readFileSync(path.join(__dirname,'../fixtures/p2',id+'.jtml'));verifySource(source,digest);
  const {steps,...program}=sourceAST(spec,source);
  return {id:'p2-'+id,source,digest,steps,program:{...program,profile:'strict-root-scalar-episodes-v1'}};
 });
 // The old sources/ASTs stay unchanged; explicit P2 chooses a different oracle.
 const original=loadFixtures().filter(x=>!['V12','V13','V14','V15','V18'].includes(x.id));
 const stress=fresh.map(f=>({...f,id:f.id+'-stress',steps:[...f.steps,
  ...Array.from({length:100},()=>f.steps[1]),f.steps[0]],direct:true}));
 return [...original,...fresh,...stress];
}
module.exports={fixtures};
