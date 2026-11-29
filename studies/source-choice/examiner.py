"""Assign hidden jobs, execute the actual product and hand readers only observable material."""
import itertools,json,os,random,shutil,subprocess,sys,uuid
from pathlib import Path
BASE=Path(__file__).resolve().parent
F=("proof","stock","waiver")
OWN=dict(zip(F,("art","warehouse","desk")))
def save(p,v):
    with p.open("x") as f:json.dump(v,f,indent=2,sort_keys=True)
def read(p):return json.loads(p.read_text())
def main():
    work=Path(sys.argv[1]).resolve();node=sys.argv[2]
    project=work/"press";project.mkdir()
    shutil.copy(BASE/"press/press.test.cjs",project)
    (project/"package.json").write_text('{"name":"proof-press","private":true}')
    jobs=[uuid.uuid4().hex[:9] for _ in range(16)]
    rng=random.SystemRandom()
    for edition,version in (("v1","29.7.0"),("v2","30.2.0")):
        out=work/edition;out.mkdir()
        policy=project/"policy.cjs"
        if edition=="v2":assert policy.read_bytes()==(BASE/"press/v1.cjs").read_bytes()
        shutil.copy(BASE/("press/"+edition+".cjs"),policy)
        # The public native rule table contains every possible input, independent of the jobs.
        vectors=[dict(zip(F,b)) for b in itertools.product((False,True),repeat=3)]
        results=json.loads(subprocess.check_output([node,"-e","const f=require('./policy.cjs');console.log(JSON.stringify(JSON.parse(process.argv[1]).map(f)))",json.dumps(vectors)],cwd=project,text=True))
        table=[{**v,"answer":r} for v,r in zip(vectors,results)]
        save(out/"table.json",table)
        pools={"required":[],"controls":[],"decidable":[]}
        for vec in (v for v,t in zip(vectors,results) if not t):
            for change in F:
                for presented in [(),*((k,) for k in F if k!=change)]:
                    known={k:vec[k] for k in presented}
                    for missing in [(),*((k,) for k in F),*(itertools.combinations(F,2))]:
                        visible={k:vec[k] for k in F if k not in missing}
                        def possible(e):
                            return {results[vectors.index({**v,change:True})] for v,ok in zip(vectors,results)
                                    if not ok and all(v[k]==x for k,x in e.items())}
                        b=possible(known);a=possible({**known,**visible})
                        category="controls" if len(b)==1 else "required" if len(a)>1 else "decidable"
                        pools[category].append((vec,change,known,missing))
        chosen=rng.sample(pools["required"],8)+rng.sample(pools["controls"],2)+rng.sample(pools["decidable"],6)
        rng.shuffle(chosen)
        cases=[];manifest=[];books={s:{} for s in OWN.values()}
        for job,(vec,change,known,missing) in zip(jobs,chosen):
            run=uuid.uuid4().hex[:10]
            manifest.append({"job":job,"run":run,"change":change})
            for f in F:books[OWN[f]][job]=vec[f]
            cases.append(dict(job=job,run=run,edition=edition,change=change,known=known,missing=missing))
        for s,v in books.items():(project/(s+".json")).write_text(json.dumps(v))
        (project/"jobs.json").write_text(json.dumps(manifest))
        args=[node,str(work/("jest-"+version)/"node_modules/jest/bin/jest.js"),"--runInBand","--no-cache","--json","--outputFile",str(out/"jest.json"),"--testMatch","**/press.test.cjs"]
        p=subprocess.run(args,cwd=project,env={**os.environ,"EDITION":edition,"CAPTURE":str(out/"receipts.jsonl")},capture_output=True)
        if p.returncode!=1 or not (out/"jest.json").exists():raise RuntimeError(p.stderr[-1600:])
        rows=[json.loads(l) for l in (out/"receipts.jsonl").read_text().splitlines()]
        assert len(rows)==len(cases)*3
        public=[]
        for i,c in enumerate(cases):
            def stage_rows(field):
                sample=[r for r in rows if r["field"]==field and r["run"]==cases[(i+1)%len(cases)]["run"]]
                if edition=="v2":
                    sample+= [r for r in oldrows if r["field"]==field and r["subject"]==c["job"]]
                if field not in c["missing"]:sample+= [r for r in rows if r["field"]==field and r["run"]==c["run"]]
                rng.shuffle(sample);return sample
            public.append({**{k:v for k,v in c.items() if k!="missing"},"logs":{OWN[f]:stage_rows(f) for f in F}})
        save(out/"visible.json",public);oldrows=rows
if __name__=="__main__": main()
