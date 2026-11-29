import assert from "node:assert/strict";
import {mkdtempSync, mkdirSync, rmSync, writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {inquireDependency} from "./index.mjs";

const temp = mkdtempSync(join(tmpdir(),"phaseline-dependency-"));
try {
  const roots = ["a","b"].map(n => join(temp,n));
  const name = "phaseline-test-only";
  for (const root of roots) {
    mkdirSync(root);
    writeFileSync(join(root,"package.json"),JSON.stringify({dependencies:{[name]:"^1.0.0"}}));
  }
  const probe = (which=roots, demand="resolves") => inquireDependency(which,name,demand);
  assert.equal(probe().answer,false);
  assert.equal(probe([join(temp,"unavailable")]).field,"workspace_evidence");
  function install(root,version,entry="index.js") {
    const pkg = join(root,"node_modules",name);
    mkdirSync(pkg,{recursive:true});
    writeFileSync(join(pkg,"package.json"),JSON.stringify({name:"actual-alias-target",version,main:entry}));
    writeFileSync(join(pkg,"index.js"),'throw Error("inspection executed package code")');
  }
  const bare = join(temp,"no-manifest");
  mkdirSync(bare);
  assert.equal(probe([bare]).answer,false);
  install(temp,"1.0.0");
  assert.equal(probe([bare]).answer,true);
  assert.equal(probe([bare]).observations[0].hasManifest,false);
  install(roots[1],"2.0.0");
  assert.equal(probe().answer,true);
  assert.equal(probe(roots,"version").field,"executing_workspace");
  assert.deepEqual(probe([roots[1]],"version").answer,{name:"actual-alias-target",version:"2.0.0"});
  install(roots[1],"3.0.0");
  assert.equal(probe([roots[1]],"version").answer.version,"3.0.0");
  const row=probe([roots[1]]).observations[0];
  assert.deepEqual(row.declarations,{dependencies:"^1.0.0"});
  assert.equal(row.resolutionAttempts,1);
  writeFileSync(join(roots[1],"node_modules",name,"package.json"),'{"exports":{"import":"./index.js"},"name":"esm-only","version":"1.0.0"}');
  const esm=probe([roots[1]]).observations[0];
  assert.equal(esm.resolves,false);
  assert.equal(esm.installed.name,"esm-only");
  assert.deepEqual(probe([roots[1]],"version").answer,{name:"esm-only",version:"1.0.0"});
  assert.throws(()=>inquireDependency(roots,"../elsewhere","resolves"));
} finally { rmSync(temp,{recursive:true,force:true}); }
