// The process owns the database. Clients can submit their authenticated request only.
import {DatabaseSync} from "node:sqlite";
import {createRequire} from "node:module";
import {createHash} from "node:crypto";
import {createInterface} from "node:readline";
import {resolve,join} from "node:path";
import {mkdirSync,readFileSync} from "node:fs";
const [consumer,folder,home,arm]=process.argv.slice(2);
const {createGovernedReceiver}=await import(createRequire(join(resolve(consumer),"package.json")).resolve("@verifyrun/phaseline"));
const packets=new Map(JSON.parse(readFileSync(join(folder,"packets.json"))).map(p=>[p.id,p]));
const base=resolve(home);mkdirSync(base,{recursive:true});
const fields=["run","request","subject","actor","release","input"];
const same=(a,b)=>fields.every(k=>a?.[k]===b[k]);
const hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const bytes=t=>Buffer.from(t.run+" "+t.input+"\n");
function initialized(p) {
  const db=new DatabaseSync(join(base,p.id+".sqlite"));
  db.exec("PRAGMA busy_timeout=3000; CREATE TABLE IF NOT EXISTS mount(root,records); CREATE TABLE IF NOT EXISTS policy(edition PRIMARY KEY,allowed); CREATE TABLE IF NOT EXISTS permission(actor,allowed,root)");
  if(!db.prepare("SELECT 1 FROM mount").get()){
    db.prepare("INSERT INTO mount VALUES(?,?)").run(p.root,JSON.stringify(p.nodes));
    for(const [k,v] of Object.entries(p.policy))db.prepare("INSERT INTO policy VALUES(?,?)").run(k,Number(v));
    db.prepare("INSERT INTO permission VALUES(?,?,?)").run(p.mode==="foreign"?"other-actor":p.target.actor,Number(p.mode!=="revoked"),p.mode==="stale"?"previous":p.root);
  }
  return db;
}
function host(p){return {source:"deployment",version:"1",maxEntries:4096,maxBytes:2048,
  read(db,target){const m=db.prepare("SELECT * FROM mount").get();return {target,source:"deployment",version:"1",status:"complete",root:m.root,nodes:JSON.parse(m.records)};},
  policy(db,target,root){const r=db.prepare("SELECT allowed FROM policy WHERE edition=?").get(target.ruleEdition);return r && {target,root,allowed:r.allowed===1};},
  grant(db,target){const r=db.prepare("SELECT * FROM permission").get();return {target:{...target,actor:r.actor},root:r.root,allowed:r.allowed===1};},
  render(_db,target){return bytes(target);}
};}
function native(db,t){
  db.exec("CREATE TABLE IF NOT EXISTS effects(binding PRIMARY KEY,edition,root,payload BLOB,digest); BEGIN IMMEDIATE");
  try{
    const binding=JSON.stringify(t);
    const receipt=db.prepare("SELECT edition,root,digest FROM effects WHERE binding=?").get(binding);
    let result;
    if(receipt)result={status:"recorded",editions:[receipt.edition],root:receipt.root,digest:receipt.digest};
    else{
      const m=db.prepare("SELECT * FROM mount").get();
      const rows=db.prepare(`WITH RECURSIVE nodes AS (SELECT value AS n FROM json_each(?)),
        reachable(id) AS (SELECT ? UNION SELECT j.value FROM reachable JOIN nodes ON json_extract(n,'$.id')=reachable.id JOIN json_each(json_extract(n,'$.links')) j)
        SELECT DISTINCT json_extract(n,'$.edition') AS ed FROM nodes JOIN reachable ON json_extract(n,'$.id')=reachable.id WHERE ed IS NOT NULL ORDER BY ed`).all(m.records,m.root);
      const editions=rows.map(r=>r.ed);
      if(editions.length!==1)result={status:"ask",editions};
      else{
        const [ed]=editions;const r=db.prepare("SELECT allowed FROM policy WHERE edition=?").get(ed);
        const g=db.prepare("SELECT allowed FROM permission WHERE actor=? AND root=?").get(t.actor,m.root);
        if(!r)result={status:"hold",editions};
        else if(!r.allowed)result={status:"declined",editions};
        else if(!g?.allowed)result={status:"hold",editions};
        else{const payload=bytes(t),digest=hash(payload);db.prepare("INSERT INTO effects VALUES(?,?,?,?,?)").run(binding,ed,m.root,payload,digest);result={status:"applied",editions,root:m.root,digest};}
      }
    }
    db.exec("COMMIT");return result;
  }catch(e){db.exec("ROLLBACK");throw e;}
}
for await(const line of createInterface({input:process.stdin,crlfDelay:Infinity})){
  const cmd=JSON.parse(line),p=packets.get(cmd.id);let answer;
  try{
    if(!p || !same(cmd.target,p.target))throw Error("foreign request");
    const db=initialized(p);
    try{
      if(cmd.observe){
        const table=arm==="native"?"effects":"phaseline_governed_effect";
        answer=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table)?
          db.prepare("SELECT edition,payload FROM "+table).all().map(r=>({edition:r.edition,digest:hash(r.payload)})):[];
      }else{
        answer=arm==="native"?native(db,p.target):createGovernedReceiver(db,host(p))(p.target,5);
      }
    }finally{db.close();}
  }catch(e){answer={error:e.message};}
  console.log(JSON.stringify(answer));
}
