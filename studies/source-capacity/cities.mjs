import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {readFileSync} from "node:fs";
import {checked,loadConsumer} from "./consumer.mjs";
import {native} from "./native.mjs";

const [consumer,file]=process.argv.slice(2);
const api=await loadConsumer(consumer),{names,rows}=JSON.parse(readFileSync(file));
const db=new DatabaseSync(":memory:");
db.exec("create table cities(name text,id text,country text,population integer)");
const insert=db.prepare("insert into cities values(?,?,?,?)");
for(const row of rows)insert.run(...row);
const select="select country || ':' || id as value from cities where name=? order by population desc,id";
const all=db.prepare(select),top=db.prepare(select+" limit 1");
const results=[];
for(const release of ["v1","v2"]){
  // The upgraded endpoint replaces the former autocomplete identifier.
  const full=release==="v1"?"directory":"lookup",suggest=release==="v1"?"lookup":"directory";
  for(const name of names){
    const target={run:release+"-"+name,request:name,input:name,ruleEdition:"GeoNames-geonamescache-3.0.0",release,subject:"city directory",actor:"operator"};
    const offers=[full,suggest].map(id=>({id,ruleEdition:target.ruleEdition,subject:target.subject,release,version:release,cost:1,permitted:true,coverage:id===full?"complete":"witness"}));
    const allowed=value=>release==="v1" || value.startsWith("US:");
    for(const arm of ["phaseline","native"]){
      const reads=[];
      function read(source,target){
        reads.push(source.id);
        const rows=(source.id===full?all:top).all(name);
        return {source:source.id,ruleEdition:source.ruleEdition,target,version:release,status:"ok",coverage:source.coverage,values:rows.map(r=>r.value)};
      }
      const args=[target,offers,[suggest,full],2,read,allowed];
      const action=arm==="native"?native(...args):checked(api,...args);
      assert.equal(reads[0],full);
      results.push({name,release,arm,action,reads});
    }
  }
}
db.close();
console.log(JSON.stringify(results));
