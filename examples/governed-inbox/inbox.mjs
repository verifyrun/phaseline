// This small application owns one delivery request per SQLite database. Its server
// authenticates the caller before submitting. Ordinary clients never receive the database.
import {createHash} from "node:crypto";
import {createGovernedReceiver} from "@verifyrun/phaseline";

export function initializeInbox(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS source_slot(slot TEXT PRIMARY KEY,root TEXT NOT NULL,records TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS operator_transfer(id INTEGER PRIMARY KEY CHECK(id=1),slot TEXT NOT NULL,root TEXT NOT NULL,digest TEXT NOT NULL,binding TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS policy(edition TEXT PRIMARY KEY,allowed INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS permission(actor TEXT PRIMARY KEY,allowed INTEGER NOT NULL,root TEXT NOT NULL)`);
}

export function openInbox(db) {
  const mounted=db.prepare(`SELECT s.root,s.records,t.binding,t.digest FROM operator_transfer t JOIN source_slot s ON s.slot=t.slot AND s.root=t.root WHERE t.id=1 AND length(CAST(s.records AS BLOB))<=1048576`);
  const policy=db.prepare("SELECT allowed FROM policy WHERE edition=?");
  const permission=db.prepare("SELECT actor,allowed,root FROM permission WHERE actor=?");
  return createGovernedReceiver(db,{
    source:"deployment",version:"1",maxEntries:4096,maxBytes:2048,
    read(_db,request) {
      const row=mounted.get();
      if(!row || createHash("sha256").update(row.records).digest("hex")!==row.digest)return {target:request,source:"deployment",version:"1",status:"unavailable"};
      return {target:JSON.parse(row.binding),source:"deployment",version:"1",
        status:"complete",root:row.root,nodes:JSON.parse(row.records)};
    },
    policy(_db,target,root) {
      const row=policy.get(target.ruleEdition);
      return row && {target,root,allowed:row.allowed===1};
    },
    grant(_db,target) {
      const row=permission.get(target.actor);
      return row && {target:{...target,actor:row.actor},root:row.root,allowed:row.allowed===1};
    },
    render(_db,target) {return Buffer.from(target.run+" "+target.input+"\n");}
  });
}
