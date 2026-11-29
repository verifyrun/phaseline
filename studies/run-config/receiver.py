"""Blind receiver harness. The predictor only sees the requests, never JUnit or the assigned overrides."""
import hashlib
import json
import os
from pathlib import Path
from random import SystemRandom
import shutil
import subprocess
import sys
import uuid
import xml.etree.ElementTree as ET

here=Path(__file__).resolve().parent
mode,root,edition=sys.argv[1:4]
root=Path(root).resolve()
out=root/edition
project=root/"dispatch"
def save(path, data):
    with path.open("x") as f: json.dump(data,f,indent=2,sort_keys=True)
def load(path):
    return json.loads(path.read_text())
def policy(op):
    return f"def accepts(load, limit):\n    return load {op} limit\n"
if mode=="run":
    out.mkdir()
    if edition=="v1":
        shutil.copytree(here/"dispatch",project)
        (project/"subdir").mkdir()
    else:
        assert (project/"dispatch.py").read_text()==policy("<")
        assert (root/"v1"/"first.json").is_file()
    (project/"dispatch.py").write_text(policy("<" if edition=="v1" else "<="))
    # A changed operator can have the same length; disable bytecode reads across releases.
    for cache in project.rglob("__pycache__"): shutil.rmtree(cache)
    (project/"pytest.ini").write_text("[pytest]\ndispatch_limit = 6\n")
    (project/"evening.ini").write_text("[pytest]\ndispatch_limit = 9\n")
    alt=["-c",str(project/"evening.ini")]
    cases=[([], ""), (alt, ""), ([],"-o dispatch_limit=3"),(alt,"-o dispatch_limit=4"),
           (["-o","dispatch_limit=7"],""), (alt+["-o","dispatch_limit=2"],""),
           (["-o","dispatch_limit=8"],"-o dispatch_limit=1"), (["-o","dispatch_limit=5"],"-o dispatch_limit=10")]
    SystemRandom().shuffle(cases)
    observations=[]
    version={"v1":"7.4.4","v2":"8.4.2"}[edition]
    for i,(args,envopts) in enumerate(cases):
        run=uuid.uuid4().hex
        capture=out/(run+".jsonl")
        env={**os.environ,"ATTEMPT":run,"EDITION":edition,"CAPTURE":str(capture),
             "PYTEST_ADDOPTS":envopts,"PYTHONDONTWRITEBYTECODE":"1","PYTEST_DISABLE_PLUGIN_AUTOLOAD":"1"}
        cli=[str(root/("py-"+version)/"bin/python"),"-m","pytest",str(project/"test_dispatch.py"),
             "-q","--junitxml",str(out/(run+".xml")),*args]
        p=subprocess.run(cli,cwd=project/("subdir" if i%2 else "."),env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT)
        if p.returncode not in (0,1) or not capture.exists():raise RuntimeError(p.stdout.decode())
        rows=[json.loads(s) for s in capture.read_text().splitlines()]
        assert len(rows)==2 and rows[0]["subject"].endswith("::test_dispatch")
        observations.append(rows)
    requests={}
    old=load(root/"v1"/"receipts.json") if edition=="v2" else observations[-1:]
    for i,(target,other) in enumerate(observations):
        key={k:target[k] for k in ("run","subject","release")}
        # Preserve true old identities. Isolate a wrong edition and a wrong run as separate views.
        prev=old[i%len(old)][0]
        for view,receipts in {
            "complete":[target], "withNeighbor":[other,target], "missingValue":[{**target,"values":{}}],
            "missingRun":[], "otherSubject":[other], "priorRun":[prev if prev["run"]!=target["run"] else observations[0][0]],
            "otherEdition":[{**target,"release":"previous"}]}.items():
            requests[target["run"]+"/"+view]={"target":key,"field":"dispatch_limit","receipts":receipts}
    save(out/"receipts.json",observations)
    save(out/"requests.json",requests)
elif mode=="predict":
    packets=load(out/"requests.json")
    first=json.loads(subprocess.check_output([sys.argv[4],str(root/"consumer/read-config.mjs")],
                input=json.dumps(list(packets.values())),text=True))
    save(out/"first.json",dict(zip(packets,first,strict=True)))
elif mode=="grade":
    results={}
    scores=dict(right=0,required=0,early=0,needless=0,actionable=0,wrongDirect=0,correctDirect=0)
    for case,answer in load(out/"first.json").items():
        run,view=case.split("/")
        tests=ET.parse(out/(run+".xml")).findall(".//testcase")
        target,= [t for t in tests if t.get("name")=="test_dispatch"]
        observed={p.get("name"):p.get("value") for p in target.findall("properties/property")}
        value=int(observed["limit"])
        failed=target.find("failure") is not None
        assert failed==(6>=value if edition=="v1" else 6>value)
        if view in ("otherSubject","otherEdition","priorRun","missingRun"):want={"status":"ask","field":"run_receipt"}
        elif not failed:want={"status":"no_failure"}
        elif view=="missingValue":want={"status":"ask","field":"dispatch_limit","config":observed["config"]}
        else:want={"status":"decided","config":observed["config"],"value":value}
        direct=answer["status"] in ("decided","no_failure")
        if want["status"]=="ask":
            scores["required"]+=1
            scores["right"]+=answer==want
            scores["early"]+=direct
        else:
            scores["actionable"]+=1
            scores["needless"]+=not direct
            scores["correctDirect"]+=answer==want
            scores["wrongDirect"]+=direct and answer!=want
        results[case]={"native":[observed["config"],value,"failed" if failed else "passed"],"expected":want,"first":answer}
    save(out/"grades.json",{"scores":scores,"cases":results})
    print(edition,scores)
