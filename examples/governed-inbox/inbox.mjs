// This small application owns one delivery request per SQLite database. Its server
// authenticates the caller before submitting. Ordinary clients never receive the database.
import {createGovernedReceiver} from "@verifyrun/phaseline";

export function openInbox(db) {
  const mounted=db.prepare("SELECT root,records,binding FROM mount");
  const policy=db.prepare("SELECT allowed FROM policy WHERE edition=?");
  const permission=db.prepare("SELECT actor,allowed,root FROM permission");
  return createGovernedReceiver(db,{
    source:"deployment",version:"1",maxEntries:4096,maxBytes:2048,
    read(_db,request) {
      const row=mounted.get();
      if(!row)return null;
      return {target:JSON.parse(row.binding),source:"deployment",version:"1",
        status:"complete",root:row.root,nodes:JSON.parse(row.records)};
    },
    policy(_db,target,root) {
      const row=policy.get(target.ruleEdition);
      return row && {target,root,allowed:row.allowed===1};
    },
    grant(_db,target) {
      const row=permission.get();
      return row && {target:{...target,actor:row.actor},root:row.root,allowed:row.allowed===1};
    },
    render(_db,target) {return Buffer.from(target.run+" "+target.input+"\n");}
  });
}
