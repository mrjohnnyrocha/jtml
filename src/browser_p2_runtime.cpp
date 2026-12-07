#include "browser_p2_runtime.h"
namespace jtml::detail {
std::string emitPrivateP2RuntimeAsset() { return R"P2JS(/* Private P2 root runtime. Compiler-generated functions only. */
'use strict';
(() => {
  const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);
  const replace = Element.prototype.replaceChildren;
  const create = Document.prototype.createElement;
  const textNode = Document.prototype.createTextNode;
  const scalar = value => ['number','string','boolean'].includes(typeof value) &&
    (typeof value !== 'number' || Number.isFinite(value));
  class ScalarFault extends Error {
    constructor(site) { super('Non-finite arithmetic result'); this.code='E_NON_FINITE_ARITHMETIC'; this.site=site; }
  }
  let plan, committed=null, episode=null, status='INITIALIZING', fault=null;
  const observerErrors=[];
  const view = document.getElementById('__jtml_p2_view');
  const controls = document.getElementById('__jtml_p2_controls');
  const observe = (kind,data) => {
    if (typeof window.__jtml_p2_observe === 'function') {
      try {window.__jtml_p2_observe(kind,data);} catch(error) {observerErrors.push(String(error));}
    }
  };
  const finite = (value,site) => {if (!scalar(value)) throw new ScalarFault(site); return value;};
  function read(name,e,f) {
    if (f && own(f,name)) return f[name];
    if (own(plan.getters,name)) return plan.getters[name](e);
    if (!own(e.state,name)) throw Error('Unresolved certified P2 read '+name);
    return e.state[name];
  }
  function write(name,value,e,f) {
    if (!scalar(value)) throw Error('Uncertified P2 value');
    if (f && own(f,name)) f[name]=value;
    else {
      if (!own(e.state,name) || typeof value !== typeof e.state[name]) throw Error('Uncertified P2 write '+name);
      e.state[name]=value; e.writes.add(name);
    }
  }
  function show(value,site) {
    observe('show',{value,text:String(value),site});
    console.log('[SHOW] '+String(value));
  }
  window.__jtml_p2_helpers=Object.freeze({read,write,finite,show});
  function prepare(e,sequence) {
    const source=Object.freeze({...e.state}), derived={};
    for (const name of plan.getterOrder) derived[name]=read(name,e,null);
    const fragment=document.createDocumentFragment(), projections=[];
    function append(nodes,parent) {
      for (const item of nodes) {
        if (item.text) {
          const value=String(item.text(e));
          projections.push(value);
          parent.appendChild(textNode.call(document,value));
        } else {
          const node=create.call(document,item.tag);
          for (const [key,value] of Object.entries(item.attrs)) node.setAttribute(key,value);
          append(item.children,node); parent.appendChild(node);
        }
      }
    }
    append(plan.view,fragment);
    return {snapshot:Object.freeze({sequence,source,derived:Object.freeze(derived),
      projections:Object.freeze(projections)}),fragment};
  }
  function activate(candidate) {
    const old=[...view.childNodes], copies=old.map(node=>node.cloneNode(true));
    try {
      // Single owned-region activation. Tests deliberately fault this operation
      // before/after native mutation; restoration bypasses an instance override.
      view.replaceChildren(candidate.fragment);
    } catch (error) {
      let restored=false;
      try {
        replace.apply(view,old);
        restored=view.isConnected && view.childNodes.length===old.length &&
          old.every((node,i)=>view.childNodes[i]===node && node.isEqualNode(copies[i]));
      } catch (_) { /* Fail closed below; never report scalar recovery. */ }
      throw Object.assign(Error('P2 publication activation failed'),{code:'E_P2_PUBLICATION',
        cause:error,restored});
    }
    committed=candidate.snapshot;
  }
  function run(name,args) {
    if (typeof name!=='string' || status!=='ACTIVE' || episode || !own(plan.actions,name)) return false;
    const action=plan.actions[name];
    if (!action.external || args.length!==action.params.length || !args.every(value=>typeof value==='number' && Number.isFinite(value))) return false;
    const e={state:{...committed.source},writes:new Set(),pending:plan.effects.slice(),frames:[],phase:'action',action:name};
    episode=e;
    let candidate;
    try {
      const frame=Object.fromEntries(action.params.map((key,i)=>[key,args[i]]));
      e.frames.push(frame);
      try {action.run(e,frame);} finally {e.frames.pop();}
      e.phase='effects';
      while (e.pending.length) {
        const effect=e.pending.shift();
        if (!e.writes.has(effect.watch)) continue;
        e.effect=effect.action;
        const data={action:effect.action,watch:effect.watch,value:e.state[effect.watch]};
        observe('notify',data); observe('effect-enter',data);
        let outcome='error';
        try {plan.actions[effect.action].run(e,null); outcome='ok';}
        finally {observe('effect-exit',{action:effect.action,outcome});}
        e.effect=null;
      }
      e.phase='stabilization';
      candidate=prepare(e,committed.sequence+1);
      e.phase='activation';
      activate(candidate);
      fault=null;
      observe('commit',{snapshot:committed});
      return true;
    } catch (error) {
      fault={code:error.code || 'E_P2_INTERNAL',site:error.site || null,
        phase:e.phase,action:name,effect:e.effect || null,restored:error.restored ?? null};
      if (error instanceof ScalarFault && e.phase!=='activation') {
        observe('abort',{fault,snapshot:committed});
        return false;
      }
      status='FAILED';
      // An activation error is not a recoverable scalar abort, even when the
      // owned region is restored. No further dispatch until fresh initialization.
      observe(e.phase==='activation' ? 'publication-error' : 'fatal-error',{fault,snapshot:committed});
      return false;
    } finally {
      e.state=null; e.writes.clear(); e.pending.length=0; e.frames.length=0; e.effect=null;
      episode=null;
    }
  }
  window.__jtml_p2_start = p => {
    plan=p;
    delete window.__jtml_p2_helpers; delete window.__jtml_p2_start;
    window.jtml=Object.freeze({
      browserBuild:Object.freeze({mode:'private-p2',testOnly:true,compatibility:false,debug:false}),
      get state() {return committed ? Object.freeze({...committed.source,...committed.derived}) : Object.freeze({});},
      runAction:(name,...args)=>run(name,args),
      snapshot:()=>committed,
      diagnostic:()=>structuredClone({status,fault,sequence:committed?.sequence ?? null,
        observerErrors,resources:{tentativeCells:episode?.state ? Object.keys(episode.state).length : 0,
          pendingWrites:episode ? [...episode.writes] : [],pendingEffects:episode ? episode.pending.map(x=>x.action) : [],
          frames:episode?.frames.length || 0,locked:!!episode}})
    });
    try {
      const e={state:Object.create(null)};
      for (const [name,initialize] of plan.initializers) e.state[name]=initialize(e);
      activate(prepare(e,0));
      for (const [index,control] of plan.controls.entries()) {
        const button=create.call(document,'button'); button.type='button';
        for (const [key,value] of Object.entries(control.attrs)) button.setAttribute(key,value);
        button.textContent=control.label; button.dataset.jtmlP2Control=index;
        controls.appendChild(button);
      }
      controls.addEventListener('click',event=>{
        const button=event.target.closest('button[data-jtml-p2-control]');
        if (!button || !controls.contains(button) || status!=='ACTIVE' || episode) return;
        const control=plan.controls[Number(button.dataset.jtmlP2Control)];
        run(control.action,control.args({state:committed.source}));
      });
      status='ACTIVE'; observe('initialize',{snapshot:committed});
    } catch (error) {
      status='FAILED'; fault={code:error.code || 'E_P2_INITIALIZATION',site:error.site || null,phase:'initialization'};
      observe('initialization-error',{fault});
    }
  };
})();
)P2JS"; }
} // namespace jtml::detail
