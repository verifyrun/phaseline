import {readFileSync,writeFileSync} from "node:fs";
import {join,resolve} from "node:path";
import {createRequire} from "node:module";
const [root,consumer]=process.argv.slice(2);
const local=createRequire(join(resolve(consumer),"package.json"));
const {compileRequestForms,withRequestedChange}=await import(local.resolve("@verifyrun/phaseline"));
const load=n=>JSON.parse(readFileSync(join(root,"massive-"+n+".json")));
const data=load("catalog");
for(const [phrase,id] of Object.entries(load("dev-aliases")))data[id].push(phrase);
const forms=compileRequestForms(data,{ignoreCase:true});
const hints=load("dev-suggestions"),out={};
for(const [request,text] of Object.entries(load("dev-texts"))){
  const target={actor:"speaker",release:"v2",request,run:request,subject:"light-intent"};
  const d=withRequestedChange(target,forms,{readRequest:()=>({...target,text}),readSelections:()=>[],decide:id=>id});
  out[request]=d.status==="bound"?[d.change,null]:[null,d.reason==="unconfirmed_edit"?hints[request]:null];
}
writeFileSync(join(root,"massive-dev-phaseline.json"),JSON.stringify(out),{flag:"wx"});
