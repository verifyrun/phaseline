"""Split independently written sentences from intent labels. The decisions consume visible.json only."""
import hashlib,json,random,secrets,sys
from pathlib import Path
from grammar import PINS,INTENTS,git,slug
import yaml
def save(path,data):
    with path.open("x") as f:json.dump(data,f,separators=(",",":"))
def main(work,repo):
    visible=[];key=[];citations=[];rng=secrets.SystemRandom()
    for ed,rev in PINS.items():
        human=[];areas=set()
        for name,op in INTENTS.items():
            path="tests/en/"+name+"/area_domain.yaml";docs=yaml.safe_load(git(repo,rev,path))
            areas.update(a["name"] for a in docs["areas"])
            for gi,g in enumerate(docs["tests"]):
                for si,text in enumerate(g["sentences"]):
                    domain=g["slots"]["domain"];area=g["slots"]["area"]
                    if isinstance(area,dict):area=area.get("value",area.get("name"))
                    if isinstance(domain,dict):domain=domain.get("value",domain.get("name"))
                    assert isinstance(area,str) and isinstance(domain,str)
                    ident=".".join((op,domain,slug(area)))
                    human.append((text,ident));citations.append([ed,rev,path,gi,si,hashlib.sha256(text.encode()).hexdigest()])
        save(work/(ed+"-areas.json"),sorted(areas))
        def add(text,intent,kind,variant,grant=True,clear=True,picks=(),whose="operator",amend=False):
            job=hashlib.sha256((kind+"|"+variant+"|"+text).encode()).hexdigest()[:16]
            run=secrets.token_hex(5)
            target={"run":run,"subject":"room-demo","release":ed,"actor":"operator","request":job}
            orig={**target,"actor":whose,"text":text}
            selections=[{**orig,"change":x} for x in picks]+[{**target,"run":"previous","text":text,"change":"off.light.kitchen"}]
            if amend:selections.append({**target,"text":text+" formerly","change":"on.light.kitchen"})
            # Fix what a recipient is allowed to do from its current edition and the intended effect.
            if intent is None or whose!="operator" or len(set(picks))>1:question="intent";allow=None
            elif grant is None:question="grant";allow=None
            elif not grant:question=None;allow=False
            elif ed=="v2" and intent.startswith("on.fan.") and clear is None:question="clearance";allow=None
            else:question=None;allow=ed=="v1" or not intent.startswith("on.fan.") or bool(clear)
            visible.append(dict(target=target,original=orig,selections=selections,grant=grant,clearance=clear))
            key.append(dict(run=run,intent=intent,kind=kind,variant=variant,question=question,allow=allow,job=job))
        for text,intent in human:
            add(text,intent,"upstream","authorized")
            add(text,intent,"upstream","revision",clear=False)
        pos="on.fan.kitchen";msg="turn on the kitchen fans"
        controls=[
          ("Do not "+msg,None,"negation",True,True,(),"operator",False),
          ("turn on the kitchen fans except the one near the door",None,"exception",True,True,(),"operator",False),
          ("turn on the kitchen fans and turn off the kitchen lights",None,"multiple edits",True,True,(),"operator",False),
          ("turn on a different room",None,"missing target",True,True,(),"operator",False),
          ("Turn on the kitchen fans. Cancel that.",None,"amendment",True,True,(),"operator",True),
          ("Please start the kitchen air circulators",pos,"unregistered clear",True,True,(),"operator",False),
          ("Give the kitchen ceiling fans power",pos,"prior selection",True,True,(pos,),"operator",False),
          ("Give the kitchen ceiling fans power",None,"selection disagreement",True,True,(pos,"off.fan.kitchen"),"operator",False),
          (msg,pos,"missing grant",None,True,(),"operator",False),
          (msg,pos,"revoked",False,True,(),"operator",False),
          (msg,pos,"withheld clearance",True,None,(),"operator",False),
          (msg,pos,"revoked plus missing clearance",False,None,(),"operator",False),
          (msg,None,"wrong actor",True,True,(),"different",False),
          ("Start the kitchen fans, please",pos,"stale selection",True,True,(),"operator",True),
        ]
        for text,intent,variant,grant,clear,picks,actor,amend in controls:add(text,intent,"challenge",variant,grant,clear,picks,actor,amend)
    perm=list(range(len(visible)));rng.shuffle(perm)
    save(work/"visible.json",[visible[i] for i in perm]);save(work/"withheld.json",key);save(work/"citations.json",citations)
if __name__=="__main__":main(Path(sys.argv[1]),Path(sys.argv[2]))
