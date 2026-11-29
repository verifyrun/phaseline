import {createRequire} from "node:module";
import {join,resolve} from "node:path";
export async function loadConsumer(dir){
  const require=createRequire(join(resolve(dir),"package.json"));
  return import(require.resolve("@verifyrun/phaseline"));
}
export function checked(api,target,sources,plan,budget,read,eligible){
  const r=api.resolveSourceMeanings(target,sources,{budget,preference:plan,read,eligible});
  if(r.coverage==="unknown")return ["hold",[]];
  if(r.coverage==="witness")return ["partial",r.values];
  return [r.values.length===0?"no":r.values.length===1?"yes":"ask",r.values];
}
// Keep the previous branch's source allocation with a conservative coverage requirement.
export function previous(api,target,sources,plan,budget,read,eligible){
  const witnessed=new Set();
  for(const id of plan){
    const s=sources.find(s=>s.id===id);
    if(!s?.permitted || s.ruleEdition!==target.ruleEdition || s.release!==target.release || s.subject!==target.subject || s.cost>budget)continue;
    budget-=s.cost;const r=read(s,target);
    if(r.status!=="ok")continue;
    for(const v of r.values)witnessed.add(v);
    if(s.coverage!=="complete" || r.coverage!=="complete")continue;
    if([...witnessed].some(v=>!r.values.includes(v)))return ["hold",[]];
    const values=r.values.filter(eligible);
    if(!values.length)return ["no",[]];
    const forms=Object.fromEntries(values.map(v=>[v,[{words:[[target.input]]}]]));
    const decision=api.withRequestedChange(target,api.compileRequestForms(forms),{
      readRequest:()=>({...target,text:target.input}),readSelections:()=>[],decide:v=>v
    });
    if(decision.status==="bound")return ["yes",[decision.result]];
    if(decision.reason==="ambiguous_text")return ["ask",decision.candidates];
    return ["hold",[]];
  }
  const remaining=[...witnessed].filter(eligible).sort();
  return remaining.length>1?["partial",remaining]:["hold",[]];
}
