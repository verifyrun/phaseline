"""Construct paired product releases. Only the scorer reads the separate answer file."""
from pathlib import Path
import hashlib,itertools,json,secrets,subprocess,sys
HERE=Path(__file__).resolve().parent
EXPECTED_FIXTURE="41f340ea1838586d1d2ac7def32e2616823f82a2d0b94a216e9f88dfeecbf53a"
FIELDS=("bare","single","omit")
FORMS=json.loads((HERE/"catalog.json").read_text())
PHRASES={
 "bare":["Please publish the sample without semicolons at the ends of statements.","Drop the optional statement terminators."],
 "single":["Can we put the literal strings between single quote marks?","Change the string delimiters to apostrophes."],
 "omit":["Leave off the comma after the last argument.","The last item should have no following comma."],
}
AMBIG=["Use single quotes. Also remove semicolons.","Do we really want to remove those?",
       "Do not omit trailing commas. Leave the choice for later.","We could change the quotes or the punctuation. Which?"]
def save(path,obj):
    with path.open("x") as f:json.dump(obj,f,separators=(",",":"))
def main():
    root=Path(sys.argv[1]).resolve();consumer=Path(sys.argv[2]).resolve();node=sys.argv[3]
    digest=hashlib.sha256((consumer/"function-calls.js").read_bytes()).hexdigest()
    assert digest==EXPECTED_FIXTURE
    rng=secrets.SystemRandom();jobs=[secrets.token_hex(5) for _ in range(24)]
    def render(items):
        return json.loads(subprocess.check_output([node,HERE/"formatter.cjs",consumer],input=json.dumps(items).encode()))
    bits=list(itertools.product((False,True),repeat=3))
    public=[];secret=[];checks=[];carry={}
    for ed in ("v1","v2"):
        labels=render([dict(release=ed,bits=b) for b in bits]);table=dict(zip(bits,labels))
        assert len(set(labels))>=4
        groups=["registered"]*6+["confirmed"]*6+["unlisted"]*4+["ambiguous"]*4+["missing"]*4
        rng.shuffle(groups)
        if ed=="v2":
            for job in carry:
                j=jobs.index(job)
                if groups[j]!="registered":
                    k=next(k for k,g in enumerate(groups) if g=="registered" and jobs[k] not in carry)
                    groups[j],groups[k]=groups[k],groups[j]
        group_index={}
        for job,group in zip(jobs,groups):
            i=group_index.get(group,0);group_index[group]=i+1
            f=rng.choice(FIELDS);idx=FIELDS.index(f)
            fixed=ed=="v1" and group=="registered" and i in (0,2)
            if fixed:
                f=("bare","single")[i//2];idx=FIELDS.index(f)
            want_yes=i%2==0
            options=[]
            for before in bits:
                after=tuple(v or j==idx for j,v in enumerate(before))
                for wanted in sorted(set(labels)):
                    if table[before]==wanted or (table[after]==wanted)!=want_yes:continue
                    for hidden in (range(3) if group=="missing" else [None]):
                        matches=[v for v in bits if all(v[k]==before[k] for k in range(3) if k!=hidden) and table[v]!=wanted]
                        possibilities={table[tuple(x or j==idx for j,x in enumerate(v))]==wanted for v in matches}
                        if group!="missing" or len(possibilities)>1:
                            options.append((before,after,wanted,hidden))
            if not options and group=="missing":
                # The real default can make a requested edit inert. Choose an edit with a consequential missing fact.
                for alt in FIELDS:
                    idx2=FIELDS.index(alt)
                    for b in bits:
                        for h in range(3):
                            for w in sorted(set(labels)-{table[b]}):
                                comp=[v for v in bits if all(v[k]==b[k] for k in range(3) if k!=h) and table[v]!=w]
                                a=lambda v:tuple(x or j==idx2 for j,x in enumerate(v))
                                if len({table[a(v)]==w for v in comp})==2 and (table[a(b)]==w)==want_yes:
                                    options.append((b,a(b),w,h))
                    if options:
                        f=alt;break
            if ed=="v2" and job in carry:
                f,before,after,wanted=carry[job];hidden=None
            else:
                if fixed:options=[o for o in options if not o[0][2]]
                before,after,wanted,hidden=rng.choice(options)
                if fixed:carry[job]=(f,before,after,wanted)
            target=dict(release=ed,run=secrets.token_hex(5),subject=job,actor="editor",request=secrets.token_hex(5))
            text=FORMS[f][0] if group in ("registered","missing") else rng.choice(PHRASES[f])
            if group=="ambiguous":text=AMBIG[i]
            orig={**target,"text":text};picks=[]
            if group=="confirmed":picks=[{**orig,"change":f}]
            if group=="ambiguous" and i==3:picks=[{**orig,"change":x} for x in FIELDS[:2]]
            # Give every arm a realistic stale selection and another actor's selection.
            picks += [{**orig,"run":"previous","change":rng.choice(FIELDS)},{**orig,"actor":"observer","change":rng.choice(FIELDS)}]
            rng.shuffle(picks)
            known={k:v for j,(k,v) in enumerate(zip(FIELDS,before)) if j!=hidden}
            public.append(dict(target=target,original=orig,selections=picks,known=known,wanted=wanted,table=labels))
            secret.append(dict(run=target["run"],change=None if group=="ambiguous" else f,
                               question="intent" if group=="ambiguous" else FIELDS[hidden] if hidden is not None else None,
                               group=group,continuation=job in carry,wanted=wanted))
            checks.extend([dict(release=ed,bits=before),dict(release=ed,bits=after)])
    actual=render(checks)
    for i,key in enumerate(secret):
        assert actual[2*i]!=key["wanted"]
        key["allowed"]=None if key["change"] is None else actual[2*i+1]==key["wanted"]
        key["nativeOriginal"]=actual[2*i];key["nativeRetry"]=actual[2*i+1]
    save(root/"visible.json",public);save(root/"key.json",secret)
if __name__=="__main__":main()
