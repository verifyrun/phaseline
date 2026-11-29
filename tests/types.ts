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

import {resolveSourceMeanings} from "@verifyrun/phaseline";
const meanings=resolveSourceMeanings({...binding,actor:"editor",request:"r",input:"original",ruleEdition:"2025b"},
  [{id:"archive",subject:binding.subject,release:binding.release,version:"1",ruleEdition:"2025b",permitted:true,cost:1,coverage:"complete"}],
  {budget:1,read:(source,target)=>({source:source.id,version:source.version,ruleEdition:source.ruleEdition,target,status:"ok",coverage:"complete",values:["a","b"]})});
if(meanings.coverage==="unknown")void meanings.reason;

import {discoverGoverningEdition} from "@verifyrun/phaseline";
const edition=discoverGoverningEdition({...binding,actor:"editor",request:"r",input:"original"},{
  budget:2,cost:1,source:"receiver",version:"1",maxEntries:10,
  read:target=>({target,source:"receiver",version:"1",status:"complete",root:"active",nodes:[{id:"active",edition:"old"}]})
});
if(edition.status==="resolved")void edition.target.ruleEdition;

import {createGovernedReceiver, type GovernedDatabase} from "@verifyrun/phaseline";
declare const receivingDB: GovernedDatabase;
const submitChange=createGovernedReceiver(receivingDB,{source:"registry",version:"1",maxEntries:4,maxBytes:16,
  read:(_,target)=>({source:"registry",version:"1",target,status:"complete",root:"a",nodes:[{id:"a",edition:"old"}]}),
  policy:(_,target,root)=>({target,root,allowed:true}), grant:(_,target,root)=>({target,root,allowed:false}),render:()=>new Uint8Array([1])});
const receipt=submitChange({...binding,run:"case",actor:"owner",request:"case",input:"file"},5);
if(receipt.status==="applied")void receipt.digest;
