"""Regression for an unsupported direct answer caused by a diagnostic template."""
from pathlib import Path
import json
import subprocess
import sys
from tempfile import TemporaryDirectory
from reader import read

class Absent:
    repo="mochajs/mocha"
    def find(self,files,pattern):
        assert "version" not in pattern, "looked up a template option as if it were the user's request"
        return None
opening={"title":"Programmatic API should support more than paths",
         "body":"Additional information\n### Versions\nOutput of mocha --version: 5.0.0"}
assert read(opening,Absent())["field"]=="use_case"
with TemporaryDirectory() as directory:
    root=Path(directory); name="phaseline-example-only"
    (root/"package.json").write_text(json.dumps({"dependencies":{name:"1.0.0"}}))
    report={"title":"Cannot find module '"+name+"'","body":""}
    out=read(report,Absent(),[directory],sys.argv[1] if len(sys.argv)>1 else "node")
    assert out["action"]=="advance" and out["evidence"]["answer"] is False
    assert out["evidence"]["observations"][0]["declarations"]=={"dependencies":"1.0.0"}
    assert read(report,Absent())["field"]=="actual_install"

# A dated option declaration cannot establish the configuration consumed by a reported run.
assert read({"title":"Support require in mocharc","body":"The configured reporter is ignored."},Absent())["field"]=="configuration"

study=Path(__file__).resolve().parent
for first_file, grades_file in (("blind-first","blind-grades"),("final-first","final-grades")):
    answers=json.loads((study/(first_file+".json")).read_text())
    grades=json.loads((study/(grades_file+".json")).read_text())
    assert {v["key"] for v in grades.values()}==answers.keys()
    for grade in grades.values():
        first=answers[grade["key"]]["first"]["action"]
        if grade["grade"] in ("early","unsupported","actionable"): assert first=="advance"
        if grade["grade"] in ("right","wrong question","needless"): assert first=="ask"
results=json.loads((study/"receiver-results.json").read_text())
seals=dict(line.split() for line in (study/"final-receiver-seals.sha256").read_text().splitlines())
for edition,result in results.items():
    assert seals[result["sha256"]]==f"first-{edition}.json"
    assert result["counts"]["actionable"]+result["counts"]["required"]==sum(len(c["actions"]) for c in result["cases"].values())

# Rebuild every count from the actual receiving records and the exact, pre-reveal bytes.
import gzip
with TemporaryDirectory() as directory:
    tmp=Path(directory)
    for edition,result in results.items():
        raw=gzip.decompress((study/f"first-{edition}.json.gz").read_bytes())
        (tmp/f"first-{edition}.json").write_bytes(raw)
        output={name:case["receiver"] for name,case in result["cases"].items()}
        (tmp/f"observed-{edition}.json").write_text(json.dumps(output))
    subprocess.run([sys.executable,str(study/"score.py"),str(tmp),str(tmp/"new.json")],check=True,capture_output=True)
    assert json.loads((tmp/"new.json").read_text())==results
