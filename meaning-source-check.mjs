import assert from "node:assert/strict";
import {resolveSourceMeanings} from "./index.mjs";
const target={run:"1",ruleEdition:"handbook-12",request:"order",actor:"staff",subject:"delivery",release:"v2",input:"original"};
const source=(id,coverage,more={})=>({id,coverage,ruleEdition:"handbook-12",subject:"delivery",release:"v2",version:"2",permitted:true,cost:1,...more});
const w=source("A","witness"),c=source("B","complete");
function execute(sources,data,custom={}){
  const logs=[];
  const result=resolveSourceMeanings(target,sources,{budget:2,preference:["A","B"],eligible:x=>x!=="closed",
    read(s,t){logs.push(s.id);return {source:s.id,ruleEdition:s.ruleEdition,version:s.version,target:t,status:"ok",coverage:s.coverage,values:[],...data[s.id]};},...custom});
  return [result,logs];
}
let [r,reads]=execute([w,c],{A:{values:["first"]},B:{values:["first","second"]}});
assert.deepEqual(reads,["B","A"]);assert.equal(r.coverage,"complete");assert.deepEqual(r.values,["first","second"]);
assert.equal(execute([w],{A:{values:["first"]}})[0].coverage,"unknown");
assert.equal(execute([w,c],{B:{values:[]}})[0].coverage,"complete");
assert.equal(execute([c],{B:{values:["first"],target:{...target,input:"old"}}})[0].reason,"foreign_receipt");
assert.deepEqual(execute([w,{...c,permitted:false}],{A:{values:["one","two"]}})[1],["A"]);
for (const change of [{cost:3},{subject:"other"},{release:"v1"}])
  assert.deepEqual(execute([{...c,...change}],{})[1],[]);
assert.equal(execute([w],{A:{coverage:"complete",values:["one"]}})[0].coverage,"unknown");
assert.equal(execute([c],{B:{coverage:"witness",values:["one","two"]}})[0].coverage,"witness");
assert.equal(execute([{...w,coverage:"complete"},c],{A:{values:["one"]},B:{values:["two"]}})[0].reason,"conflict");
assert.equal(execute([{...w,coverage:"complete"},c],{A:{status:"unavailable"},B:{values:["closed","open"]}})[0].values.join(","),"open");
assert.equal(execute([c],{B:{values:[null]}})[0].reason,"invalid_receipt");
assert.throws(()=>execute([w,w],{}));
assert.throws(()=>execute([c],{B:{values:["one"]}},{eligible:()=>Promise.resolve(false)}));

// An empty or singleton answer is refuted by one additional, correctly bound witness.
for(const initial of [[],["one"]]){
  const contradicted=execute([c,w],{B:{values:initial},A:{values:["two"]}})[0];
  assert.equal(contradicted.reason,"conflict");
  assert.deepEqual(contradicted.reads,["B","A"]);
}
for(const field of Object.keys(target))
  assert.equal(execute([c],{B:{target:{...target,[field]:"different"}}})[0].reason,"foreign_receipt");
for(const changed of [{source:"foreign"},{version:"previous"}])
  assert.equal(execute([c],{B:changed})[0].reason,"foreign_receipt");
assert.equal(execute([{...c,cost:2},w],{B:{values:["one"]},A:{values:["two"]}})[0].spent,2);
assert.throws(()=>execute([{...c,cost:-1}],{}));
assert.equal(execute([c],{B:{status:"unavailable"}})[0].reason,"incomplete");
const values=["x","y","z"];
for(let mask=0;mask<8;mask++){
  const expected=values.filter((_,i)=>mask & (1<<i));
  for(let evidence=0;evidence<8;evidence++){
    const observed=values.filter((_,i)=>evidence & (1<<i));
    const answer=execute([c,w],{A:{values:observed},B:{values:expected}})[0];
    if(observed.some(v=>!expected.includes(v)))assert.equal(answer.reason,"conflict");
    else {assert.equal(answer.coverage,"complete");assert.deepEqual(answer.values,expected);}
  }
}
// Worlds {x} and {x,y} can both expose only x. A false completeness claim is
// undetectable when every accessible receipt has the same omission.
const report=world=>execute([c,w],{B:{values:[world[0]]},A:{values:[world[0]]}})[0];
assert.deepEqual(report(["x"]),report(["x","y"]));
assert.equal(report(["x","y"]).coverage,"complete");

assert.equal(execute([{...c,ruleEdition:"other"}],{})[0].spent,0);
assert.equal(execute([c],{B:{ruleEdition:"other"}})[0].reason,"foreign_receipt");
assert.equal(resolveSourceMeanings({...target,ruleEdition:undefined},[c],{budget:1,read(){assert.fail("access before choosing a rule edition");}}).reason,"missing_rule_edition");
