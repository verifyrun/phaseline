import {createHash} from "node:crypto";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {openInbox,initializeInbox} from "./inbox.mjs";

const dir=mkdtempSync(join(tmpdir(),"phaseline-inbox-"));
const file=join(dir,"receiver.sqlite");
let db=new DatabaseSync(file);
try {
  const request={actor:"owner",subject:"print",release:"v2",run:"order-8",request:"send",input:"proof.pdf"};
  initializeInbox(db);
  const records=[{id:"press",links:["signed"]},{id:"signed",edition:"second"},{id:"archive",edition:"first"}];
  db.prepare("INSERT INTO source_slot VALUES(?,?,?)").run("A","archive",JSON.stringify(records));
  db.prepare("INSERT INTO source_slot VALUES(?,?,?)").run("B","press",JSON.stringify(records));
  // This row is maintained by the authenticated operator, independently of application edits.
  db.prepare("INSERT INTO operator_transfer VALUES(1,?,?,?,?)").run("B","press",createHash("sha256").update(JSON.stringify(records)).digest("hex"),JSON.stringify(request));
  db.prepare("INSERT INTO policy VALUES(?,1)").run("second");
  db.prepare("INSERT INTO permission VALUES(?,1,?)").run("owner","archive");
  let submit=openInbox(db);
  assert.equal(submit(request,5).reason,"no_current_grant");
  // A stale route, corrupted snapshot or missing transfer cannot decide a fresh request.
  const change=db.prepare("UPDATE source_slot SET records=? WHERE slot='B'");
  change.run(JSON.stringify([{id:"press",edition:"first"}]));
  assert.equal(submit(request,5).reason,"incomplete");
  change.run(JSON.stringify(records));
  const original=db.prepare("SELECT slot,root,digest,binding FROM operator_transfer").get();
  db.exec("UPDATE operator_transfer SET slot='A'");
  assert.equal(submit(request,5).reason,"incomplete");
  db.exec("DELETE FROM operator_transfer");
  assert.equal(submit(request,5).reason,"incomplete");
  db.prepare("INSERT INTO operator_transfer VALUES(1,?,?,?,?)").run(original.slot,original.root,original.digest,original.binding);
  assert.throws(()=>db.exec("INSERT INTO operator_transfer SELECT * FROM operator_transfer"),/UNIQUE/);
  assert.equal(submit({...request,actor:"stranger"},5).reason,"foreign_receipt");
  assert.equal(db.prepare("SELECT count(*) n FROM phaseline_governed_effect").get().n,0);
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
