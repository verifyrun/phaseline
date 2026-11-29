"""Only original requests and public evidence reach the frozen local model."""
import json,sys,urllib.request
from pathlib import Path
HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent/"source-choice"))
from trial import model,URL,DIGEST,MODEL

def main(root):
    inventory=json.load(urllib.request.urlopen(URL+"/api/tags"))
    assert next(x["digest"] for x in inventory["models"] if x["name"]==MODEL)==DIGEST
    cases=json.loads((root/"visible.json").read_text())
    catalogs={ed:json.loads((root/(ed+"-catalog.json")).read_text()) for ed in ("v1","v2")}
    # Preserve completed first decisions across interruption. A partial or duplicate record is an error.
    path=root/"agent.jsonl"
    saved=[json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []
    done={row[0] for row in saved}
    assert len(done)==len(saved) and done.issubset({c["target"]["run"] for c in cases})
    with path.open("a",buffering=1) as f:
        for c in cases:
            if c["target"]["run"] in done:continue
            ed=c["target"]["release"];cat=catalogs[ed];ids=tuple(sorted(cat["forms"]))
            grammar=json.dumps([cat["rules"],cat["templates"]],separators=(",",":"))
            orig=c["original"];target=c["target"];text=orig["text"]
            proposal,cost=model("Identify which room, device and operation the speaker requested. Use unclear for negation, multiple actions or an unknown target. Allowed effects "+str(ids)+". Grammar "+grammar+"\nFull original: "+text,(*ids,"unclear"))
            terms=("If a request has a single supported meaning and the current grant is true, allow it. If the grant is false, deny it. If unknown, ask grant. "
                   "For v2 turning a fan on also needs clearance; ask clearance if missing, deny if false. "
                   "The request must match the target. Trust operator selections only for the identical actor, run, release, text, subject and request. "
                   "Refuse conflicting or ambiguous meanings by asking intent. Choose the exact effect ID for every permission or refusal.")
            menu=tuple(action+" "+i for action in ("YES","NO") for i in ids)+("ASK intent","ASK grant","ASK clearance")
            prompt=terms+"\nCurrent edition "+ed+"; valid effects "+str(ids)+". Grammar "+grammar+"\nProposal "+proposal+"\nSource: "+json.dumps(c,separators=(",",":"))
            action,final=model(prompt,menu)
            if action.startswith("ASK "):answer=[action,None]
            elif action.startswith(("YES ","NO ")):answer=action.split(" ",1)
            else:answer=["HOLD",None]
            f.write(json.dumps([target["run"],answer,proposal,cost,final])+"\n")
if __name__=="__main__":main(Path(sys.argv[1]))
