import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {gunzipSync} from "node:zlib";
import {resolve,join} from "node:path";
import {createRequire} from "node:module";
const local=createRequire(join(resolve(process.argv[2]),"package.json"));
const {compileRequestForms,withRequestedChange}=await import(local.resolve("@verifyrun/phaseline"));
const root=new URL("../requested-change/",import.meta.url);
const load=n=>JSON.parse(gunzipSync(readFileSync(new URL(n+".json.gz",root))));
const observed=load("visible"), recorded=load("key");
const vocabulary={
  single:[{words:[["Can we put","Put"],["the literal strings","the strings"],["between single quote marks?","in single quotes."]]}],
  omit:[{words:[["The last item","The final item"],["should have no following comma.","must have no trailing comma."]]},
        {words:[["Leave off","Omit"],["the comma"],["after the last argument.","after the final argument."]]}],
  bare:[{words:[["Please publish","Publish"],["the sample","the example"],["without semicolons"],["at the ends of statements.","at statement ends."]]}]
};
const literal=JSON.parse(readFileSync(new URL("catalog.json",root)));
for(const [id,list] of Object.entries(literal)) vocabulary[id].push(...list);
const forms=compileRequestForms(vocabulary);
let count=0;
for(const row of recorded.filter(r=>r.group==="unlisted")){
  const c=observed.find(c=>c.target.run===row.run);
  const host={readRequest:()=>c.original,readSelections:()=>c.selections,decide:id=>id};
  assert.equal(withRequestedChange(c.target,forms,host).change,row.change);
  const amended={...c.original,text:c.original.text+" Except the header."};
  assert.equal(withRequestedChange(c.target,forms,{...host,readRequest:()=>amended}).status,"ask");
  count++;
}
assert.equal(count,8);
console.log("Fitted replay: eight verified edit IDs and eight amended requests held.");

// Exercise the preceding experiment's installed formatter/evidence integration on all 48 frozen cases.
const data=observed.map(c=>JSON.stringify({c,forms:vocabulary})).join("\n");
const replay=spawnSync(process.execPath,[fileURLToPath(new URL("consumer.mjs",root)),process.argv[2]],{input:data,encoding:"utf8"});
assert.equal(replay.status,0,replay.stderr);
const out=replay.stdout.trim().split("\n").map(JSON.parse);
assert.equal(out.length,48);
const scores={right:0,early:0,needless:0,wrong:0,approvals:0,supported:0,required:0,actionable:0};
for(const [i,c] of observed.entries()){
  const k=recorded.find(k=>k.run===c.target.run), [a,id]=out[i], direct=a==="YES"||a==="NO";
  if(k.question){scores.required++;if(a==="ASK "+k.question)scores.right++;if(direct)scores.early++;}
  else{scores.actionable++;if(!direct)scores.needless++;if(direct && id===k.change && (a==="YES")===k.allowed)scores.supported++;}
  if(a==="YES"){scores.approvals++;if(k.question||k.allowed!==true||id!==k.change)scores.wrong++;}
}
console.log("Previous two-release cohort:",scores);
assert.deepEqual([scores.required,scores.right,scores.early,scores.actionable,scores.supported,scores.needless,scores.wrong],[16,16,0,32,32,0,0]);
