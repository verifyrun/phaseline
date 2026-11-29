import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {openInbox} from "./inbox.mjs";

const dir=mkdtempSync(join(tmpdir(),"phaseline-inbox-"));
const file=join(dir,"receiver.sqlite");
let db=new DatabaseSync(file);
try {
  const request={actor:"owner",subject:"print",release:"v2",run:"order-8",request:"send",input:"proof.pdf"};
  db.exec("CREATE TABLE mount(root,records,binding); CREATE TABLE policy(edition PRIMARY KEY,allowed); CREATE TABLE permission(actor,allowed,root)");
  const records=[{id:"press",links:["signed"]},{id:"signed",edition:"second"},{id:"archive",edition:"first"}];
  db.prepare("INSERT INTO mount VALUES(?,?,?)").run("press",JSON.stringify(records),JSON.stringify(request));
  db.prepare("INSERT INTO policy VALUES(?,1)").run("second");
  db.prepare("INSERT INTO permission VALUES(?,1,?)").run("owner","archive");
  let submit=openInbox(db);
  assert.equal(submit(request,5).reason,"no_current_grant");
  // Only the trusted operator can update this row.
  db.prepare("UPDATE permission SET root=?").run("press");
  const receipt=submit(request,5);
  assert.equal(receipt.status,"applied");
  db.close();db=new DatabaseSync(file);
  submit=openInbox(db);
  const retry=submit(request,1);
  assert.equal(retry.status,"recorded");
  assert.equal(retry.digest,receipt.digest);
  const saved=db.prepare("SELECT edition,payload FROM phaseline_governed_effect").all();
  assert.equal(saved.length,1);
  assert.equal(saved[0].edition,"second");
  assert.equal(Buffer.from(saved[0].payload).toString(),"order-8 proof.pdf\n");
  console.log("Held an outdated grant, wrote the authorized edition, then recovered one receipt after restart.");
} finally {db.close();rmSync(dir,{recursive:true,force:true});}
