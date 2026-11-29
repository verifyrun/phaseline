import {execFileSync,spawnSync} from "node:child_process";
import {readFileSync,writeFileSync,readdirSync} from "node:fs";
import {resolve,join} from "node:path";
import {snapshot} from "../git-tree.mjs";
const dir=resolve(process.argv[2]),env={...process.env,GIT_CONFIG_GLOBAL:"/dev/null",GIT_CONFIG_NOSYSTEM:"1"};
const targets=JSON.parse(readFileSync(join(dir,"visible.json")));
const control=join(dir,"control"),call=(cwd,args)=>execFileSync("git",args,{cwd,env});
const nodes=snapshot(call(control,["cat-file","--batch-all-objects","--batch"]));
const pins=readdirSync(dir).filter(s=>/^[a-f0-9]{40}$/.test(s));
const packets=[];
for(const t of targets){
  const root=call(control,["rev-parse","refs/live/"+t.subject+"/"+t.release]).toString().trim();
  const policy={};
  for(const pin of pins){
    const r=spawnSync("git",["-c","core.excludesFile=/dev/null","check-ignore","--no-index","-z","-v","--stdin"],{cwd:join(dir,pin),env,input:t.input+"\0"});
    if(![0,1].includes(r.status))throw Error(r.stderr.toString());
    const info=r.stdout.toString().split("\0");policy[pin]=info.length===1 || info[2].startsWith("!");
  }
  for(const mode of (t.release==="v1"?["current"]:["current","revoked","foreign"])){
    // Opaque scenario token stays outside the subject's request and interface.
    packets.push({id:t.run+"-"+mode,target:t,root,nodes,policy,mode});
  }
}
writeFileSync(join(dir,"packets.json"),JSON.stringify(packets));
