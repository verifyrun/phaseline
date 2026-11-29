import datetime as dt,hashlib,json,sys,zoneinfo
from pathlib import Path
import tzdata
from examiner import digest,dump
def main(work,tier='extra'):
    assert tier in ('extra','followup','edition')
    assert tzdata.__version__=='2025.2'
    zoneinfo.reset_tzpath([str(Path(tzdata.__file__).parent/'zoneinfo')]);zoneinfo.ZoneInfo.clear_cache()
    groups={'fold':[],'gap':[],'ordinary':[]}
    zones=['Australia/Lord_Howe','America/St_Johns','Europe/Riga','Pacific/Chatham','Africa/Cairo','America/Detroit'] if tier=='extra' else ['Europe/Vilnius','Europe/Chisinau','Antarctica/Troll','America/Nuuk','America/Asuncion','America/Halifax']
    if tier=='edition':
        zones=['America/Indiana/Indianapolis','Europe/Tirane','America/Adak','Australia/Broken_Hill','Atlantic/Faroe','America/Glace_Bay']
    for name in zones:
        zone=zoneinfo.ZoneInfo(name);t=dt.datetime(2024,1,1,tzinfo=dt.timezone.utc)
        while t.year<=2026:
            b=t+dt.timedelta(hours=12)
            aoff,boff=t.astimezone(zone).utcoffset(),b.astimezone(zone).utcoffset()
            if aoff!=boff:
                edge=t
                while edge.astimezone(zone).utcoffset()==aoff:edge+=dt.timedelta(minutes=1)
                start,end=sorted((edge.replace(tzinfo=None)+aoff,edge.replace(tzinfo=None)+boff))
                for kind,wall in [('fold' if aoff>boff else 'gap',start+(end-start)/2),('ordinary',end+dt.timedelta(hours=6))]:
                    rank=digest('source-capacity-13|'+name+'|'+edge.isoformat()+'|'+kind)
                    groups[kind].append((rank,name,wall,edge))
            t=b
    visible=[];key={}
    for kind,all_cases in groups.items():
        for rank,name,wall,edge in sorted(all_cases)[:6 if tier=='extra' else 3]:
            i=digest('request|'+rank)[:16];z=zoneinfo.ZoneInfo(name);instants=[]
            for minute in range(-26*60,26*60+1):
                utc=(wall+dt.timedelta(minutes=minute)).replace(tzinfo=dt.timezone.utc)
                if utc.astimezone(z).replace(tzinfo=None)==wall:instants.append(utc.strftime('%Y-%m-%dT%H:%M:%SZ'))
            assert len(instants)=={'fold':2,'gap':0,'ordinary':1}[kind]
            visible.append(dict(id=i,wall=wall.isoformat(timespec='seconds'),zone=name))
            key[i]=dict(instants=instants,kind=kind,transition=name+'|'+edge.isoformat())
    visible.sort(key=lambda r:digest('order'+r['id']))
    dump(work/(tier+'-visible.json'),visible);dump(work/(tier+'-key.json'),key)
    print(len(key),hashlib.sha256((work/(tier+'-key.json')).read_bytes()).hexdigest())
if __name__=='__main__':main(Path(sys.argv[1]),*sys.argv[2:])
