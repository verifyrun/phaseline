import assert from "node:assert/strict";
import {compileRequestForms,withRequestedChange} from "./index.mjs";
const target={run:"5",release:"v2",subject:"room",actor:"editor",request:"q"};
const raw={on:[{words:[["turn","switch"],["","the"],["lamp","light"],["on"]]}],
  off:["off",{words:[["turn","switch"],["","the"],["lamp","light"],["off"]]}]};
const forms=compileRequestForms(raw,{ignoreCase:true});
const test=(text,selection,book=forms)=>withRequestedChange(target,book,{
  readRequest:()=>({...target,text}),readSelections:()=>selection===undefined?[]:[{...target,text,change:selection}],
  decide:id=>id});
assert.equal(test("Switch the lamp On").result,"on");
assert.equal(test("turn light off").result,"off");
for(const text of ["don't turn light on","turn lights on","turn lamp on and off","turn lamp on?","turn lampon","switch the lamp on except here"])assert.equal(test(text).status,"ask");
assert.equal(test("Turn lamp on","off").status,"ask");
assert.equal(test("off").basis,"registered_text");
const ambiguous=compileRequestForms({a:[{words:[["one","two"]]}],b:["one"]});
assert.equal(test("one",undefined,ambiguous).reason,"ambiguous_text");
assert.equal(test("one","b",ambiguous).change,"b");
assert.equal(test("off",null).status,"ask");
raw.on[0].words[0][0]="remove";
assert.equal(test("remove lamp on").status,"ask");
assert.equal(test("turn lamp on").result,"on");
assert.throws(()=>compileRequestForms({a:[{words:[[""]]}]}));

assert.equal(test("OFF").basis,"registered_text");
assert.throws(()=>compileRequestForms({off:["OFF"],other:["off"]},{ignoreCase:true}));
// Two upstream communities used the same complete words for distinct changes.
const competing=compileRequestForms({power:[{words:[["light","switch"],["up"]]}],brightness:["light up"]});
const question=test("light up",undefined,competing);
assert.deepEqual(question.candidates,["brightness","power"]);
question.candidates.pop();
assert.deepEqual(test("light up",undefined,competing).candidates,["brightness","power"]);
assert.equal(test("light up","brightness",competing).result,"brightness");

// Differential check against literal expansion, including overlapping/multi-word options.
const options=[["a"],["","a"],["a b","b"],["b","a"],["","b a"]];
let replayed=0;
for(const first of options)for(const middle of options)for(const last of [["b"],["a b"]]){
  const groups=[first,middle,last], exact=new Set([""]);
  let language=exact;
  for(const group of groups) language=new Set([...language].flatMap(prefix=>group.map(word=>[prefix,word].filter(Boolean).join(" "))));
  const catalog=compileRequestForms({edit:[{words:groups}]});
  for(const input of new Set([...language,"a","a b","b a","a a a a","a b b b",...[...language].map(s=>s+" except here")])){
    assert.equal(test(input,undefined,catalog).status==="bound",language.has(input));
    replayed++;
  }
}
assert.ok(replayed>400);
