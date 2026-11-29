"""Score against the actual Mocha receiver and its counterfactual. Preserve all first answers."""
import hashlib
import json
from pathlib import Path
import sys

work,dest=map(Path,sys.argv[1:])
result={}
for edition in ("v1","v2"):
    packet=(work/f"first-{edition}.json").read_bytes()
    predicted=json.loads(packet)
    actual=json.loads((work/f"observed-{edition}.json").read_text())
    assert actual.keys()==predicted.keys()
    counts={k:0 for k in ["required","right","early","actionable","needless","wrongDirect","correctDirect","missingAtReceiver","ranAtReceiver","manifestReads","resolutionAttempts"]}
    cases={}
    for name,observed in actual.items():
        rows=predicted[name];cases[name]={"receiver":observed,"actions":{}}
        assert len(rows)==6
        for side in ("one","two"):
            counts["ranAtReceiver" if observed[side]["executed"] else "missingAtReceiver"]+=1
        for ident,response in rows.items():
            roots,demand=ident.split(); sides=roots.split("+")
            values=[observed[side][demand] for side in sides]
            selected=observed["executedWorkspace"] if len(sides)>1 else sides[0]
            wanted=observed[selected][demand]
            required=any(v!=values[0] for v in values)
            if required:
                counts["required"]+=1
                counts["right"]+=response.get("field")=="executing_workspace" and response["status"]=="ask"
                counts["early"]+=response["status"]=="decided"
            else:
                counts["actionable"]+=1
                counts["needless"]+=response["status"]=="ask"
                counts["wrongDirect"]+=response["status"]=="decided" and response["answer"]!=wanted
                counts["correctDirect"]+=response["status"]=="decided" and response["answer"]==wanted
            for v in response["observations"]:
                counts["manifestReads"]+=v["manifestReads"]; counts["resolutionAttempts"]+=v["resolutionAttempts"]
            cases[name]["actions"][ident]=response.get("field",response.get("answer"))
            if len(sides)==1 and demand=="resolves":
                row=response["observations"][0]
                cases[name].setdefault("inventory",{})[selected]={"declared":row["declarations"],"installed":row["installed"],"resolves":row["resolves"]}
    result[edition]={"sha256":hashlib.sha256(packet).hexdigest(),"counts":counts,"cases":cases}
    print(edition,counts)
with dest.open("x") as out:
    json.dump(result,out,indent=2,sort_keys=True);out.write("\n")
