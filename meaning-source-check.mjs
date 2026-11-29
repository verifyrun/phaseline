import assert from "node:assert/strict";
import {resolveSourceMeanings} from "./index.mjs";
const target={run:"1",request:"order",actor:"staff",subject:"delivery",release:"v2",input:"original"};
const source=(id,coverage,more={})=>({id,coverage,subject:"delivery",release:"v2",version:"2",permitted:true,cost:1,...more});
const w=source("A","witness"),c=source("B","complete");
function execute(sources,data,custom={}){
  const logs=[];
  const result=resolveSourceMeanings(target,sources,{budget:2,preference:["A","B"],eligible:x=>x!=="closed",
    read(s,t){logs.push(s.id);return {source:s.id,version:s.version,target:t,status:"ok",coverage:s.coverage,values:[],...data[s.id]};},...custom});
  return [result,logs];
}
let [r,reads]=execute([w,c],{A:{values:["first"]},B:{values:["first","second"]}});
assert.deepEqual(reads,["B"]);assert.equal(r.coverage,"complete");assert.deepEqual(r.values,["first","second"]);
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
