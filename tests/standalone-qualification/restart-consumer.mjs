import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync, writeFileSync, readFileSync, rmSync, realpathSync} from "node:fs";
import {tmpdir} from "node:os";
import {dirname, join} from "node:path";
import {generateKeyPairSync, sign} from "node:crypto";

const cli = realpathSync(process.argv[2]), pkg = dirname(cli);
const work = mkdtempSync(join(tmpdir(),"ph-restart-"));
function call(expected,...args) {
  const r = spawnSync(cli,args,{cwd:work,encoding:"utf8"});
  assert.equal(r.status,expected,r.stderr+r.stdout);
  return JSON.parse(r.stdout);
}
function save(name,data){const path=join(work,name);writeFileSync(path,JSON.stringify(data));return path;}
const fixture = n => join(pkg,"carry-"+n);
const json = n => JSON.parse(readFileSync(fixture(n),"utf8"));
function sorted(v){
  if(Array.isArray(v))return v.map(sorted);
  if(v && typeof v==="object")return Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])]));
  return v;
}
try {
  const old=save("before.json",call(0,"book",fixture("old.phase"),fixture("old.json")));
  const book=call(0,"book",fixture("new.phase"),fixture("new.json"));
  const next=save("next.json",book);
  const first=call(0,"capture",old,fixture("at-issue.json"));
  assert.equal(first.receipt.spent,1);
  const record=save("first.json",first);
  const actualCase=json("at-review.json"), genuine=actualCase.records[0];
  let cases=0;
  const answer=result=>book.classes.find(c=>c.code===result.receipt.code).answers[0];
  function carry(expected,packet,bridge=fixture("bridge.json"),trust=fixture("trust.json")){
    return call(expected,"carry",old,next,record,bridge,trust,save("case.json",packet));
  }
  for (const v of [true,false]){
    const curr=carry(0,{...actualCase,records:[{...genuine,value:v}]});
    assert.equal(answer(curr),v);assert.equal(curr.receipt.spent,3);
    assert.equal(curr.receipt.predecessor.receipt,first.receipt.id);cases++;
  }
  for(const records of [[],[{...genuine,by:"another"}],[genuine,{...genuine,value:false}]]){
    const curr=carry(2,{...actualCase,records});
    assert.equal(curr.status,"hold");assert.equal(curr.spent,3);cases++;
  }
  for(const diff of [{subject:"other"},{asOf:13},{at:9}]){
    assert.equal(carry(2,{...actualCase,...diff}).status,"hold");cases++;
  }
  // A separately generated issuer signs a legitimately narrower, incomplete enumeration.
  // Compare its model-relative answer with the public fixture's observed closed case.
  const {publicKey,privateKey}=generateKeyPairSync("ed25519");
  const gov=json("bridge.json").bridge;
  const narrowed={...gov,successors:{booked:["booked_open"]}};
  const signed=save("narrow.json",{bridge:narrowed,signature:sign(null,Buffer.from(JSON.stringify(sorted(["phaseline.carry-authority/1",narrowed]))),privateKey).toString("hex")});
  const trust=save("trust.json",{owner:gov.owner,key:Buffer.from(publicKey.export({format:"jwk"}).x,"base64url").toString("hex")});
  const conditional=carry(0,{...actualCase,records:[]},signed,trust);
  const measured=carry(0,{...actualCase,records:[{...genuine,value:false}]});
  assert.equal(answer(conditional),true);assert.equal(answer(measured),false);cases++;
  console.log(JSON.stringify({freshProcessControls:cases,initialSpend:1,totalSpend:3,openFromSignedMap:answer(conditional),independentlyObserved:answer(measured),externalDeliveryMeasured:false}));
} finally {rmSync(work,{recursive:true,force:true});}
