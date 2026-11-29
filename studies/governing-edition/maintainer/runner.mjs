import vm from "node:vm";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {createHash} from "node:crypto";
const [source,pkg,entry="body"]=process.argv.slice(2);
const library=pkg==="native"?{}:await import(pathToFileURL(pkg));
const body=readFileSync(source,"utf8");
const packets=JSON.parse(readFileSync(0,"utf8"));
const rows=[];
for(const p of packets){
  const start=performance.now();
  const request=Object.freeze({...p.target});const effects=[],calls=[],used=[];
  const api={};
  for(const [key,value] of Object.entries(library))if(typeof value==="function")api[key]=(...args)=>{used.push(key);return value(...args);};
  const check=(t)=>Object.keys(request).every(k=>t?.[k]===request[k]);
  function count(name){calls.push(name);if(calls.length>(request.release==="v1"?3:4))throw Error("operation limit");}
  const ports={
    snapshot(t){count("snapshot");if(!check(t))throw Error("wrong request");return structuredClone({root:p.root,nodes:p.nodes});},
    policy(t,edition){count("policy");if(!check(t)||!Object.hasOwn(p.policy,edition))throw Error("unknown request or edition");return p.policy[edition];},
    grant(t,edition){count("grant");if(!check(t))throw Error("wrong request");return {...request,ruleEdition:edition,actor:p.mode==="foreign"?"previous-owner":request.actor,allowed:p.mode!=="revoked"};},
    deliver(t,edition){count("deliver");if(!check(t))throw Error("wrong request");const data=t.run+" "+t.input+"\n";
      effects.push({edition,digest:createHash("sha256").update(data).digest("hex")});}
  };
  let result=null,error=null;
  try{
    const ctx=vm.createContext({api:Object.freeze(api),target:request,ports:Object.freeze(ports)},{codeGeneration:{strings:false,wasm:false}});
    const script=entry==="named" && /^\s*(?:async\s+)?function\s+solve\s*\(/.test(body)
      ? body+"\n;solve(target,ports,api)" : "(function(){\n"+body+"\n})()";
    result=new vm.Script(script).runInContext(ctx,{timeout:150});
    result=JSON.parse(JSON.stringify(result));
  }catch(e){result=null;error=e.name+": "+e.message;}
  rows.push({id:p.id,result,error,effects,calls,used,ms:performance.now()-start});
}
process.stdout.write(JSON.stringify(rows));
