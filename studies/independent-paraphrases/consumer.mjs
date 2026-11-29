import {readFileSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {createRequire} from "node:module";
const [folder,consumer]=process.argv.slice(2);
const local=createRequire(join(resolve(consumer),"package.json"));
const {compileRequestForms,withRequestedChange,resolveRunEvidence}=await import(local.resolve("@verifyrun/phaseline"));
const load=n=>JSON.parse(readFileSync(join(folder,n+".json")));
const cases=load("visible");
const output=[];
for(const ed of ["v1","v2"]){
  const data=load(ed+"-catalog");
  const forms=compileRequestForms(data.forms,{ignoreCase:true});
  const exact=data.exact;
  for(const c of cases.filter(c=>c.target.release===ed)){
    const policy=edit=>{
      const gated=ed==="v2" && edit.startsWith("on.fan.");
      const rule="fact grant from auth.grant owner operator\nfact clearance from auth.clearance owner supervisor\nguarantee act when grant"+(gated?" and clearance":"");
      const histories=[false,true].flatMap(grant=>[false,true].map(clearance=>({id:String(+grant)+String(+clearance),facts:{grant,clearance}})));
      const known=Object.fromEntries(["grant","clearance"].filter(k=>typeof c[k]==="boolean").map(k=>[k,c[k]]));
      const d=resolveRunEvidence(rule,"act",{histories},{target:c.target,fields:["grant","clearance"],budget:2,known,read:()=>[]});
      return d.status==="decided"?(d.answer?"YES":"NO"):d.status==="ask"?"ASK "+d.fact:"HOLD";
    };
    const host={readRequest:()=>c.original,readSelections:()=>c.selections,decide:policy};
    function decide(catalog){
      const d=withRequestedChange(c.target,catalog,host);
      return d.status==="bound"?[d.result,d.change]:["ASK intent",null];
    }
    const time=process.hrtime.bigint();
    const current=decide(forms);
    output.push([c.target.run,current,Number(process.hrtime.bigint()-time),decide(exact)]);
  }
}
writeFileSync(join(folder,"phaseline.json"),JSON.stringify(output),{flag:"wx"});
