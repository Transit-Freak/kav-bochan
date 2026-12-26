// Run from game/ with Node 22.15+.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {registerHooks} from 'node:module';
const root=pathToFileURL(process.cwd()+'/');
registerHooks({resolve(spec,ctx,next){
  if(spec==='three'||spec.startsWith('three/addons/')){
    const f=spec==='three'?'three/three.module.min.js':spec;
    return {shortCircuit:true,url:new URL('vendor/'+f,root).href};
  }
  return next(spec,ctx);
}});
const req=f=>import(new URL('js/'+f+'.js',root)),T=await import('three');
const {parseCity}=await req('world'),{RoadGraph}=await req('graph'),{Strollers}=await req('stroll');
for(const subdir of ['','kiryat-gat/','nof-hagalil/']){
const city=parseCity(JSON.parse(readFileSync('world/'+subdir+'city.json'))),graph=new RoadGraph(city),w=graph.walkNet();
const zs=city.markedCrossings=graph.crossings();

  // Sample the path independently from the planner at ~20 cm intervals.
  function check(pts,allowMarked=true) {
    assert(pts.length>=2);
    for(let j=1;j<pts.length;j++){
      const [x,y]=pts[j-1],dx=pts[j][0]-x,dy=pts[j][1]-y;
      const n=Math.max(1,Math.ceil(Math.hypot(dx,dy)/.2));
      for(let k=0;k<=n;k++){
        const X=x+dx*k/n,Y=y+dy*k/n;
        if(!w.road(X,Y,0))continue;
        assert(allowMarked && zs.some(c=>
          Math.abs((X-c.x)*c.ux+(Y-c.y)*c.uy)<c.w/2 &&
          Math.abs((X-c.x)*c.uy-(Y-c.y)*c.ux)<c.h+.03),
          'unmarked pavement crossing at '+X+','+Y);
      }
    }
  }
  assert(zs.length>0);
  for(const [i,a] of zs.entries()){
    for(const side of [-1,1])assert(!w.road(a.x-side*a.uy*(a.h+.8),a.y+side*a.ux*(a.h+.8),.2));
    for(let j=0;j<i;j++){
      const b=zs[j],dx=b.x-a.x,dy=b.y-a.y;
      if(Math.hypot(dx,dy)>40)continue;
      const dot=Math.abs(a.ux*b.ux+a.uy*b.uy),sin=Math.abs(a.ux*b.uy-a.uy*b.ux);
      const da=Math.abs(dx*a.uy-dy*a.ux),db=Math.abs(dx*b.uy-dy*b.ux);
      assert(dot<=.85||Math.min(da,db)>=Math.min(6,a.h+b.h),'duplicate parallel crossing');
      assert(Math.abs(dx*a.ux+dy*a.uy)>a.w/2+b.w/2*dot+b.h*sin ||
             Math.abs(dx*b.ux+dy*b.uy)>b.w/2+a.w/2*dot+a.h*sin ||
             da>a.h+b.h*dot+b.w/2*sin || db>b.h+a.h*dot+a.w/2*sin,'overlapping stripes');
    }
  }
  let shown=0,routes=0,along=0;
  const people={graph,walkers:[],variantOf:i=>i%9,walk(id,way){
    shown++;check(way.map(p=>[p.x,-p.z]),false);return {};
  }};
  const strollers=new Strollers(city,people,null,null);
  for(const a of city.stops.slice(0,200))for(let i=0;i<5;i++)strollers.sidewalk(new T.Vector3(a.x,30,-a.y));
  for(const a of city.stops.slice(0,300)){
    for(const dir of [-1,1]){
      const p=graph.walkAlong(a,dir,5,70);
      if(p.length>=2){along++;check(p);}
    }
    for(const b of city.stops.filter(b=>a!==b&&Math.hypot(a.x-b.x,a.y-b.y)<440).slice(0,4)){
      const p=graph.walkPath(a,b,670);
      if(p){routes++;check(p);}
    }
  }
  assert(shown>200&&routes>50&&along>100,'retain working paths in each city');
  console.log(subdir||'base',{crossings:zs.length,shown,routes,along});
}
