import {readFileSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {createRequire} from "node:module";
import assert from "node:assert/strict";
const [work,tier,consumer]=process.argv.slice(2);
const require=createRequire(join(resolve(consumer??join(work,"installed")),"package.json"));
const {compileRequestForms,withRequestedChange}=await import(require.resolve("@verifyrun/phaseline"));
function decide(row){
  if(row.established===false)return ["hold",[]];
  const sources=new Map(row.reads.map(r=>[r.source,r.dates]));
  if(["calendar","intake"].some(k=>!sources.get(k)?.length))return ["hold",[]];
  const edits={};
  for(const dates of sources.values())for(const day of dates){
    if(row.ed==="v1" || day>=row.anchor.slice(0,10))edits[day]=[{words:[[row.text]]}];
  }
  if(!Object.keys(edits).length)return ["no",[]];
  const target={run:row.id,release:row.ed,subject:"schedule",actor:"operator",request:row.id};
  const decision=withRequestedChange(target,compileRequestForms(edits),{
    readRequest:()=>({...target,text:row.text}),readSelections:()=>[],decide:day=>day
  });
  if(decision.status==="bound")return ["yes",[decision.result]];
  return decision.reason==="ambiguous_text"?["ask",decision.candidates]:["hold",[]];
}
const sample={id:"example",text:"schedule",anchor:"2030-01-01T12:00:00",ed:"v1",
  reads:[{source:"calendar",dates:["2030-01-01"]},{source:"intake",dates:["2029-12-01"]}]};
assert.deepEqual(decide(sample),["ask",["2029-12-01","2030-01-01"]]);
assert.deepEqual(decide({...sample,ed:"v2"}),["yes",["2030-01-01"]]);
assert.deepEqual(decide({...sample,reads:sample.reads.slice(0,1)}),["hold",[]]);
if(tier){
  const rows=JSON.parse(readFileSync(join(work,tier+"-packets.json")));
  const results=rows.map(row=>{
    const start=process.hrtime.bigint(),action=decide(row);
    return {id:row.id,ed:row.ed,mode:row.mode,action,ns:Number(process.hrtime.bigint()-start)};
  });
  writeFileSync(join(work,tier+"-phaseline.json"),JSON.stringify(results),{flag:"wx"});
}
