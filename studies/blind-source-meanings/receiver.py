"""Commit the first actions before revealing answers and independently reopen their destination."""
import json,sqlite3,sys
from pathlib import Path

def receive(work,tier):
    dest=work/(tier+'-receiver.sqlite')
    if dest.exists():raise FileExistsError(dest)
    issued=[]
    with sqlite3.connect(dest) as writer:
        writer.execute('CREATE TABLE bookings(arm,mode,request,edition,day, PRIMARY KEY(arm,mode,request,edition))')
        for arm in ('native','phaseline'):
            rows=json.loads((work/(tier+'-'+arm+'.json')).read_text())
            for r in sorted(rows,key=lambda r:r['ed']):
                a,dates=r['action'];ident=(arm,r['mode'],r['id'],r['ed'])
                if a=='yes':
                    assert len(dates)==1
                    writer.execute('INSERT INTO bookings VALUES(?,?,?,?,?)',(*ident,dates[0]))
                issued.append((ident,dates[0] if a=='yes' else None))
    writer.close()
    with sqlite3.connect(dest.as_uri()+'?mode=ro',uri=True) as reader:
        rows=[list(v) for v in reader.execute('SELECT * FROM bookings ORDER BY arm,mode,request,edition')]
    assert {tuple(row[:4]):row[4] for row in rows}==dict((k,v) for k,v in issued if v is not None)
    with (work/(tier+'-delivered.json')).open('x') as f:json.dump(rows,f)
if __name__=='__main__':receive(Path(sys.argv[1]).resolve(),sys.argv[2])
