import {readFileSync,writeFileSync} from "node:fs";
import {createRequire} from "node:module";
import {join,resolve} from "node:path";
import assert from "node:assert/strict";
const [work,ed,tier]=process.argv.slice(2);
assert.equal(process.env.TZ,"UTC");
const require=createRequire(join(resolve(work),ed,"package.json"));
const chrono=require("chrono-node");
const version=JSON.parse(readFileSync(join(work,ed,"node_modules/chrono-node/package.json"))).version;
assert.equal(version,{v1:"2.10.2",v2:"2.10.3"}[ed]);
const rows=JSON.parse(readFileSync(join(work,tier+"-visible.json")));
const out=rows.map(row=>{
  const t=process.hrtime.bigint(), tokens=chrono.parse(row.text,new Date(row.anchor+"Z"));
  const p=tokens.length===1?tokens[0]:null;
  const dates=p && !p.end && p.index===0 && p.text===row.text?[p.start.date().toISOString().slice(0,10)]:[];
  return {...row,ed,source:"calendar",version,dates,ns:Number(process.hrtime.bigint()-t)};
});
writeFileSync(join(work,tier+"-"+ed+"-calendar.json"),JSON.stringify(out),{flag:"wx"});
