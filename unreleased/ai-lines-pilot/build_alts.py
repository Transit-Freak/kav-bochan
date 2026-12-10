import json,glob,random,subprocess,sys
sys.path.insert(0,'/home/user/kav-bochan/tools')
from line_successors import stops_of,fsafe
A={}
for f in glob.glob('alt-desc/*.json'): A.update(json.load(open(f)))
L={x['rd']:x for x in json.load(open('lines.json'))['lines']}
fams=[k for k,v in A.items() if 3<=len(v)<=6 and all(r in L and L[r].get('lk')!='removed' and not L[r].get('tt') for r in v)]
random.seed(3);random.shuffle(fams);fams=fams[:12]
need=[r for k in fams for r in A[k]]
inp='\n'.join(f'origin/main:line-history/data/lines/{fsafe(r)}.json' for r in need)+'\n'
out=subprocess.run(['git','-C','/home/user/kav-bochan','cat-file','--batch'],input=inp.encode(),capture_output=True).stdout
F={};i=0
for r in need:
  nl=out.index(b'\n',i);h=out[i:nl].split()
  if h[-1]==b'missing': i=nl+1;continue
  n=int(h[2]);F[r]=json.loads(out[nl+1:nl+1+n]);i=nl+1+n+1
res=[]
for k in fams:
  alts=[]
  for r,desc in A[k].items():
    f=F.get(r)
    if not f: continue
    pool=f.get('pool') or []
    nm={str(q[0]):q[1] for q in pool if len(q)>1}
    ws=[v for v in f['versions'] if v.get('stops')]
    st=stops_of(f,ws[-1]) if ws else []
    alts.append({'rd':r,'dir':r.split('-')[1],'alt':r.split('-')[2],'dest':L[r]['dest'],'current_description':desc,'stops':[nm.get(s,s) for s in st]})
  res.append({'family':k,'line':L[next(iter(A[k]))]['line'],'op':L[next(iter(A[k]))]['op'],'alternatives':alts})
json.dump(res,open('alts.json','w'),ensure_ascii=False,indent=1)
print(len(res),sum(len(x['alternatives']) for x in res))
