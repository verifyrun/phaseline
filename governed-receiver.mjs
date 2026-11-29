// Local SQLite delivery. All source callbacks are trusted, synchronous reads in the same
// transaction and must have no external effects. Clients receive only the returned function.
import {createHash} from "node:crypto";
import {transaction} from "./review-journal.mjs";
import {discoverGoverningEdition} from "./governing-edition.mjs";

const keys=["run","request","subject","actor","release","input"];
const named=v=>typeof v==="string" && v.trim().length>0;
const positive=v=>Number.isSafeInteger(v) && v>0;
export function createGovernedReceiver(db, host) {
  if (!host || !named(host.source) || !named(host.version) || !positive(host.maxEntries) ||
      !positive(host.maxBytes) || !["read","policy","grant","render"].every(k=>typeof host[k]==="function"))
    throw new TypeError("Supply the receiver's authority, policy, grant and byte readers.");
  const {source,version,maxEntries,maxBytes,read,policy,grant,render}=host;
  db.exec("CREATE TABLE IF NOT EXISTS phaseline_governed_effect (subject TEXT NOT NULL, run TEXT NOT NULL, request_binding TEXT NOT NULL, edition TEXT NOT NULL, root TEXT NOT NULL, payload BLOB NOT NULL, digest TEXT NOT NULL, PRIMARY KEY(subject,run))");
  const prior=db.prepare("SELECT request_binding,edition,root,digest FROM phaseline_governed_effect WHERE subject=? AND run=?");
  const save=db.prepare("INSERT INTO phaseline_governed_effect(subject,run,request_binding,edition,root,payload,digest) VALUES(?,?,?,?,?,?,?)");
  return function submit(request,budget) {
    if (!request || !keys.every(k=>named(request[k])) || !Number.isSafeInteger(budget) || budget<0)
      throw new TypeError("Invalid delivery request or budget.");
    const bound=Object.freeze(Object.fromEntries(keys.map(k=>[k,request[k]])));
    const binding=JSON.stringify(bound);
    let spent=0;
    const pay=()=>spent<budget && (++spent>0);
    const stop=(reason,editions=[])=>({status:"hold",reason,editions,spent});
    return transaction(db,()=>{
      if(!pay())return stop("budget");
      const saved=prior.get(bound.subject,bound.run);
      if(saved){
        if(saved.request_binding!==binding)return stop("attempt_reused");
        return {status:"recorded",editions:[saved.edition],root:saved.root,digest:saved.digest,spent};
      }
      const found=discoverGoverningEdition(bound,{source,version,maxEntries,budget:budget-spent,cost:1,read:t=>read(db,t)});
      spent+=found.spent;
      if(found.status!=="resolved")return {...found,spent};
      const target=Object.freeze(found.target), root=found.root, editions=[target.ruleEdition];
      const matches=r=>r?.root===root && r.target?.ruleEdition===target.ruleEdition && keys.every(k=>r.target?.[k]===target[k]);
      if(!pay())return stop("budget",editions);
      const decision=policy(db,target,root);
      if(!matches(decision) || typeof decision.allowed!=="boolean")return stop("unbound_policy",editions);
      if(!decision.allowed)return {status:"declined",editions,spent};
      if(!pay())return stop("budget",editions);
      const permission=grant(db,target,root);
      if(!matches(permission) || permission.allowed!==true)return stop("no_current_grant",editions);
      if(!pay())return stop("budget",editions);
      const bytes=render(db,target,root);
      if(!(bytes instanceof Uint8Array) || bytes.byteLength>maxBytes)return stop("invalid_payload",editions);
      const digest=createHash("sha256").update(bytes).digest("hex");
      save.run(bound.subject,bound.run,binding,target.ruleEdition,root,bytes,digest);
      return {status:"applied",editions,root,digest,spent};
    });
  };
}
