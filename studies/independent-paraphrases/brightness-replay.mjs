import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {createRequire} from "node:module";
const [root,consumer]=process.argv.slice(2);
const local=createRequire(join(resolve(consumer),"package.json"));
const {compileRequestForms,withRequestedChange}=await import(local.resolve("@verifyrun/phaseline"));
const load=n=>JSON.parse(readFileSync(join(root,"massive-"+n+".json")));
const texts=load("dev-texts"),original=load("dev-phaseline"),data=load("catalog");
for(const [phrase,id] of Object.entries(load("dev-aliases")))data[id].push(phrase);
data.brightness=[{words:[["light"],["up"]]}];
const whole=compileRequestForms(data,{ignoreCase:true});
let changes=0;
for(const [request,text] of Object.entries(texts)){
  const target={actor:"speaker",release:"v2",request,run:request,subject:"light-intent"};
  let calls=0;
  const host={readRequest:()=>({...target,text}),readSelections:()=>[],decide:id=>{calls++;return id;}};
  const d=withRequestedChange(target,whole,host);
  if(request==="4287"){
    assert.equal(text,"light up");assert.equal(original[request][0],"on");
    assert.equal(calls,0);assert.deepEqual(d.candidates,["brightness","on"]);
    for(const change of d.candidates){
      const resolved=withRequestedChange(target,whole,{...host,readSelections:()=>[{...target,text,change}]});
      assert.equal(resolved.result,change);
    }
    changes++;
  }else assert.equal(d.status==="bound"?d.change:null,original[request][0]);
}
assert.equal(changes,1);
console.log("Fitted replay across all 118 cases: the wrong power-on now asks brightness or power; the other 117 direct routing outcomes are preserved.");
