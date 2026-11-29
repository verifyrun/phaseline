import gzip,sys
from pathlib import Path
here=Path(__file__).resolve().parent
def seal(work,phase):
    dest=here/'sealed';dest.mkdir(exist_ok=True)
    for tier in ('git','ripgrep'):
        for name in (('actions','plans','visible','policy') if phase=='decisions' else ('key','score')):
            p=work/tier/(name+'.json')
            (dest/(tier+'-'+p.name+'.gz')).write_bytes(gzip.compress(p.read_bytes(),mtime=0))
if __name__=='__main__':seal(Path(sys.argv[1]),sys.argv[2])
