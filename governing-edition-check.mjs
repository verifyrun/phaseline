import assert from "node:assert/strict";
import {discoverGoverningEdition} from "./index.mjs";
const target={subject:"team",release:"v2",actor:"owner",run:"run",request:"r",input:"file"};
const nodes=[{id:"r",links:["p","p"]},{id:"p",edition:"old"},{id:"x",edition:"new"}];
function check(rows,extra={},options={}){
  return discoverGoverningEdition(target,{source:"mount",version:"1",cost:1,budget:2,maxEntries:20,
    read:bound=>({source:"mount",version:"1",target:bound,status:"complete",root:"r",nodes:rows,...extra}),...options});
}
assert.equal(check(nodes).target.ruleEdition,"old");
assert.equal(check([...nodes.slice(1),{id:"r",links:["x"]}]).target.ruleEdition,"new");
assert.deepEqual(check([{id:"r",links:["p","x"]},...nodes.slice(1)]).editions,["new","old"]);
assert.equal(check([{id:"r",links:[]}]).reason,"missing_authority");
assert.equal(check(nodes,{root:null}).reason,"missing_authority");
assert.equal(check(nodes,{root:"missing"}).reason,"incomplete");
assert.equal(check(nodes,{status:"unavailable"}).reason,"incomplete");
assert.equal(check([{id:"r",links:["r"]}]).reason,"cycle");
assert.equal(check([...nodes,nodes[0]]).reason,"invalid_snapshot");
assert.equal(check(nodes,{}, {maxEntries:4}).reason,"capacity");
assert.equal(check(nodes,{}, {budget:0,read(){assert.fail();}}).spent,0);
for(const k of Object.keys(target))assert.equal(check(nodes,{target:{...target,[k]:"stale"}}).reason,"foreign_receipt");
for(const k of ["source","version"])assert.equal(check(nodes,{[k]:"stale"}).reason,"foreign_receipt");
assert.equal(check(nodes,{target:{...target,ruleEdition:"guess"}}).target.ruleEdition,"old");
