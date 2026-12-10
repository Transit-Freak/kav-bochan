import json,subprocess,sys,html,re
sys.path.insert(0,'/home/user/kav-bochan/tools')
from line_successors import fsafe
C=json.load(open('cases.json'));AI={x['rd']:x for x in json.load(open('ai_successors.json'))}
page=open('/home/user/kav-bochan-ai-pilot.html').read()
def diff(c,a):
  alg=c['algorithm_today']
  return (alg and alg['k'])!=a.get('verdict') and not (not alg and a.get('verdict') in ('אין המשך','לא ברור'))
need=set();plan={}
for i,c in enumerate(C,1):
  a=AI[c['rd']]
  if not diff(c,a): continue
  alg=[t[1] for t in (c['algorithm_today'] or {}).get('to',[])]
  ai=a.get('to') or []
  plan[i]=(c,alg,ai); need|={c['rd'],*alg,*ai}
olds={p[0]['rd'] for p in plan.values()}
need=sorted(need)
inp='\n'.join(f'origin/main:line-history/data/lines/{fsafe(r)}.json' for r in need)+'\n'
out=subprocess.run(['git','-C','/home/user/kav-bochan','cat-file','--batch'],input=inp.encode(),capture_output=True).stdout
P={};i=0
for r in need:
  nl=out.index(b'\n',i);h=out[i:nl].split()
  if h[-1]==b'missing': i=nl+1;continue
  n=int(h[2]);f=json.loads(out[nl+1:nl+1+n]);i=nl+1+n+1
  pool=f.get('pool') or [];vs=[v for v in f['versions'] if v.get('stops')]
  v=vs[-1] if r in olds else vs[0]
  pts=[]
  for x in v['stops']:
    e=pool[x] if isinstance(x,int) else x
    if len(e)>3 and e[2]: pts.append((e[2],e[3],e[1]))
  P[r]=(f.get('line',''),pts)
e=html.escape
def svg(c,alg,ai):
  layers=[(c['rd'],'#888',7,'בוטל')]+[(r,'#1f6feb',4,'אלגוריתם') for r in alg if r not in ai]+[(r,'#e8590c',3,'AI') for r in ai if r not in alg]+[(r,'#8e44ad',3,'שניהם') for r in ai if r in alg]
  allp=[p for r,_,_,_ in layers if r in P for p in P[r][1]]
  if not allp: return ''
  la=[p[0] for p in allp];lo=[p[1] for p in allp]
  y0,y1,x0,x1=min(la),max(la),min(lo),max(lo);W,H=340,240
  sx=(x1-x0)*94 or .01;sy=(y1-y0)*111 or .01;s=min((W-20)/sx,(H-20)/sy)
  X=lambda q:10+(q-x0)*94*s+(W-20-sx*s)/2;Y=lambda q:H-10-(q-y0)*111*s-(H-20-sy*s)/2
  g=''
  for r,col,w,lab in layers:
    if r not in P: continue
    g+=f'<polyline points="{" ".join(f"{X(p[1]):.1f},{Y(p[0]):.1f}" for p in P[r][1])}" fill="none" stroke="{col}" stroke-width="{w}" stroke-linejoin="round" stroke-linecap="round" opacity=".8"/>'
  o=P[c['rd']][1]
  for p in (o[0],o[-1]):
    g+=f'<circle cx="{X(p[1]):.1f}" cy="{Y(p[0]):.1f}" r="4" fill="#111"/><text x="{X(p[1]):.1f}" y="{Y(p[0])-7:.1f}" font-size="10" text-anchor="middle" fill="currentColor">{e(p[2])}</text>'
  leg=' · '.join(f'<span style="color:{col}">■</span> {lab} {e(P[r][0] if r in P else "")}' for r,col,w,lab in layers)
  links=' · '.join(f'<a href="https://kavbochan.app/line-history/#{e(r)}" target="_blank">{e(P.get(r,("",))[0] or r)}{" (בוטל)" if r==c["rd"] else ""}</a>' for r,_,_,_ in layers)
  return f'<div class=map><svg viewBox="0 0 {W} {H}" width="100%">{g}</svg><small>{leg}</small><small>במפה המלאה: {links}</small></div>'
for i,(c,alg,ai) in plan.items():
  m=svg(c,alg,ai)
  page=re.sub(rf'(<tr class=diff><td>{i}</td>.*?</tr>)',lambda mm: mm.group(1)+f'<tr class=diff><td></td><td colspan=3>{m}</td></tr>',page,count=1,flags=re.S)
page=page.replace('</style>','.map{max-width:420px;margin:0 auto}.map svg{background:#f7f7f2;border-radius:8px}@media (prefers-color-scheme:dark){.map svg{background:#1b1b1b}}a{color:#1f6feb}</style>',1)
open('/home/user/kav-bochan-ai-pilot.html','w').write(page)
print(len(plan),'maps', page.count('class=map'))
