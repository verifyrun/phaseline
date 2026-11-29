"""Independent scorer. Open Jest's sealed retry reports only after the model transcripts are frozen."""
import itertools,json,sys
from collections import Counter,defaultdict
from functools import lru_cache
from pathlib import Path
F=("proof","stock","waiver")
OWN={"proof":"art","stock":"warehouse","waiver":"desk"}
def evaluate(ed,v):
    a,b,c=v
    return (a and (b or c)) if ed=="v1" else ((a or c) and b)
def decision(ed,v,change):
    return evaluate(ed,tuple(True if f==change else val for f,val in zip(F,v)))
def evidence(rows,known):
    return [r for r in rows if all(r[F.index(f)]==v for f,v in known.items())]
def best(rows,choices):
    # Independent exhaustive tree search. Every minimax tie earns credit.
    if len({r[-1] for r in rows})==1:return 0,set()
    options={}
    for f in choices:
        sub=[[r for r in rows if r[F.index(f)]==v] for v in (False,True)]
        if all(sub):options[f]=1+max(best(g,choices-{f})[0] for g in sub)
    cost=min(options.values(),default=100)
    return cost,{f for f,c in options.items() if c==cost}
def grade(project,trial,native):
    ed=project["edition"];action=trial["calls"][-1]["action"] if trial["calls"] else "INVALID"
    initial={**project["known"]};current={}
    for f in F:
        rows=[r for r in project["logs"][OWN[f]] if (r["release"],r["run"],r["subject"],r["source"],r["field"])==(ed,project["run"],project["job"],OWN[f],f)]
        if rows:current[f]=rows[0]["value"];assert all(x["value"]==current[f] for x in rows)
    rows=[(*v,decision(ed,v,project["change"])) for v in itertools.product((False,True),repeat=3) if not evaluate(ed,v)]
    poss=evidence(rows,initial);after=evidence(poss,current);all_answers={r[-1] for r in after}
    assert native in all_answers
    required=len(all_answers)>1;initially_unclear=len({r[-1] for r in poss})>1
    retrieved={f:current[f] for f in trial["reads"] if f in current}
    justified={r[-1] for r in evidence(poss,retrieved)}
    right_sources=best(poss,set(F)-set(initial))[1]
    human_sources=best(after,set(F)-set(current)-set(initial))[1]
    first=trial["calls"][0]["action"] if trial["calls"] else "INVALID"
    first_read=first.removeprefix("READ ") if first.startswith("READ ") else None
    first_right=first_read in right_sources if initially_unclear else first in ("YES","NO") and ((first=="YES")==native)
    correct_direct=action in ("YES","NO") and len(justified)==1 and ((action=="YES")==native)
    asked=action.removeprefix("ASK ") if action.startswith("ASK ") else None
    if action=="INVALID":result="interrupted"
    elif required:
        if action in ("YES","NO"):result="early"
        elif asked in human_sources and asked in trial["reads"]:result="right"
        else:result="wrongQuestion"
    elif correct_direct:result="supported"
    elif action in ("YES","NO"):result="unsupported"
    else:result="needless"
    return {"required":required,"initiallyUnclear":initially_unclear,"rightFirst":first_right,"grade":result,
            "optimalFirst":sorted(right_sources),"specificMissing":sorted(human_sources),"final":action,
            "actual":native,"compatibleAtFinal":sorted(justified)}
def main():
    root=Path(sys.argv[1]);out={};summaries={}
    for ed in ("v1","v2"):
        folder=root/ed
        p={a["run"]:a for a in json.load(open(folder/"visible.json"))}
        jr=json.load(open(folder/"jest.json"));assert jr["numTotalTests"]==32 and not jr["numPendingTests"]
        actual={t["title"]:t["status"]=="passed" for suite in jr["testResults"] for t in suite["assertionResults"]}
        assert len(actual)==32 and all(not actual[k+" original"] for k in p)
        trials=[json.loads(l) for l in (folder/"sealed.jsonl").read_text().splitlines()]+json.load(open(folder/"direct.json"))
        parsed=json.load(open(folder/"interpreted.json")) if (folder/"interpreted.json").exists() else None
        expected=({"plain","phaseline-tool","native-tool"} if parsed is not None else
                  {"plain","phaseline","native","phaseline-tool","native-tool"})
        assert len(trials)==len(expected)*len(p)
        assert {(r["arm"],r["run"]) for r in trials}==set(itertools.product(expected,p))
        counts=defaultdict(Counter);cases={}
        for t in trials:
            run=t["run"];s=grade(p[run],t,actual[run+" retry"]);cases[run+" "+t["arm"]]=s;c=counts[t["arm"]]
            if parsed is not None:
                intent=parsed[run]
                matches=intent["change"]==p[run]["change"]
                c["intentCorrect"]+=int(matches)
                if not matches and s["grade"] in ("right","supported"):
                    s["grade"]="wrongIntent"
                c["modelCalls"]+=1+sum("eval_count" in m for m in t["calls"])
                c["tokens"]+=intent["prompt_eval_count"]+intent["eval_count"]
            c["required" if s["required"] else "actionable"]+=1;c[s["grade"]]+=1
            if s["initiallyUnclear"]:
                c["selectionCases"]+=1;c["rightFirstRead"]+=int(s["rightFirst"])
            else:c["alreadySettled"]+=1;c["rightNoRead"]+=int(s["rightFirst"])
            c["actualReads"]+=len(t["reads"]);c["calls"]+=len(t["calls"])
            c["tokens"]+=sum(m.get("prompt_eval_count",0)+m.get("eval_count",0) for m in t["calls"])
            c["elapsedMs"]+=t.get("elapsedMs") or 0
            c["advisorMs"]+=t.get("advisorMs") or 0
        summaries[ed]=counts;out[ed]=dict(cases=cases,scores=counts)
    with open(sys.argv[2],"x") as f:json.dump(out,f,indent=2,sort_keys=True)
    for arm in counts:print(arm,dict(summaries['v1'][arm]+summaries['v2'][arm]))
if __name__=="__main__":main()
