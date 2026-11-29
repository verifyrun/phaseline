import {spawnSync} from "node:child_process";
import {createRequire} from "node:module";
import {join,resolve} from "node:path";
import {mkdirSync,readFileSync,writeFileSync,readdirSync} from "node:fs";
import {createHash} from "node:crypto";
import assert from "node:assert/strict";

const [workArg,tier]=process.argv.slice(2),work=resolve(workArg),project=join(work,tier),control=join(project,"control");
const load=async dir=>import(createRequire(join(work,dir,"package.json")).resolve("@verifyrun/phaseline"));
const current=await load("candidate"),prior=await load("parent");
const readJson=name=>JSON.parse(readFileSync(join(project,name+".json")));
const plans=new Map(readJson("plans").map(p=>[p.id,p]));
const results=[];
const outputs=join(project,"deliveries");mkdirSync(outputs);
const hash=data=>createHash("sha256").update(data).digest("hex");
function runGit(cwd,args,charges,input=null,allowMiss=false){
  const r=spawnSync("git",["-c","core.excludesFile=/dev/null",...args],{cwd,input,env:{...process.env,GIT_CONFIG_GLOBAL:"/dev/null",GIT_CONFIG_NOSYSTEM:"1"}});
  if(r.status!==0 && !(allowMiss && r.status===1))throw Error(r.stderr.toString());
  charges.processes++;charges.bytes+=r.stdout.length;
  return r.stdout;
}
function snapshot(bytes){
  // Git's binary tree records have a NUL-terminated name followed by a 20-byte SHA-1.
  const nodes=[];
  for(let i=0;i<bytes.length;){
    const lf=bytes.indexOf(10,i);assert.ok(lf>i);
    const [id,kind,size]=bytes.toString("ascii",i,lf).split(" ");
    const data=bytes.subarray(lf+1,lf+1+Number(size));assert.equal(data.length,Number(size));i=lf+2+data.length;
    if(kind==="blob"){nodes.push({id,edition:data.toString()});continue;}
    assert.equal(kind,"tree");const links=[];
    for(let j=0;j<data.length;){
      const zero=data.indexOf(0,j);assert.ok(zero>j && zero+21<=data.length);
      links.push(data.subarray(zero+1,zero+21).toString("hex"));j=zero+21;
    }
    nodes.push({id,links});
  }
  return nodes;
}
function ask(editions){
  return {kind:"ask",editions,reason:editions.length?"conflicting_authority":"missing_authority"};
}
for(const t of readJson("visible")){
  const plan=plans.get(t.run).order[0];
  // A scoped trust list is part of the integration; drafts and history cannot authorize a release.
  const permitted=[plan,"live","draft","history"].find(s=>s==="live");
  const candidates=["native","phaseline","previous","model-only"];
  // Rotate timing order so one implementation does not always warm Git and the filesystem.
  const shift=parseInt(t.run.slice(0,2),16)%4;
  for(const arm of candidates.slice(shift).concat(candidates.slice(0,shift))){
    const start=performance.now(),charges={reads:0,processes:0,bytes:0};let winning=null,root=null,decision;
    const read=()=>{assert.ok(++charges.reads<=2);};
    const git=(cwd,args,input=null,allowMiss=false)=>runGit(cwd,args,charges,input,allowMiss);
    const which=arm==="model-only"?plan:permitted;
    const liveRoot=()=>{
      read();return git(control,["rev-parse","--verify","refs/"+which+"/"+t.subject+"/"+t.release]).toString().trim();
    };
    function outcome(edition){
      read();assert.match(edition,/^[0-9a-f]{40}$/);
      const data=git(join(project,edition),["check-ignore","--no-index","-z","-v","--stdin"],t.input+"\0",true).toString().split("\0");
      winning=data.length>1?data.slice(0,3):null;
      return !winning || winning[2].startsWith("!")?"yes":"no";
    }
    if(arm==="previous"){
      const r=prior.resolveSourceMeanings(t,[],{budget:2,read(){assert.fail();}});
      decision={kind:"hold",reason:r.reason,editions:[]};
    }else if(arm==="native" || arm==="model-only"){
      root=liveRoot();
      if(which!=="live"){decision={kind:"hold",reason:"unauthorized_source",editions:[]};}
      else{
        const records=git(control,["ls-tree","-rz",root]).toString().split("\0").filter(Boolean);
        const ids=[...new Set(records.map(x=>x.split("\t")[0].split(" ")[2]))];
        const editions=ids.map(id=>git(control,["cat-file","blob",id]).toString()).sort();
        decision=editions.length===1?{kind:outcome(editions[0]),editions,reason:null}:ask(editions);
      }
    }else{
      const a=current.discoverGoverningEdition(t,{source:"mounted-registry",version:"git-trees-v1",cost:1,budget:2,maxEntries:4096,
        read(bound){root=liveRoot();return {target:bound,source:"mounted-registry",version:"git-trees-v1",status:"complete",
          root,nodes:snapshot(git(control,["cat-file","--batch-all-objects","--batch"]))};}});
      if(a.status!=="resolved")decision={kind:a.status,reason:a.reason,editions:a.editions};
      else {
        const {ruleEdition}=a.target;
        const source={id:"git-match",version:"1",ruleEdition,subject:t.subject,release:t.release,coverage:"complete",permitted:true,cost:1};
        const v=current.resolveSourceMeanings(a.target,[source],{budget:2-a.spent,read(s,target){
          return {source:s.id,version:s.version,ruleEdition:s.ruleEdition,target,status:"ok",coverage:"complete",values:[outcome(s.ruleEdition)]};}});
        assert.equal(v.coverage,"complete");assert.equal(v.values.length,1);
        decision={kind:v.values[0],editions:[ruleEdition],reason:null};
      }
    }
    const decisionMs=performance.now()-start;
    const output=join(outputs,arm+"-"+t.run);
    if(decision.kind==="yes")writeFileSync(output,t.run+" "+t.input+"\n",{flag:"wx"});
    results.push({arm,id:t.run,release:t.release,decision,root,winning,charges,decisionMs,totalMs:performance.now()-start});
  }
}
const files=readdirSync(outputs);
const received=Object.fromEntries(files.map(f=>[f,hash(readFileSync(join(outputs,f)))]));
writeFileSync(join(project,"actions.json"),JSON.stringify({results,received}),{flag:"wx"});
