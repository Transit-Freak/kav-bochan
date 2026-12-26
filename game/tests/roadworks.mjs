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
const {parseCity}=await req('world'),{RoadGraph}=await req('graph');
const {Traffic}=await req('traffic');
{
  const t=Object.create(Traffic.prototype),r={cars:[]};
  t.workRoute(r);
  assert.equal(r.blockAt,Infinity);
  const path={project:()=>20,at:()=>[1,2]};
  r.p=path;r.site={};r.normal={p:'original'};r.cars.push({});
  t.site=null;t.workRoute(r);assert.equal(r.p,path);
  t.site={x:1,y:2,half:4};t.workRoute(r);assert.equal(r.blockAt,11);
  r.cars=[];t.site=null;t.workRoute(r);assert.equal(r.p,'original');
  assert.equal(r.blockAt,Infinity);
}


const {Line}=await req('lines'),{Roadworks,workChance}=await req('roadworks'),{Sim}=await req('sim');
const {assignRoadWidths}=await req('stops');
function build(dir){
  const read=name=>JSON.parse(readFileSync('world/'+dir+name+'.json'));
  const city=parseCity(read('city')),graph=new RoadGraph(city),lookup=new Map(city.stops.map(s=>[s.id,s]));
  assignRoadWidths(city,graph);
  city.markedCrossings=graph.crossings();
  const sim=new Sim(city.stops);
  sim.city=city;sim.graph=graph;
  const works=sim.works=new Roadworks(sim,read('demand').meta.residents);
  for(const r of Object.values(read('real_lines').cities)[0].lines){
    const stopIds=r.stops.filter(id=>lookup.has(id));
    if(stopIds.length<2)continue;
    const L=new Line({stopIds,id:String(sim.lines.length),number:r.number,vtype:'std',fleet:3,headway:15},graph,lookup);
    if(!L.error)sim.addLine(L);
  }
  return {sim,works,graph};
}

// A single opportunity per city/hour regardless of how often tick runs.
let prev=0;
for(const pop of [23000,43479,66000]){
  const hourly=Array.from({length:24},(_,h)=>workChance(pop,h*3600));
  assert(hourly.every(p=>p>0&&p<100));
  assert(hourly[10]>hourly[8]&&hourly[10]>hourly[2]);
  assert(hourly[10]>prev);prev=hourly[10];
  assert.equal(workChance(pop,86400+10*3600),prev);
  const L={buses:[{state:'drive'}]},S={time:0,bank:{resSeed:5},ops:{incidents:true},lines:[L]};
  const w=new Roadworks(S,pop),hits=new Set();
  w.start=()=>{const h=Math.floor(S.time/3600);assert(!hits.has(h));hits.add(h);return true;};
  let expected=0;
  for(let i=0;i<24000;i++){
    S.time=w.next;expected+=w.chance/100;
    assert.equal(Math.floor(S.time/3600),i);w.tick();w.tick();
  }
  assert(Math.abs(hits.size-expected)<expected*.10);
  console.log(pop,'expected',expected.toFixed(1),'rolls won',hits.size);
  S.ops.incidents=false;const n=hits.size;
  for(let i=0;i<500;i++){S.time=w.next;w.tick();}
  assert.equal(hits.size,n);
}

for(const dir of ['','kiryat-gat/','nof-hagalil/']){
  const {sim,works,graph}=build(dir);
  let street=0,terminal=0;
  const before=sim.lines.map(L=>({poly:L.poly,stops:L.stops,def:JSON.stringify(L.def),queues:L.queues}));
  for(const L of sim.lines)for(const end of [false,true]){
    if(!works.start(L,end))continue;
    if(end)terminal++;else street++;
    const site=works.active;
    assert.equal(site.until-sim.time,1800);
    assert(!works.start(L),'only one active closure');
    if(end)assert(L.roadwork.alt&&L.stops.at(-1)!==L.roadwork.base.stops.at(-1));
    for(const r of sim.lines){
      for(const leg of r.legs)assert(!leg.edges.some(e=>site.closed.has(e)));
      if(!r.roadwork)continue;
      assert(r.stopS.every((s,k)=>k===0||s>=r.stopS[k-1]));
      const p=r.poly.at(r.poly.project(site.x,site.y));
      assert(Math.hypot(p[0]-site.x,p[1]-site.y)>site.half+3.9);
    }
    works.finish();
    assert(!works.active);
    sim.lines.forEach((r,i)=>{
      assert.equal(r.poly,before[i].poly);assert.equal(r.stops,before[i].stops);
      assert.equal(JSON.stringify(r.def),before[i].def);assert.equal(r.queues,before[i].queues);
    });
  }
  console.log(dir||'base',{lines:sim.lines.length,street,terminal});
  assert(street>0&&terminal>0);
  // Reopening with an articulated bus on a bypass cannot move it across town.
  const L=sim.lines.find(l=>works.start(l));
  const track=L.roadwork;
  const k=track.changed[0];
  let s=L.stopS[k];
  for(;s<L.stopS[k+1];s+=2){
    const p=L.poly.at(s),P=track.base.poly;
    if(Math.hypot(...P.at(P.project(...p)).map((x,i)=>x-p[i]))>4)break;
  }
  assert(s<L.stopS[k+1]);
  const b={type:'artic',line:L,state:'drive',s,next:k+1,v:5,pax:[{id:1}]};
  const pos=L.poly.at(b.s);
  L.buses.push(b);
  sim.time=works.active.until;works.tick();
  assert(works.active?.ending);assert.deepEqual(L.poly.at(b.s),pos);
  b.s=L.poly.length;b.next=L.stops.length-1;
  const end=L.poly.at(b.s);sim.time+=2;works.tick();
  if(works.active){b.state='gone';sim.time+=2;works.tick();}
  assert(!works.active);assert.equal(L.poly,track.base.poly);
  if(b.state==='drive')assert(Math.hypot(...L.poly.at(b.s).map((v,i)=>v-end[i]))<.01);
  assert.equal(b.pax[0].id,1);
}
