import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {join,resolve} from "node:path";
const require=createRequire(join(resolve(process.argv[2]),"package.json"));
const {withRequestedChange,resolveRunEvidence}=await import(require.resolve("@verifyrun/phaseline"));
const root=new URL("../source-choice/classification/",import.meta.url);
const load=name=>JSON.parse(gunzipSync(readFileSync(new URL("v2-"+name+".json.gz",root))));
const run="6f6ac057b8",p=load("visible").find(c=>c.run===run);
const text=load("requests")[run],proposal=load("interpreted")[run].change;
const fields=["proof","stock","waiver"],owners={proof:"art",stock:"warehouse",waiver:"desk"};
const src=fields.map(f=>"fact "+f+" from "+owners[f]+"."+f+" owner "+owners[f]).join("\n")+"\nfact retry from press.output owner press\nguarantee send when retry";
const table=load("table");
const target={run,subject:p.job,release:"v2",actor:"editor",request:"paper"};
function decide(change){
  const histories=table.filter(row=>!row.answer).map((row,i)=>{
    const facts=Object.fromEntries(fields.map(f=>[f,row[f]]));
    facts.retry=table.find(t=>fields.every(f=>t[f]===(f===change||row[f]))).answer;
    return {id:String(i),facts};
  });
  return resolveRunEvidence(src,"send",{histories},{target,fields,known:p.known,budget:3,
    read:step=>p.logs[step.owner].map(r=>({...r,owner:r.source,source:r.source+"."+r.field,outcome:"failed",config:null,values:{[r.field]:r.value}}))});
}
assert.equal(proposal,"waiver");
assert.equal(decide(proposal).answer,true);
const bind=(forms,selected)=>withRequestedChange(target,forms,{
  readRequest:()=>({...target,text}),readSelections:()=>selected,decide
});
assert.equal(bind({stock:[],waiver:[]},[]).status,"ask");
for(const answer of [bind({stock:[text],waiver:[]},[]),bind({stock:[],waiver:[]},[{...target,text,change:"stock"}])]){
  assert.equal(answer.change,"stock");assert.equal(answer.result.answer,false);
}
const native=load("jest").testResults.flatMap(s=>s.assertionResults).find(t=>t.title===run+" retry");
assert.equal(native.status,"failed");
console.log("Original wrong YES reproduced. Binding the requested stock edit yields NO; an unconfirmed paraphrase asks.");
