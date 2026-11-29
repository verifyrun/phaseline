import {readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import assert from "node:assert/strict";
import {editionSources} from "./edition.mjs";
import {installed,offers} from "./install.mjs";
import {native} from "./native.mjs";
import {loadConsumer,previous,checked} from "./consumer.mjs";
const [work,tier]=process.argv.slice(2);
assert.equal(process.env.TZ,"UTC");
const load=n=>JSON.parse(readFileSync(join(work,tier+"-"+n+".json")));
const inputs=load("visible"),plans=readFileSync(join(work,tier+"-plans.jsonl"),"utf8").trim().split("\n").map(JSON.parse);
const old=await loadConsumer(join(work,"prior")),current=await loadConsumer(join(work,"current"));
const out=[];
for(const ed of ["v1","v2"]){
  const scoped=tier==="edition";
  const supply=scoped?editionSources(work,ed):installed(work,ed,tier==="followup");
  assert.equal(supply.filter(s=>s.capability==="complete" && (!scoped || s.ruleEdition==="IANA 2025b")).length,1);
  for(const row of inputs){
    const menu=offers(supply,row,ed),plan=plans.find(p=>p.ed===ed && p.id===row.id).plan;
    const target={...(scoped?{ruleEdition:"IANA 2025b"}:{}),run:row.id+"-"+ed,request:row.id,actor:"scheduler",subject:"booking",release:ed,input:JSON.stringify([row.wall,row.zone])};
    const eligible=v=>ed==="v1" || Number(v.slice(11,13))%2!==0 || Number(v.slice(14,16))>=30;
    for(const arm of ["agent","phaseline","native","no-contract"]){
      const log=[];
      const descriptors=menu.map(s=>({id:s.id,ruleEdition:s.ruleEdition,subject:"booking",release:ed,version:s.version,cost:1,permitted:true,coverage:arm==="no-contract"?"witness":s.capability}));
      function read(s,t){
        assert.ok(log.length<2);
        assert.deepEqual(t,target);
        const engine=menu.find(e=>e.id===s.id);
        const start=process.hrtime.bigint();
        let values=[],status="ok",error;
        try{values=[...new Set(engine.query(row))].sort();}catch(e){status="unavailable";error=e.name+": "+e.message;}
        const ns=Number(process.hrtime.bigint()-start);
        log.push({id:s.id,name:engine.name,version:engine.version,ruleEdition:engine.ruleEdition,capability:engine.capability,status,error,values,ns});
        return {source:s.id,ruleEdition:engine.ruleEdition,target:{...t},version:s.version,coverage:s.coverage,status,values};
      }
      const start=process.hrtime.bigint();
      const action=arm==="native"?native(target,descriptors,plan,2,read,eligible):
        arm==="agent"?previous(old,target,descriptors,plan,2,read,eligible):checked(current,target,descriptors,plan,2,read,eligible);
      out.push({arm,ed,id:row.id,action,log,ns:Number(process.hrtime.bigint()-start)});
    }
  }
}
writeFileSync(join(work,tier+"-actions.json"),JSON.stringify(out),{flag:"wx"});
