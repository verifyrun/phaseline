"""Examiner setup and execution. The inventory reader receives only project roots and demands."""
import hashlib
import json
import os
from pathlib import Path
import random
import secrets
import shutil
import subprocess
import sys

work, edition, phase = Path(sys.argv[1]).resolve(), sys.argv[2], sys.argv[3]
tool = work/("mocha-" + {"v1":"10.8.2","v2":"11.7.5"}[edition])/"node_modules/mocha/bin/mocha.js"
live = work/"deadline-service"
key = work/("key-"+edition+".json")
rule = """const numeric = require('is-number');
exports.accepts = (now, cutoff) => numeric(now) && Number(now) < Number(cutoff);
"""
test = """const fs = require('node:fs');
const assert = require('node:assert/strict');
describe('deadline service', () => it('checks the boundary in this edition', function () {
  let rule;
  try { rule = require('./deadline.cjs'); }
  catch (e) {
    if (e.code !== 'MODULE_NOT_FOUND' || !e.message.startsWith("Cannot find module 'is-number'")) throw e;
    fs.writeFileSync(process.env.OBSERVED, JSON.stringify({resolves:false, version:null, executed:false}));
    return this.skip();
  }
  assert.equal(rule.accepts(1, 2), true);
  assert.equal(rule.accepts('invalid', 2), false);
  assert.equal(rule.accepts(2, 2), process.env.EDITION === 'v2');
  const pkg = require('is-number/package.json');
  fs.writeFileSync(process.env.OBSERVED, JSON.stringify({resolves:true,version:{name:pkg.name,version:pkg.version},executed:true}));
}));
"""
if phase == "prepare":
    if key.exists(): raise SystemExit("This edition already has a sealed assignment.")
    rng=random.SystemRandom()
    # A declared/actual version of zero means omitted. Include both agreement and ambiguity.
    pairs=[[(6,6),(7,7)],[(6,7),(6,6)],[(7,0),(7,7)],[(0,7),(0,7)],
           [(7,0),(0,0)],[(6,6),(6,6)],[(0,0),(0,6)],[(7,7),(6,7)]]
    rng.shuffle(pairs)
    hidden={}
    for i,pair in enumerate(pairs):
        rng.shuffle(pair)
        name=f"service-{i:02}"; hidden[name]=rng.choice(["one","two"])
        for side,(decl,installed) in zip(["one","two"],pair):
            root=live/name/side
            root.mkdir(exist_ok=True,parents=True)
            src=root/"deadline.cjs"
            if edition=="v1":
                src.write_text(rule); (root/"check.cjs").write_text(test)
            else:
                prior=json.loads((work/"observed-v1.json").read_text())[name][side]
                assert prior["source"]==hashlib.sha256(src.read_bytes()).hexdigest() and src.read_text()==rule
                assert (root/"check.cjs").read_text()==test
                src.write_text(rule.replace(" < "," <= "))
            package={"name":"deadline-service","private":True}
            if decl: package["dependencies"]={"is-number":f"{decl}.0.0"}
            (root/"package.json").write_text(json.dumps(package))
            target=root/"node_modules/is-number"
            if target.exists(): shutil.rmtree(target)
            if installed: shutil.copytree(work/f"pkg-{installed}"/"node_modules/is-number",target)
    key.write_text(json.dumps(hidden))
elif phase=="measure":
    if not (work/("first-"+edition+".json")).is_file(): raise SystemExit("Freeze the predictions first.")
    selected=json.loads(key.read_text()); observed={}
    for name,actual in sorted(selected.items()):
        observed[name]={"executedWorkspace":actual}
        for side in [actual, "two" if actual=="one" else "one"]:
            root=live/name/side; receipt=work/f"{edition}-{name}-{side}.json"
            run=subprocess.run([os.environ["NODE22"],str(tool),"--no-config","--no-package","--reporter","dot","check.cjs"],cwd=root,
              env={**os.environ,"EDITION":edition,"OBSERVED":str(receipt),"NODE_OPTIONS":"","NODE_PATH":""},capture_output=True,text=True)
            assert run.returncode==0 and receipt.is_file(), run.stderr
            v=json.loads(receipt.read_text())
            assert ("1 passing" if v["executed"] else "1 pending") in run.stdout
            observed[name][side]={**v,"source":hashlib.sha256((root/"deadline.cjs").read_bytes()).hexdigest()}
    (work/("observed-"+edition+".json")).write_text(json.dumps(observed,indent=2)+"\n")
