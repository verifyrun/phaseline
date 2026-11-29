import {createInterface} from "node:readline";
import {createRequire} from "node:module";
import {resolve,join} from "node:path";
const require=createRequire(join(resolve(process.argv[2]),"package.json"));
const {withRequestedChange,resolveRunEvidence}=await import(require.resolve("@verifyrun/phaseline"));
const fields=["bare","single","omit"];
const rules=fields.map(f=>"fact "+f+" from job."+f+" owner formatter").join("\n")+
  "\nfact retry from receiver.digest owner editor\nguarantee publish when retry";
for await(const line of createInterface({input:process.stdin})) {
  const {c,forms}=JSON.parse(line);
  const decision=withRequestedChange(c.target,forms,{
    readRequest:()=>c.original,readSelections:()=>c.selections,
    decide(change) {
      const histories=[];
      for(let i=0;i<c.table.length;i++){
        if(c.table[i]===c.wanted)continue;
        const facts=Object.fromEntries(fields.map((f,j)=>[f,Boolean(i & (4>>j))]));
        facts.retry=c.table[i | (4>>fields.indexOf(change))]===c.wanted;
        histories.push({id:String(i),facts});
      }
      return resolveRunEvidence(rules,"publish",{histories},{
        target:c.target,fields,known:c.known,budget:3,
        read:()=>[] // All accessible run evidence was already collected for every arm.
      });
    }
  });
  if(decision.status==="ask"){console.log(JSON.stringify(["ASK intent",null]));continue;}
  const r=decision.result;
  console.log(JSON.stringify([r.status==="decided"?(r.answer?"YES":"NO"):r.status==="ask"?"ASK "+r.fact:"HOLD",decision.change]));
}
