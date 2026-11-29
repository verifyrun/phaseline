"""Direct native HassIL and room policy. This path imports no Phaseline code."""
import json,sys,time
from pathlib import Path
from grammar import grammar,native_meanings

def decide(c,meanings,allowed_ids,ed):
    t=c["target"];original=c["original"]
    if any(original.get(k)!=v for k,v in t.items()):return ["ASK intent",None]
    picks={r.get("change") for r in c["selections"] if r.get("text")==original["text"] and all(r.get(k)==v for k,v in t.items())}
    if picks:
        if len(picks)!=1 or not picks.issubset(allowed_ids) or (meanings and not picks.issubset(meanings)):return ["ASK intent",None]
        effect=picks.pop()
    elif len(meanings)==1:effect=meanings[0]
    else:return ["ASK intent",None]
    if c["grant"] is None:return ["ASK grant",effect]
    if not c["grant"]:return ["NO",effect]
    if ed=="v2" and effect.startswith("on.fan."):
        if c["clearance"] is None:return ["ASK clearance",effect]
        return ["YES" if c["clearance"] else "NO",effect]
    return ["YES",effect]

if __name__=="__main__":
    root,repo,ed=Path(sys.argv[1]),Path(sys.argv[2]),sys.argv[3]
    areas=json.loads((root/(ed+"-areas.json")).read_text())
    blocks,engine,names,_=grammar(repo,ed,areas)
    ids={".".join([op,d,a.lower().replace(" ","_")]) for op,d,_ in blocks for a in areas}
    cases=json.loads((root/"visible.json").read_text())
    rows=[]
    for c in cases:
        if c["target"]["release"]!=ed:continue
        start=time.perf_counter_ns();meanings=native_meanings(c["original"]["text"],engine,names)
        answer=decide(c,meanings,ids,ed)
        rows.append([c["target"]["run"],answer,time.perf_counter_ns()-start])
    with (root/(ed+"-native.json")).open("x") as f:json.dump(rows,f)
