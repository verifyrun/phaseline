// Only the candidate roots are provided. Keep all six first answers, before running Mocha.
import {inquireDependency} from "@verifyrun/phaseline";
import {readdirSync,writeFileSync} from "node:fs";
import {join} from "node:path";
const [work, destination] = process.argv.slice(2);
const project = join(work,"deadline-service");
const out = {};
for (const name of readdirSync(project).sort()) {
  out[name]={};
  for (const sides of [["one"],["two"],["one","two"]]) {
    const roots=sides.map(side=>join(project,name,side));
    for (const demand of ["resolves","version"]) {
      const result=inquireDependency(roots,"is-number",demand);
      out[name][sides.join("+")+" "+demand]={
        status:result.status, field:result.field, answer:result.answer,
        observations:result.observations.map(row=>({...row,root:row.root.slice(project.length+1),
          installed:row.installed && {...row.installed,path:row.installed.path.slice(project.length+1)}}))
      };
    }
  }
}
writeFileSync(destination,JSON.stringify(out,null,2)+"\n",{flag:"wx"});
