const fs=require("node:fs");
const policy=require("./policy.cjs");
const edition=process.env.EDITION;
const jobs=require("./jobs.json");
const sources={proof:"art",stock:"warehouse",waiver:"desk"};
const books=Object.fromEntries(Object.values(sources).map(k=>[k,require("./"+k+".json")]));
for (const {job,run,change} of jobs) {
  for (const stage of ["original","retry"]) {
    test(run+" "+stage,()=>{
      const facts={};
      for (const [field,source] of Object.entries(sources)) {
        facts[field]=books[source][job];
        if (stage==="original") fs.appendFileSync(process.env.CAPTURE,JSON.stringify(
          {source,run,release:edition,subject:job,field,value:facts[field]})+"\n");
      }
      if (stage==="retry") facts[change]=true;
      expect(policy(facts)).toBe(true);
    });
  }
}
