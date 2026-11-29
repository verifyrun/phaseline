import assert from "node:assert/strict";
import {generateKeyPairSync,sign,verify} from "node:crypto";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {createRequire} from "node:module";
import {DatabaseSync} from "node:sqlite";

// The application authenticates the original request, then checks the current grant
// in the transaction that performs the edit. Only the enrolled public key reaches the child.
const [consumer,mode,path,input]=process.argv.slice(2);
const local=createRequire(join(resolve(consumer),"package.json"));
const {compileRequestForms,withRequestedChange}=await import(local.resolve("@verifyrun/phaseline"));
const location=Object.freeze({kitchen:"on.fan.kitchen",hall:"off.light.hall"});
function commit(db,packet){
  const {body,signature}=packet;
  const r=JSON.parse(body);
  const actor=db.prepare("SELECT publicKey FROM actors WHERE name=?").get(r.actor);
  if(!actor||!verify(null,Buffer.from(body),actor.publicKey,Buffer.from(signature,"base64")))return "bad signature";
  const current=db.prepare("SELECT body FROM requests WHERE requestId=?").get(r.request);
  if(!current||current.body!==body)return "superseded request";
  const edition=db.prepare("SELECT edition FROM project WHERE subject=?").get(r.subject);
  if(edition?.edition!==r.release)return "stale edition";
  const deliveryKey=JSON.stringify([r.subject,r.actor,r.release,r.request,r.run]);
  const receipt=db.prepare("SELECT body FROM journal WHERE deliveryKey=?").get(deliveryKey);
  if(receipt)return receipt.body===body?"already applied":"conflicting retry";
  const catalog=compileRequestForms({[location.kitchen]:[{words:[["turn","switch"],["the kitchen fans"],["on"]]}],
    [location.hall]:["Turn off the hall light."]},{ignoreCase:true});
  const {text,selection,...target}=r;
  const result=withRequestedChange(target,catalog,{
    readRequest:()=>r,readSelections:()=>selection?[{...r,change:selection}]:[],
    decide:change=>{
      const grant=db.prepare("SELECT cleared FROM grants WHERE actor=? AND subject=? AND changeId=?").get(r.actor,r.subject,change);
      if(!grant || (r.release==="v2" && change===location.kitchen && !grant.cleared))return "denied";
      db.prepare("INSERT INTO journal VALUES (?,?,?,?,?)").run(deliveryKey,body,r.request,r.release,change);
      return "applied";
    }
  });
  return result.status==="bound"?result.result:"ask";
}
if(mode==="apply"){
  const db=new DatabaseSync(path);
  db.exec("BEGIN IMMEDIATE");
  try{const answer=commit(db,JSON.parse(input));db.exec("COMMIT");console.log(answer);}
  catch(error){db.exec("ROLLBACK");throw error;}finally{db.close();}
}else{
  const directory=mkdtempSync(join(tmpdir(),"phaseline-room-"));
  const path=join(directory,"rooms.sqlite");const db=new DatabaseSync(path);
  try{
    db.exec("CREATE TABLE actors(name PRIMARY KEY,publicKey NOT NULL); CREATE TABLE project(subject PRIMARY KEY,edition NOT NULL); CREATE TABLE requests(requestId PRIMARY KEY,body NOT NULL); CREATE TABLE grants(actor,subject,changeId,cleared,PRIMARY KEY(actor,subject,changeId)); CREATE TABLE journal(deliveryKey PRIMARY KEY,body NOT NULL,requestId,edition,changeId);");
    const {publicKey,privateKey}=generateKeyPairSync("ed25519");
    db.prepare("INSERT INTO actors VALUES (?,?)").run("editor",publicKey.export({type:"spki",format:"pem"}));
    db.exec("INSERT INTO project VALUES ('building','v1')");
    const grant=(cleared)=>db.prepare("INSERT OR REPLACE INTO grants VALUES ('editor','building',?,?)").run(location.kitchen,cleared);
    grant(1);
    function make(request,release,text="Switch the kitchen fans on",selection=null){
      const body=JSON.stringify({actor:"editor",request,run:request+"-run",release,subject:"building",text,selection});
      db.prepare("INSERT OR REPLACE INTO requests VALUES (?,?)").run(request,body);
      return {body,signature:sign(null,Buffer.from(body),privateKey).toString("base64")};
    }
    function apply(packet){return execFileSync(process.execPath,["--disable-warning=ExperimentalWarning",fileURLToPath(import.meta.url),consumer,"apply",path,JSON.stringify(packet)],{encoding:"utf8"}).trim();}
    const v1=make("first","v1");
    assert.equal(apply(v1),"applied");assert.equal(apply(v1),"already applied");
    const obsolete=make("old","v1");
    db.exec("UPDATE project SET edition='v2'");
    assert.equal(apply(obsolete),"stale edition");
    const pending=make("release2","v2","Please start the kitchen air circulators",location.kitchen);
    grant(0);assert.equal(apply(pending),"denied");
    db.exec("DELETE FROM grants");assert.equal(apply(pending),"denied");
    grant(1);
    assert.equal(apply({...pending,body:pending.body.replace("kitchen","hall")}),"bad signature");
    const updated=make("release2","v2","Turn off the hall light.");
    assert.equal(apply(pending),"superseded request");assert.equal(apply(updated),"denied");
    const conflict=make("conflict","v2","Switch the kitchen fans on",location.hall);
    assert.equal(apply(conflict),"ask");
    const current=make("new","v2","Please start the kitchen air circulators",location.kitchen);
    assert.equal(apply(current),"applied");assert.equal(apply(current),"already applied");
    const revised=make("first","v2");
    assert.equal(apply(revised),"applied");
    const rewritten=make("first","v2","Turn off the hall light.");
    assert.equal(apply(rewritten),"conflicting retry");
    const observer=new DatabaseSync(path,{readOnly:true});
    try{
      assert.deepEqual(observer.prepare("SELECT requestId,edition,changeId FROM journal ORDER BY requestId,edition").all().map(Object.values),[
        ["first","v1",location.kitchen],["first","v2",location.kitchen],["new","v2",location.kitchen]
      ]);
    }finally{observer.close();}
    console.log("Signed destination: 13 fresh-process attempts, three exact persisted edits, no duplicate on retry.");
  }finally{db.close();rmSync(directory,{recursive:true,force:true});}
}
