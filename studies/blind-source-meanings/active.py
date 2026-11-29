"""Use two explicitly budgeted installed-source calls. A partial witness cannot authorize a booking."""
import calendar,datetime as dt,json,os,re,subprocess,sys
from pathlib import Path
HERE=Path(__file__).resolve().parent
MONTH={name.casefold():i for names in (calendar.month_name,calendar.month_abbr) for i,name in enumerate(names) if name}
WEEKDAY={name.casefold():i for names in (calendar.day_name,calendar.day_abbr) for i,name in enumerate(names)}
def recurrence(text):
    s=text.strip().casefold()
    if s in WEEKDAY:return lambda day:day.weekday()==WEEKDAY[s]
    m=re.fullmatch(r'(?:the )?(\d{1,2})(?:st|nd|rd|th)',s)
    if m:return lambda day:day.day==int(m[1])
    parts=re.fullmatch(r'([a-z]+)[ /.-]+(\d{1,2})(?:st|nd|rd|th)?',s)
    if not parts:
        rev=re.fullmatch(r'(\d{1,2})(?:st|nd|rd|th)?(?: of)?[ /.-]+([a-z]+)',s)
        if rev and rev[2] in MONTH:return lambda day:day.month==MONTH[rev[2]] and day.day==int(rev[1])
    elif parts[1] in MONTH:
        return lambda day:day.month==MONTH[parts[1]] and day.day==int(parts[2])
    return None
def established(q,reads):
    if len(reads)!=2 or not all(len(r['dates'])==1 for r in reads):return False
    a,b=sorted(dt.date.fromisoformat(r['dates'][0]) for r in reads)
    certain=next(r['certain'] for r in reads if r['source']=='calendar')
    if a==b:
        return bool(re.search(r'(?<!\d)'+str(a.year)+r'(?!\d)',q['text']) and
                    (certain.get('year'),certain.get('month'),certain.get('day'))==(a.year,a.month,a.day))
    anchor=dt.date.fromisoformat(q['anchor'][:10]);match=recurrence(q['text'])
    if not match or not (a<anchor<b) or (b-a).days>8*366 or not(match(a) and match(b)):return False
    # Verify that the two actual outputs are consecutive occurrences. No generated date enters an answer.
    return not any(match(a+dt.timedelta(days=i)) for i in range(1,(b-a).days))
def run(work,node,tier):
    plans=[json.loads(l) for l in (work/(tier+'-plans.jsonl')).read_text().splitlines()]
    cases={r['id']:r for r in json.loads((work/(tier+'-visible.json')).read_text())}
    output=[]
    for ed in ('v1','v2'):
        commands={'calendar':[node,HERE/'probe.mjs',work,ed], 'intake':[work/(ed+'py')/'bin/python',HERE/'probe.py']}
        sources={s:subprocess.Popen(command,text=True,stdin=subprocess.PIPE,stdout=subprocess.PIPE,
                        env={**os.environ,'TZ':'UTC'}) for s,command in commands.items()}
        try:
            for plan in plans:
                if plan['ed']!=ed:continue
                case=cases[plan['id']]
                for mode in ('agent','sweep'):
                    tags=['calendar','intake'] if mode=='sweep' else ([] if plan['plan']=='none' else plan['plan'].split(' then '))
                    reads=[]
                    for tag in tags:
                        query={**case,'ed':ed}
                        if reads and reads[0]['dates']:
                            before=reads[0]['dates'][0]<case['anchor'][:10]
                            if tag=='intake':query['preference']='future' if before else 'past'
                            else:query['forward']=before
                        source=sources[tag];source.stdin.write(json.dumps(query)+'\n');source.stdin.flush()
                        receipt=json.loads(source.stdout.readline());assert receipt['source']==tag
                        reads.append(receipt)
                    output.append({**case,'ed':ed,'mode':mode,'reads':reads,'established':established(case,reads)})
        finally:
            for source in sources.values():source.stdin.close()
            for source in sources.values():assert source.wait()==0
    with (work/(tier+'-active-packets.json')).open('x') as f:json.dump(output,f)
if __name__=='__main__':run(Path(sys.argv[1]),sys.argv[2],sys.argv[3])
