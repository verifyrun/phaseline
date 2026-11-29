import {DatabaseSync} from "node:sqlite";
import assert from "node:assert/strict";
import {createGovernedReceiver} from "./index.mjs";
const db=new DatabaseSync(":memory:");
const request={run:"1",request:"x",subject:"s",actor:"owner",release:"v2",input:"document"};
let valid=true, badPolicy=false, badRoot=false, broken=false, renders=0;
const submit=createGovernedReceiver(db,{source:"deploy",version:"1",maxEntries:10,maxBytes:15,
  read:(_,target)=>({source:"deploy",version:"1",target,status:"complete",root:"r",nodes:[{id:"r",edition:"A"}]}),
  policy:(_,target,root)=>({target:badPolicy?{...target,subject:"other"}:target,root,allowed:true}),
  grant:(_,target,root)=>({target,root:badRoot?"stale":root,allowed:valid}),
  render:()=>{renders++;if(broken)throw Error("interrupted");return Buffer.from("one");}});
const size=()=>db.prepare("SELECT COUNT(*) AS n FROM phaseline_governed_effect").get().n;
for(let budget=0;budget<5;budget++){assert.equal(submit(request,budget).status,"hold");assert.equal(size(),0);}
badPolicy=true;assert.equal(submit(request,5).reason,"unbound_policy");badPolicy=false;
badRoot=true;assert.equal(submit(request,5).reason,"no_current_grant");badRoot=false;
valid=false;assert.equal(submit(request,5).reason,"no_current_grant");valid=true;
broken=true;assert.throws(()=>submit(request,5),/interrupted/);assert.equal(size(),0);broken=false;
assert.equal(submit(request,5).status,"applied");assert.equal(size(),1);
valid=false;assert.equal(submit(request,1).status,"recorded");assert.equal(renders,2);
assert.equal(submit({...request,input:"different"},5).reason,"attempt_reused");assert.equal(size(),1);
db.close();
