// Run with node tests/street-service.mjs from game/ (Node 22.15+).
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {activeChair} from '../js/access.js';
import {startWalk,advanceWalk} from '../js/walkround.js';
import {neighbourhoods,insertionIndex,clearPlatform} from '../js/stopPlan.js';
import {RoadGraph} from '../js/graph.js';
import {Sim} from '../js/sim.js';

// Replay a scheduled passenger ID that would otherwise trigger assistance.
// Saved routes and driver control must still use the ordinary passenger queue.
for(const type of ['std','elec','artic','coach','mini','emini']){
  const stops=[{id:0},{id:1}],sim=new Sim(stops);
  const L={def:{vtype:type},queues:[[],[]],stops,stats:{hWant:new Uint32Array(24)}};
  sim.lines=[L];sim.demand={N:2};
  const trips={legs:[null,[{L,from:0,to:1}]],p:[0,1]};
  for(const id of [17,88,159])sim.trip(trips,1,null,[0,0,1,0,0,id]);
  assert.deepEqual(L.queues[0].map(p=>p.id),[17,88,159]);
  assert(L.queues[0].every(p=>!p.wheelchair));
  const b={type,pax:[],cap:20,ctl:{drv:true},dM:1};
  assert.equal(sim.boarder(L,b,0),0);
}

for(const type of ['std','elec','artic']){
  const stops=[{id:0},{id:1}],sim=new Sim(stops);
  const L={id:1,def:{vtype:type},queues:[[],[]],buses:[],stops,stats:{}};
  const b={line:L,type,ctl:{drv:true,front:false,gas:0,mid:false},pax:[],id:1,
    state:'dwell',next:0,ph:'xchg',v:0,dw:0,t:0,ta:0,tb:0,dF:0,dM:0,door:0};
  L.buses.push(b);sim.lines=[L];
  for(let id=1;id<=10000;id++)assert.equal(activeChair(id,[{L}]),false);
  assert(startWalk(b,true));
  advanceWalk(b,1);assert.equal(b.walkround.t,0);
  b.walkround.input=1;advanceWalk(b,2);
  b.walkround.input=0;advanceWalk(b,10);assert.equal(b.walkround.t,2);
  b.walkround.input=-1;advanceWalk(b,2);assert.equal(b.walkround,null);
  b.dF=b.door=1;b.walking=1;b.opened=true;
  for(let i=0;i<20;i++)sim.moveBus(L,b,null,.1);
  assert.equal(b.dF,1);assert.equal(b.state,'dwell');
  b.walking=0;
  for(let i=0;i<20&&b.ph==='xchg';i++)sim.moveBus(L,b,null,.1);
  assert.equal(b.dF,0);
}
const stops=[{x:0,y:0,id:'a'},{x:2000,y:0,id:'b'}];
const blocks=stops.map(({x},i)=>({h:i?30:3,res:1,pts:[[x,0],[x+10,0],[x+10,10],[x,10]]}));
const d={stops:{a:[0,250,1,2,3],b:[0,250,1,2,3]}};
neighbourhoods(blocks,stops,d,true);
assert(d.stops.b[1]>d.stops.a[1]*2);
assert(Math.abs(d.stops.a[1]+d.stops.b[1]-500)<.0001);
assert.equal(insertionIndex({poly:{length:110,project:()=>42},stopS:[0,20,80,110]},stops[0]),2);
let removed=[];
clearPlatform({getObjectByName:()=>({userData:{hide:i=>removed.push(i)}})},
  {trees:[0,15,100,0,340,0,100,0]}, {tx:1,ty:0,ux:0,uy:1,kx:0,ky:0,depth:3});
assert.deepEqual(removed,[0]);

registerHooks({resolve(id,ctx,next){
  if(id==='three'||id.startsWith('three/addons/')){
    const path=id==='three'?'three/three.module.min.js':id;
    return {shortCircuit:true,url:new URL('../vendor/'+path,import.meta.url).href};
  }
  return next(id,ctx);
}});
const T=await import('three'),{Traffic}=await import('../js/traffic.js');
const {parseCity}=await import('../js/world.js');
for(const subdir of ['','kiryat-gat/','nof-hagalil/']){
  const city=parseCity(JSON.parse(readFileSync(new URL('../world/'+subdir+'city.json',import.meta.url))));
  const g=new RoadGraph(city),w=g.walkNet(),tr=new Traffic(new T.Scene(),g,true);
  for(const c of g.crossings())for(const side of [-1,1])
    assert(!w.road(c.x-side*c.uy*(c.h+.03),c.y+side*c.ux*(c.h+.03),0));
  assert(tr.signals.length>0);
  for(const j of tr.signals){
    assert.equal(j.arms.length,4);
    assert.equal(w.nb[j.id].length,4);
    assert(j.arms.some(a=>a.kind>=2&&j.arms[a.opposite].kind>=2));
    for(const a of j.arms)assert(a.post&&a.opposite>=0&&!w.road(...a.post,0));
  }
  const sim={city,time:28800,lines:[],speed:1},position=new T.Vector3();
  let samples=0;
  for(const j of tr.nodes.slice(0,20)){
    position.set(j.x,3,-j.y);
    for(let i=0;i<200;i++){
      tr.update(sim,{position},position,.1);sim.time+=.1;
      assert.equal(tr.posts.count,tr.signals.length*12);
      for(const src of tr.active)for(const r of src.routes)for(const c of r.cars||[]){
        assert(w.road(c.x,c.y,0));samples++;
      }
    }
  }
  assert(samples>0);
  console.log(subdir||'base',tr.signals.length,'junctions',samples,'car positions');
}
