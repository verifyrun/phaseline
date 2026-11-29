import assert from "node:assert/strict";
import {readFileSync,writeFileSync} from "node:fs";
import {createRequire} from "node:module";
import {join,resolve} from "node:path";

const [root,consumer,ed]=process.argv.slice(2);
const local=createRequire(join(resolve(consumer),"package.json"));
const {compileRequestForms,withRequestedChange}=await import(local.resolve("@verifyrun/phaseline"));
const load=name=>JSON.parse(readFileSync(join(root,name+".json")));
const vocabulary=load("floor-"+ed+"-catalog");
function identify(text,areas,request){
  const rooms=new Set(areas.map(s=>s.toLowerCase().replaceAll(" ","_")));
  const forms=Object.fromEntries(Object.entries(vocabulary).filter(([id])=>{
    const [,,kind,location]=id.split(".");
    return kind==="floor" || rooms.has(location);
  }));
  const target={release:ed,actor:"operator",subject:"lighting",request,run:request};
  const decision=withRequestedChange(target,compileRequestForms(forms,{ignoreCase:true}),{
    readRequest:()=>({...target,text}),readSelections:()=>[],decide:id=>id
  });
  return decision.status==="bound"?[decision.result]:[];
}
assert.deepEqual(identify("turn on the kitchen lights",["Kitchen"],"test"),["on.light.area.kitchen"]);
if(ed==="v2"){
  assert.deepEqual(identify("turn off the lights upstairs",["Kitchen"],"test"),["off.light.floor.upstairs"]);
  assert.deepEqual(identify("turn on the upstairs lights",["Upstairs"],"test"),[]);
}
const result=Object.fromEntries(load("floor-visible").filter(c=>c.ed===ed).map(c=>[c.id,identify(c.text,c.areas,c.id)]));
writeFileSync(join(root,"floor-"+ed+"-phaseline.json"),JSON.stringify(result),{flag:"wx"});
