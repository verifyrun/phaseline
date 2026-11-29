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

// A competing writer cannot revoke a grant between the check and the SQLite commit.
const {mkdtempSync,rmSync}=await import("node:fs");
const {tmpdir}=await import("node:os");
const {join}=await import("node:path");
const folder=mkdtempSync(join(tmpdir(),"governed-race-"));
const one=new DatabaseSync(join(folder,"receiver.sqlite")),two=new DatabaseSync(join(folder,"receiver.sqlite"));
try {
  one.exec("CREATE TABLE grants(allowed INTEGER); INSERT INTO grants VALUES(1)");
  two.exec("PRAGMA busy_timeout=0");
  const decision=createGovernedReceiver(one,{source:"mount",version:"1",maxEntries:2,maxBytes:8,
    read:(_,target)=>({target,source:"mount",version:"1",status:"complete",root:"r",nodes:[{id:"r",edition:"A"}]}),
    policy:(_,target,root)=>({target,root,allowed:true}),
    grant:(connection,target,root)=>({target,root,allowed:connection.prepare("SELECT allowed FROM grants").get().allowed===1}),
    render:()=>{assert.throws(()=>two.exec("UPDATE grants SET allowed=0"),/locked|busy/i);return Buffer.from("one");}});
  assert.equal(decision(request,5).status,"applied");
  two.exec("UPDATE grants SET allowed=0");
  assert.equal(decision({...request,run:"2"},5).reason,"no_current_grant");
  assert.equal(decision(request,1).status,"recorded");
  assert.equal(two.prepare("SELECT COUNT(*) AS n FROM phaseline_governed_effect").get().n,1);
} finally {two.close();one.close();rmSync(folder,{recursive:true,force:true});}
