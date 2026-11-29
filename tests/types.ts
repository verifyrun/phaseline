// Compiles only if the published types describe the library entry.
import {decide, serve} from "@verifyrun/phaseline";
const result = decide("fact a from s.f owner o\nguarantee g when a\n", {subject: "x", at: 1, asOf: 2, records: []});
const status: string = result.g.status;
void status;
serve(0).then(server => { server.address(); server.close(); });
import {inquireOutput} from "@verifyrun/phaseline";
const observed = inquireOutput(["flag"], c => c.flag ? "yes" : "no", "yes", {known:{},readable:["flag"],budget:1});
if (observed.status === "ask") void observed.setting;
import {traceProducer} from "@verifyrun/phaseline";
const binding = {run: "save-2", release: "v2", subject: "config.ts"};
const attribution = traceProducer({...binding, steps: 1, before: "old", after: "new"},
  [{...binding, step: 1, tool: "formatter", installation: "workspace@3"}], text => text === "new");
if (attribution.status === "traced") void attribution.installation;
import {inquireDependency} from "@verifyrun/phaseline";
const inventory = inquireDependency(["/project"], "example-library", "version");
if (inventory.status === "ask") void inventory.field;
import {inquireRunConfig} from "@verifyrun/phaseline";
const actual = inquireRunConfig(binding, "timeout", target => [
  {...target, outcome:"failed", config:"runner.ini", values:{timeout:0}}
]);
if (actual.status === "decided") void actual.value;
import {resolveRunEvidence} from "@verifyrun/phaseline";
const routed = resolveRunEvidence("fact s from press.ok owner press\nguarantee send when s","send",
  {histories:[{id:"1",facts:{s:true}}]}, {target:binding,fields:["s"],budget:1,
  read:(step,t)=>[{...t,owner:step.owner,source:step.source,outcome:"failed",config:null,values:{s:true}}]});
if (routed.status==="decided") void routed.answer;
import {withRequestedChange} from "@verifyrun/phaseline";
const verified=withRequestedChange({...binding,actor:"editor",request:"r1"},{paper:["Allocate paper."]},{
  readRequest:t=>({...t,text:"Allocate paper."}),readSelections:()=>[],decide:edit=>edit==="paper"
});
if (verified.status==="bound") {const answer:boolean=verified.result; void answer;}

import {compileRequestForms} from "@verifyrun/phaseline";
const phrases=compileRequestForms({paper:[{words:[["allocate","reserve"],["paper"]]}]}, {ignoreCase:true});
const registered=withRequestedChange({...binding,actor:"editor",request:"r2"},phrases,{
  readRequest:t=>({...t,text:"Reserve paper"}),readSelections:()=>[],decide:edit=>edit
});
if (registered.status==="bound") {const bound:string=registered.result; void bound;}
if (registered.status==="ask" && registered.reason==="ambiguous_text") {
  const choices:string[]=registered.candidates; void choices;
}
