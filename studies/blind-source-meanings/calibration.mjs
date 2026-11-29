import {createRequire} from "node:module";
import {join,resolve} from "node:path";
import {readFileSync,writeFileSync} from "node:fs";
import assert from "node:assert/strict";
const [work]=process.argv.slice(2);
assert.equal(process.env.TZ,"UTC");
const require=createRequire(join(resolve(work),"calibration/package.json"));
const {recognizeDateTime}=require("@microsoft/recognizers-text-date-time");
const rows=[];
for(const tier of ["first","extra-first","extra-follow"]){
  const cases=JSON.parse(readFileSync(join(work,tier+"-visible.json")));
  for(const r of cases){
    const start=process.hrtime.bigint();
    const hits=recognizeDateTime(r.text,"en-us",0,new Date(r.anchor+"Z"),false);
    const values=hits.length===1 && hits[0].text.toLowerCase()===r.text.toLowerCase()?hits[0].resolution?.values:[];
    const dates=values?.length && values.every(v=>v.type==="date" && /^\d{4}-\d{2}-\d{2}$/.test(v.value))?
      [...new Set(values.map(v=>v.value))].sort():null;
    for(const ed of ["v1","v2"]){
      const eligible=dates?.filter(d=>ed==="v1" || d>=r.anchor.slice(0,10));
      const action=!eligible?["hold",[]]:[eligible.length===0?"no":eligible.length===1?"yes":"ask",eligible];
      rows.push({tier,id:r.id,ed,action,ns:Number(process.hrtime.bigint()-start)});
    }
  }
}
writeFileSync(join(work,"calibration.json"),JSON.stringify(rows),{flag:"wx"});
