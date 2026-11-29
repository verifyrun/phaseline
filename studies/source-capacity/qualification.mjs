import assert from "node:assert/strict";
import {editionSources} from "./edition.mjs";
import {installed} from "./install.mjs";
import {loadConsumer,checked} from "./consumer.mjs";
const [work,consumer]=process.argv.slice(2);
const api=await loadConsumer(consumer);
function decide(wall,zone,ruleEdition,sources,release="v2"){
  const target={run:"read",request:"book",actor:"scheduler",subject:"booking",release,ruleEdition,input:JSON.stringify([wall,zone])};
  const descriptors=sources.map(s=>({id:s.name,ruleEdition:s.ruleEdition,version:s.version,subject:target.subject,release,permitted:true,cost:1,coverage:s.capability}));
  const read=(offer,target)=>{
    const s=sources.find(s=>s.name===offer.id);
    return {source:s.name,version:s.version,ruleEdition:s.ruleEdition,target,status:"ok",coverage:s.capability,values:s.query({wall,zone})};
  };
  return checked(api,target,descriptors,[],2,read,()=>true);
}
const wall="1979-10-01T06:40:00",zone="Pacific/Kiritimati";
const old=installed(work,"v2").find(s=>s.name==="luxon"),newer=editionSources(work,"v2");
// The declared exact reverse conversion returned no instants even though forward conversion finds one.
assert.deepEqual(old.query({wall,zone}),[]);
const current=newer.find(s=>s.name==="current-table");
assert.deepEqual(decide(wall,zone,current.ruleEdition,[current]),["yes",["1979-10-01T16:40:00Z"]]);
for(const ed of ["v1","v2"]){
  const sources=editionSources(work,ed);
  const d=(basis,rows)=>decide("2026-10-25T02:30:00","Europe/Chisinau",basis,rows,ed);
  const latest=sources.find(s=>s.name==="current-table");
  assert.deepEqual(d("IANA 2025b",sources),["ask",["2026-10-24T23:30:00Z","2026-10-25T00:30:00Z"]]);
  assert.deepEqual(d(latest.ruleEdition,sources),["yes",["2026-10-24T23:30:00Z"]]);
  assert.deepEqual(d("IANA 2025b",[latest]),["hold",[]]);
  assert.deepEqual(d(undefined,sources),["hold",[]]);
}
