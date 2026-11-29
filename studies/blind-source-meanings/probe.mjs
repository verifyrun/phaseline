import {createRequire} from "node:module";
import {join,resolve} from "node:path";
import {createInterface} from "node:readline";
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
const [work,ed]=process.argv.slice(2);
const require=createRequire(join(resolve(work),ed,"package.json"));
const chrono=require("chrono-node");
const version=JSON.parse(readFileSync(join(work,ed,"node_modules/chrono-node/package.json"))).version;
assert.equal(version,{v1:"2.10.2",v2:"2.10.3"}[ed]);
assert.equal(process.env.TZ,"UTC");
for await(const line of createInterface({input:process.stdin})){
  const q=JSON.parse(line);
  const start=process.hrtime.bigint(), matches=chrono.parse(q.text,new Date(q.anchor+"Z"),{forwardDate:q.forward===true});
  const p=matches.length===1?matches[0]:null,ok=p && !p.end && p.index===0 && p.text===q.text;
  const certain={};
  if(ok)for(const part of ["year","month","day","weekday"])if(p.start.isCertain(part))certain[part]=p.start.get(part);
  console.log(JSON.stringify({source:"calendar",dates:ok?[p.start.date().toISOString().slice(0,10)]:[],
    certain,version,forward:q.forward===true,ns:Number(process.hrtime.bigint()-start)}));
}
