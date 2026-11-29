import {createRequire} from "node:module";
import {resolve} from "node:path";

export function editionSources(work,edition){
  const era=edition==="v1"?"moment-timezone":"archived-upgrade";
  const reqArchive=createRequire(resolve(work,"archive","package.json"));
  const reqCurrent=createRequire(resolve(work,"v2","package.json"));
  function offer(req,lib,name,enumerate){
    const api=req(lib),version=req(lib+"/package.json").version,ruleEdition="IANA "+api.tz.dataVersion;
    return {name,version,ruleEdition,capability:enumerate?"complete":"witness",
      description:ruleEdition+(enumerate?" | Enumerate every valid UTC instant in this installed transition table.":" | Return one default instant, checked against the requested clock."),
      query(row){
        const z=api.tz.zone(row.zone);
        if(!z)throw Error("unknown zone");
        const wall=Date.parse(row.wall+"Z");
        const offsets=enumerate?[...new Set(z.offsets)]:[z.parse(wall)];
        return offsets.map(v=>wall+Math.round(v*60000)).filter(ms=>ms-Math.round(z.utcOffset(ms)*60000)===wall)
          .map(ms=>new Date(ms).toISOString().replace(".000Z","Z"));
      }};
  }
  return [offer(reqArchive,era,"archived-table-"+era,true),offer(reqCurrent,"moment-timezone","current-table",true),offer(reqArchive,era,"default-"+era,false)];
}
