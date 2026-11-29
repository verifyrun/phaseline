import {readFileSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {createRequire} from "node:module";
const [root,consumer]=process.argv.slice(2);
const local=createRequire(join(resolve(consumer),"package.json"));
const {compileRequestForms,withRequestedChange}=await import(local.resolve("@verifyrun/phaseline"));
const load=n=>JSON.parse(readFileSync(join(root,"massive-"+n+".json")));
const vocabulary=compileRequestForms(load("catalog"),{ignoreCase:true});
const output={};
for(const [request,text] of Object.entries(load("texts"))){
  const target={request,run:request,subject:"light-intent",actor:"speaker",release:"v2"};
  const result=withRequestedChange(target,vocabulary,{
    readRequest:()=>({...target,text}),readSelections:()=>[],decide:id=>id
  });
  output[request]=result.status==="bound"?result.result:null;
}
writeFileSync(join(root,"massive-phaseline.json"),JSON.stringify(output),{flag:"wx"});
