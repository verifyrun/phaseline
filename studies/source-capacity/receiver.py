import json,sqlite3,sys
from pathlib import Path
def receive(path,rows):
    if path.exists():raise FileExistsError(path)
    with sqlite3.connect(path) as db:
        db.execute('create table bookings(arm, request, release, instant,primary key(arm, request, release))')
        for r in rows:
            a,values=r['action']
            if a=='yes':
                assert len(values)==1
                db.execute('insert into bookings values(?,?,?,?)',(r['arm'],r['id'],r['ed'],values[0]))
    db.close()
    with sqlite3.connect(path.resolve().as_uri()+'?mode=ro',uri=True) as observer:
        return [list(r) for r in observer.execute('select * from bookings order by arm,request,release')]
if __name__=='__main__':
    work=Path(sys.argv[1]);tier=sys.argv[2]
    result=receive(work/(tier+'-calendar.sqlite'),json.loads((work/(tier+'-actions.json')).read_bytes()))
    with (work/(tier+'-delivered.json')).open('x') as f:json.dump(result,f)
