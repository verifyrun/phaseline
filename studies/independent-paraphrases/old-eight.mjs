import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {resolve,join} from "node:path";
import {createRequire} from "node:module";
const local=createRequire(join(resolve(process.argv[2]),"package.json"));
const {compileRequestForms,withRequestedChange}=await import(local.resolve("@verifyrun/phaseline"));
const root=new URL("../requested-change/",import.meta.url);
const load=n=>JSON.parse(gunzipSync(readFileSync(new URL(n+".json.gz",root))));
const observed=load("visible"), recorded=load("key");
const forms=compileRequestForms({
  single:[{words:[["Can we put","Put"],["the literal strings","the strings"],["between single quote marks?","in single quotes."]]}],
  omit:[{words:[["The last item","The final item"],["should have no following comma.","must have no trailing comma."]]},
        {words:[["Leave off","Omit"],["the comma"],["after the last argument.","after the final argument."]]}],
  bare:[{words:[["Please publish","Publish"],["the sample","the example"],["without semicolons"],["at the ends of statements.","at statement ends."]]}]
});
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
