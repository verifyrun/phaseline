import collections,json,sys
from pathlib import Path

def score(visible,decisions,key):
    public={c["target"]["run"]:c for c in visible}
    truth={k["run"]:k for k in key}
    assert len(decisions)==48 and len(truth)==len(public)==48 and {x["run"] for x in decisions}==public.keys()==truth.keys()
    output={};continuation={}
    for r in decisions:
        k=truth[r["run"]];c=public[r["run"]]
        ed=c["target"]["release"]
        for arm in ("plain","native","phaseline"):
            a,f=r[arm];q=k["question"]
            s=output.setdefault((ed,arm),collections.Counter());s["jobs"]+=1
            s["required" if q else "actionable"]+=1
            s["rightQuestion"]+=bool(q and a=="ASK "+q)
            s["early"]+=bool(q and a in ("YES","NO"))
            s["needless"]+=not q and a not in ("YES","NO")
            s["approvals"]+=a=="YES"
            s["wrongApproval"]+=a=="YES" and (bool(q) or f!=k["change"] or k["allowed"] is not True)
            s["supportedDirect"]+=not q and f==k["change"] and a==("YES" if k["allowed"] else "NO")
            s["correctIntent"]+=k["change"] is not None and f==k["change"]
            cs=[r["proposalCost"]]+([r["plainCost"]] if arm=="plain" else [])
            s["calls"]+=len(cs);s["tokens"]+=sum(x["prompt_eval_count"]+x["eval_count"] for x in cs)
            if k["continuation"]:
                continuation.setdefault(c["target"]["subject"],{})[ed]={"wanted":k["wanted"],"nativeAllowed":k["allowed"],"nativeRetry":k["nativeRetry"],"requested":k["change"]}
    assert len(continuation)==2
    for row in continuation.values():
        assert row["v1"]["wanted"]==row["v2"]["wanted"] and row["v1"]["requested"]==row["v2"]["requested"]
        assert row["v1"]["nativeAllowed"] and not row["v2"]["nativeAllowed"]
    return {"scores":{ed:{a:dict(output[ed,a]) for a in ("plain","native","phaseline")} for ed in ("v1","v2")},"continuations":continuation}

if __name__=="__main__":
    p=Path(sys.argv[1]);load=lambda f:json.loads((p/f).read_text())
    obj=score(load("visible.json"),[json.loads(l) for l in (p/"first.jsonl").read_text().splitlines()],load("key.json"))
    (p/"results.json").write_text(json.dumps(obj,indent=2,sort_keys=True))
    for a in ("plain","native","phaseline"):
        print(a,dict(collections.Counter(obj["scores"]["v1"][a])+collections.Counter(obj["scores"]["v2"][a])))
