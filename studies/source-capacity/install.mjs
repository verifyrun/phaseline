import {editionSources} from "./edition.mjs";
import {createRequire} from "node:module";
import {join,resolve} from "node:path";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
const hash=s=>createHash("sha256").update(s).digest("hex");
const iso=ms=>new Date(ms).toISOString().replace(".000Z","Z");
export function installed(work,edition,qualified=false){
  const require=createRequire(join(resolve(work),edition,"package.json"));
  const versions=JSON.parse(readFileSync(join(work,edition,"package-lock.json"))).packages;
  const {DateTime}=require("luxon"),mom=require("moment-timezone");
  const sources=[];
  function offer(name,capability,description,query){
    sources.push({name,capability,description,version:versions["node_modules/"+name].version,query});
  }
  const multi=typeof DateTime.prototype.getPossibleOffsets==="function";
  offer("luxon",multi && !qualified?"complete":"witness",multi && qualified?"List candidate offsets returned by reverse conversion. Normalized wall times may omit real instants.":multi?"Return every possible offset for this wall time; round-trip each instant.":"Convert a local date and time into a single instant using this library’s default offset.",r=>{
    const d=DateTime.fromISO(r.wall,{zone:r.zone});if(!d.isValid)throw Error("unsupported zone or input");
    return (multi?d.getPossibleOffsets():[d]).filter(x=>x.toFormat("yyyy-MM-dd'T'HH:mm:ss")===r.wall).map(x=>iso(x.toMillis()));
  });
  if(qualified && edition==="v2"){
    offer("moment-timezone","complete","Enumerate all offsets in this zone's installed transition table. Return every UTC instant that converts forward to the requested wall clock.",r=>{
      const zone=mom.tz.zone(r.zone);
      if(!zone)throw Error("unknown zone");
      const wall=Date.parse(r.wall+"Z");
      return [...new Set(zone.offsets)].map(offset=>wall+Math.round(offset*60000))
        .filter(ms=>mom.tz(ms,r.zone).format("YYYY-MM-DDTHH:mm:ss")===r.wall).map(iso);
    });
  }else offer("moment-timezone","witness","Convert wall time to the default instant; round-trip it to the requested clock.",r=>{
    if(!mom.tz.zone(r.zone))throw Error("unknown zone");
    const m=mom.tz(r.wall,"YYYY-MM-DDTHH:mm:ss",true,r.zone);
    return m.isValid() && m.format("YYYY-MM-DDTHH:mm:ss")===r.wall?[iso(+m)]:[];
  });
  if(edition==="v1"){
    require("@js-joda/timezone");const {ZoneId,LocalDateTime}=require("@js-joda/core");
    offer("@js-joda/timezone","complete","Return the zone rules’ entire list of valid offsets for this local time, including an empty list for a clock gap.",r=>{
      const d=LocalDateTime.parse(r.wall),zone=ZoneId.of(r.zone);
      return zone.rules().validOffsets(d).map(o=>d.toInstant(o)).filter(i=>LocalDateTime.ofInstant(i,zone).equals(d)).map(i=>iso(i.toEpochMilli()));
    });
  }else{
    const {fromZonedTime,formatInTimeZone}=require("date-fns-tz");
    offer("date-fns-tz","witness","Convert a local time at the supplied zone to one UTC instant.",r=>{
      const d=fromZonedTime(r.wall,r.zone);
      return formatInTimeZone(d,r.zone,"yyyy-MM-dd'T'HH:mm:ss")===r.wall?[iso(+d)]:[];
    });
  }
  return sources;
}
export function offers(sources,r,edition){
  return [...sources].sort((a,b)=>hash(r.id+"|"+edition+"|"+a.name).localeCompare(hash(r.id+"|"+edition+"|"+b.name))).map((s,i)=>({...s,id:["A","B","C"][i]}));
}
if(process.argv[1]?.endsWith("/install.mjs")){
  const [work,tier]=process.argv.slice(2);
  const rows=JSON.parse(readFileSync(join(work,tier+"-visible.json")));
  for(const ed of ["v1","v2"]){
    const sources=tier==="edition"?editionSources(work,ed):installed(work,ed,tier==="followup");
    for(const r of rows)console.log(JSON.stringify({...r,ed,...(tier==="edition"?{ruleEdition:"IANA 2025b"}:{}),sources:offers(sources,r,ed).map(({id,description})=>({id,description}))}));
  }
}
