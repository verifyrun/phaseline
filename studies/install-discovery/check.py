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
    assert out["evidence"]["observations"][0]["declarations"]=={"dependencies":{name:"1.0.0"}}
    assert read(report,Absent())["field"]=="actual_install"
