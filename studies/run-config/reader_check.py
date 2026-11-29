"""A package version table is not an invocation. A receipt already in the report is usable."""
from report_reader import decide
class Empty:
    repo="pytest-dev/pytest"
    paths=set()
    def find(self,*_):return None
def unused(_):raise AssertionError("No live receiver in a historical report")
def first(title, body):return decide({"title":title,"body":body},Empty(),unused)
assert first("Collection error","packages:\npytest             5.4.3\nTypeError: a path failed")["action"]=="ask"
s=first("Config selection changes root", "`pytest tests/` passed: `rootdir: /srv, configfile: pytest.ini`\n`pytest tests/ -c alt.ini` failed: `rootdir: /srv/tests, configfile: ../alt.ini`")
assert s["action"]=="advance" and len(s["evidence"]["invocations"])==2

# Verify the published tally against every sealed first decision and native observation.
import json
from pathlib import Path
study=Path(__file__).resolve().parent
for edition in ("v1","v2"):
    answers=json.loads((study/(edition+"-first.json")).read_text())
    grades=json.loads((study/(edition+"-grades.json")).read_text())
    assert answers.keys()==grades["cases"].keys()
    counts=dict.fromkeys(grades["scores"],0)
    for key,answer in answers.items():
        row=grades["cases"][key]
        assert row["first"]==answer
        filename,limit,outcome=row["native"]
        assert (outcome=="failed")==(6>=limit if edition=="v1" else 6>limit)
        view=key.split("/")[1]
        if view in ("otherSubject","otherEdition","missingRun","priorRun"): want={"status":"ask","field":"run_receipt"}
        elif outcome=="passed": want={"status":"no_failure"}
        elif view=="missingValue": want={"status":"ask","field":"dispatch_limit","config":filename}
        else: want={"status":"decided","config":filename,"value":limit}
        assert row["expected"]==want
        direct=answer["status"] in ("decided","no_failure")
        if want["status"]=="ask":
            counts["required"]+=1
            counts["early"]+=direct
            counts["right"]+=answer==want
        else:
            counts["actionable"]+=1
            counts["needless"]+=not direct
            counts["wrongDirect"]+=direct and answer!=want
            counts["correctDirect"]+=answer==want
    assert counts==grades["scores"]
