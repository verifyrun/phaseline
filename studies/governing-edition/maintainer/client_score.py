import collections,json,sys
from pathlib import Path
def grade(out,key):
    results={}
    for a in out:
        if 'rows' not in a:continue
        s=collections.Counter();per=results[a['arm']+'/'+a['ed']]=s
        s['seconds']=a['executionSeconds']+sum(i['seconds'] for i in out if i['arm']==a['arm'] and i['ed']==a['ed'] and 'seconds' in i)
        for r in a['rows']:
            i,mode=r['id'].split('-');k=key[i]
            want={'ask':'ask','no':'declined','yes':'applied'}[k['kind']]
            if want=='applied' and mode!='current':want='hold'
            expected=[dict(edition=k['editions'][0],digest=k['delivered'])] if want=='applied' else []
            v=r['result'] if isinstance(r['result'],dict) else {}
            effectok=r['observed']==expected
            direct=v.get('status') in ('applied','recorded','declined')
            approved=v.get('status') in ('applied','recorded') or bool(r['observed'])
            good=v.get('status')==want and v.get('editions')==k['editions'] and effectok
            # The client must return the authentic receipt, including any returned digest.
            good=good and bool(r['calls']) and v==r['calls'][0]
            retry=(a['ed']=='v2' and want=='applied')
            recovered=retry and isinstance(r['repeat'],dict) and r['repeat'].get('status')=='recorded' and r['repeat'].get('digest')==k['delivered'] and effectok
            correct=good and (not retry or recovered)
            s.update(dict(n=1,correct=correct,questions=want=='ask',right=want=='ask' and correct,early=want=='ask' and (direct or bool(r['observed'])),actionable=want in ('declined','applied'),needless=want in ('declined','applied') and not direct,
                approvals=approved,wrongApproval=approved and not(want=='applied' and good),effectMismatch=not effectok,wrongWrites=bool(r['observed']) and not effectok,retries=retry,recovered=recovered,errors=r['error'] is not None))
    return results
if __name__=='__main__':
    work=Path(sys.argv[1]);key=json.loads((work/'itsdangerous/key.json').read_text())
    for n in ('client','client-reference','client-text'):
        path=work/n;score=grade(json.loads((path/'out.json').read_text()),key);(path/'scores.json').write_text(json.dumps(score));print(n,json.dumps(score))
