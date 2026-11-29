import {nextEvidence,inquireRunConfig} from "@verifyrun/phaseline";
import {createInterface} from "node:readline";
const owners={proof:"art",stock:"warehouse",waiver:"desk"};
for await (const line of createInterface({input:process.stdin})) {
  const p=JSON.parse(line);
  if (p.operation==="read") {
    const rows=p.rows.map(r=>({...r,outcome:"failed",config:null,values:{[r.field]:r.value}}));
    const result=inquireRunConfig(p.target,p.field,()=>rows);
    console.log(JSON.stringify(result.status==="decided"?result.value:null));
    continue;
  }
  const source=Object.entries(owners).map(([f,o])=>"fact "+f+" from "+o+"."+f+" owner "+o).join("\n")+
    "\nfact retry from press.output owner press\nguarantee send when retry";
  const histories=p.states.map((s,i)=>({id:String(i),facts:s}));
  const a=nextEvidence(source,"send",{histories},{fields:Object.keys(owners),known:p.known,unavailable:p.missing,budget:p.budget});
  console.log(JSON.stringify(a.status==="decided"?(a.answer?"YES":"NO"):
    ["ask","read"].includes(a.status)?a.status.toUpperCase()+" "+a.fact:"HOLD"));
}
