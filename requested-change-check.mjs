import assert from "node:assert/strict";
import {withRequestedChange} from "./index.mjs";
const target={run:"6f6ac057b8",release:"v2",subject:"print",request:"retry-1",actor:"operator"};
const paper="The mill allocated the paper to this job. Could we run it then?";
const edits={stock:[paper],waiver:["The supervisor granted an exception."]};
const request={...target,text:paper};
let used=[];
function run(text=paper,rows=[],original=target,catalog=edits) {
  used=[];
  return withRequestedChange(target,catalog,{
    readRequest:()=>({...original,text}),readSelections:()=>rows,
    decide:change=>{ used.push(change); return change==="waiver"; }
  });
}
assert.deepEqual(run(),{status:"bound",change:"stock",basis:"registered_text",result:false});
assert.deepEqual(used,["stock"]);
const free="Allocate these sheets just for job nine.";
const pick={...target,text:free,change:"stock"};
assert.equal(run(free,[pick]).change,"stock");
assert.equal(run(free,[pick,{...pick,change:"waiver"}]).status,"ask");
assert.equal(run(paper,[{...pick,text:paper,change:"waiver"}]).status,"ask");
for (const k of Object.keys(target)){
  assert.equal(run(free,[{...pick,[k]:"somewhere else"}]).status,"ask");
  assert.equal(run(paper,[],{...target,[k]:"other"}).status,"ask");
}
assert.equal(run(free,[{...pick,text:paper}]).status,"ask");
assert.equal(run(free,[{...pick,change:"unknown"}]).status,"ask");
assert.equal(run(paper,[{...pick,text:paper,change:null}]).status,"ask");
assert.equal(run(paper+" Actually, leave the paper alone.").status,"ask");
assert.equal(run("Do not allocate paper.").status,"ask");
assert.equal(run(free).status,"ask");
assert.deepEqual(used,[]);
assert.throws(()=>run(paper,[],target,{stock:[paper],waiver:[paper]}));
