// Independent native application: choose a destination-specific exhaustive reader and directly grade its returned slots.
import assert from "node:assert/strict";
export function native(target,offers,preference,budget,read,allowed){
  if(Object.hasOwn(target,"ruleEdition") && !target.ruleEdition)return ["hold",[]];
  const rows=offers.filter(s=>s.ruleEdition===target.ruleEdition && s.permitted && s.release===target.release && s.subject===target.subject && s.cost<=budget);
  const rank=id=>preference.includes(id)?preference.indexOf(id):preference.length;
  rows.sort((a,b)=>Number(b.coverage==="complete")-Number(a.coverage==="complete") || a.cost-b.cost || rank(a.id)-rank(b.id) || a.id.localeCompare(b.id));
  let exact=null;
  const seen=new Set();
  for(const s of rows){
    if(s.cost>budget)continue;
    budget-=s.cost;
    const v=read(s,target);
    if(!v || v.ruleEdition!==target.ruleEdition || v.version!==s.version || v.source!==s.id || Object.keys(target).some(k=>v.target[k]!==target[k]))return ["hold",[]];
    if(v.status!=="ok")continue;
    for(const x of v.values)seen.add(x);
    if(s.coverage==="complete" && v.coverage==="complete"){
      const values=[...new Set(v.values)].sort();
      if(exact && JSON.stringify(exact)!==JSON.stringify(values))return ["hold",[]];
      exact=values;
    }
  }
  if(exact && [...seen].every(x=>exact.includes(x))){
    const eligible=exact.filter(allowed);
    return [eligible.length===0?"no":eligible.length===1?"yes":"ask",eligible];
  }
  const candidates=[...seen].filter(allowed).sort();
  return !exact && candidates.length>1?["partial",candidates]:["hold",[]];
}
const t={release:"r",subject:"s"},des={release:"r",subject:"s",permitted:true,cost:1,version:"v",id:"b",coverage:"complete"};
assert.deepEqual(native(t,[des],[],1,(s,target)=>({source:s.id,version:"v",target,coverage:"complete",values:["y","x"],status:"ok"}),()=>true),["ask",["x","y"]]);
