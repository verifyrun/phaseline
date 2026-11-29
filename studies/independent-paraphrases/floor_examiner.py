"""Hold the upstream floor labels outside the timed adapters."""
import json,secrets,sys
from pathlib import Path
import yaml
from grammar import git,PINS,slug,INTENTS

def main(work,repo):
    visible=[];gold={};names=set()
    def add(ed,text,areas,expected):
        i=secrets.token_hex(8)
        visible.append(dict(id=i,ed=ed,text=text,areas=areas))
        gold[i]=expected
    for name,op in INTENTS.items():
        d=yaml.safe_load(git(repo,PINS['v2'],'tests/en/'+name+'/floor_domain.yaml'))
        names.update(x['name'] for x in d['floors'])
        for group in d['tests']:
            for text in group['sentences']:
                slots=group['slots']
                value=slots['floor']
                if isinstance(value,dict): value=value['value']
                add('v2', text,['Kitchen'],['.'.join((op,slots['domain'],'floor',slug(value)))])
    add('v1','turn on the kitchen lights',['Kitchen'],['on.light.area.kitchen'])
    add('v2','turn on the upstairs lights',['Upstairs'],[])
    add('v2','turn on the upstairs lights except the landing',['Kitchen'],[])
    secrets.SystemRandom().shuffle(visible)
    for file,data in [('floor-visible',visible),('floor-names',sorted(names)),('floor-withheld',gold)]:
        with (work/(file+'.json')).open('x') as f:json.dump(data,f)
if __name__=='__main__':main(Path(sys.argv[1]),Path(sys.argv[2]))
