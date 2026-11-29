import json,sys
from pathlib import Path
from grammar import grammar,export
if __name__=="__main__":
    root,repo,ed=Path(sys.argv[1]),Path(sys.argv[2]),sys.argv[3]
    areas=json.loads((root/(ed+"-areas.json")).read_text())
    blocks,_,_,rules=grammar(repo,ed,areas)
    forms=export(blocks,areas,rules)
    exact={k:["turn "+k.split(".")[0]+" the "+k.split(".")[2].replace("_"," ")+" "+k.split(".")[1]+"s"] for k in forms}
    used=("turn","light","the","all","in")
    result={"forms":forms,"exact":exact,"rules":{k:rules[k] for k in used},"templates":[[op,d,ss] for op,d,ss in blocks]}
    with (root/(ed+"-catalog.json")).open("x") as f:json.dump(result,f)
