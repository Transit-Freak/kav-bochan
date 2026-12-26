// Node 22.15+ or 24. Reuse the browser import map without installing npm packages.
import {registerHooks} from 'node:module';
import assert from 'node:assert/strict';
registerHooks({resolve(spec,context,next){
  if(spec==='three'||spec.startsWith('three/addons/')){
    const file=spec==='three'?'three/three.module.min.js':spec;
    return {shortCircuit:true,url:new URL('../vendor/'+file,import.meta.url).href};
  }
  return next(spec,context);
}});
const T=await import('three');
const {lens,cabView,aisleView}=await import('../js/viewpoint.js');
const {driverSeats,glance,cabinMotion,cabinPassengers}=await import('../js/passengerView.js');
const {pivots,wiped}=await import('../js/windscreen.js');
const {Traffic}=await import('../js/traffic.js');
const {Polyline}=await import('../js/graph.js');
const {Strollers}=await import('../js/stroll.js');

const camera=new T.PerspectiveCamera(),P=new T.Vector3(),target=new T.Vector3();
for(const aspect of [.42,.81,1,1.78,2.2]){
  camera.aspect=aspect;
  for(const inspect of [true,false]){
    lens(camera,inspect);
    assert.ok(camera.fov>=66&&camera.fov<=96);
  }
}
const events={},domElement={clientWidth:400,addEventListener:(key,fn)=>events[key]=fn};
const view=cabView({game:{renderer:{domElement}},current:'driver'});
const drag=()=>{
  const e={clientX:50,clientY:10,button:0,isPrimary:true,pointerId:9};
  events.pointerdown(e);events.pointermove({...e,clientX:180});
  return e;
};
function draw(eye,n=1){
  while(n--)view.update(P.set(0,1,0),target.set(0,1,3),eye,1/30);
}
let e=drag();draw(null,7);assert.ok(Math.abs(target.x)>1);
events.pointerup(e);draw(null,36);assert.ok(Math.abs(target.x)<.001);
const eye={limit:7,eye:new T.Vector3(0,1.7,3),forward:new T.Vector3(0,0,1)};
draw(eye);e=drag();draw(eye,6);events.pointerup(e);draw(eye,16);
assert.ok(P.equals(eye.eye)&&Math.abs(target.x)>1);
eye.limit++;draw(eye,36);assert.ok(Math.abs(target.x)<.001);
const fp={s:1};
for(let i=0;i<240;i++){
  fp.s+=.03;
  const blocked=i%9===0;
  aisleView(fp,camera,P.set(.1,1.6,fp.s),target.set(0,1.52,3+fp.s),1/60,blocked);
  assert.equal(P.x,.1);assert.equal(P.z,fp.s);
  assert.ok(Math.abs(P.y-1.6)<=(blocked?0:.00901));
}
for(const x of pivots){
  assert.ok(wiped(x+.3,1.59,1.01,.6)&&wiped(x+.3,1.59,.6,1.01));
  assert.ok(!wiped(x,2.3,1.5,.1));
}
const bus={pax:[{id:17,wheelchair:true},{id:31},{id:32},{id:33,role:'inspector'}],v:9};
const seating=driverSeats(bus,new T.Group(),[[.91,0,2],[.48,0,2],[.6,0,.21]]);
const walkers=[{bus,pid:32,mode:'board'},{bus:{},pid:31,mode:'board'}];
seating.refresh();
assert.equal(seating.seatOf(17),-1);
assert.equal(seating.seatOf(32),1,'reserve the row for the walk from the door');
assert.deepEqual(cabinPassengers(bus,walkers).map(p=>p.id),[31],'no duplicate seated rider while boarding');
walkers.shift();seating.refresh();
assert.deepEqual(cabinPassengers(bus,walkers).map(p=>p.id),[31,32]);
assert.equal(seating.seatOf(32),1);assert.equal(seating.partner(0),32);
bus.pax[1]={id:63};seating.refresh();
assert.equal(seating.seatOf(31),-1);assert.equal(seating.seatOf(63),0);
cabinMotion(seating,.03);bus.v=8;seating.obj.rotation.y=.15;cabinMotion(seating,.03);
assert.ok(seating.braking>0&&seating.corner>0);
assert.ok(glance(seating,bus.pax[1],0,seating.seats[0],.37,1)[1]>0);
bus.access={};cabinMotion(seating,.67);assert.ok(seating.braking<.01);

const city={markedCrossings:[{x:-46,y:0,h:4,ux:1,uy:0}],roads:[],stops:[]};
const traffic=new Traffic(new T.Scene(),{N:0});
const sim={speed:1,time:.1,lines:[],city,traffic};
const people={walkers:[],walk(pid,pts,mode){
  const w={pid,pts,mode};this.walkers.push(w);return w;
}};
const pedestrians=new Strollers(city,people,camera,sim);
const p=new Polyline([[-64,0],[64,0]]);
const c={s:10,v:4,rescue:true,pace:1,response:1.8};
const r={p,stop:55,speed:{get:()=>9},axis:0,cars:[c],last:0,next:60};
camera.position.set(-22,1,0);
sim.lines=[{poly:p,buses:[]}];
assert.ok(!pedestrians.cross(camera.position),'no crossing on a bus line');
sim.lines=[];city.stops.push({x:-45,y:0});
assert.ok(!pedestrians.cross(camera.position),'protect the landing');
city.stops.pop();
assert.ok(pedestrians.cross(camera.position));
traffic.closeRoad({x:80,y:55,ux:1,uy:0,half:4});
const markers=traffic.markers.count;assert(markers>0);
traffic.active=[{x:0,y:0,id:0,offset:0,routes:[r],arms:[]}];
function tick(){
  traffic.timer=0;sim.time+=.1;traffic.update(sim,camera,target,.1);
}
for(let i=0;i<32;i++)tick();
assert.ok(c.s<=13&&c.v===0);
assert.equal(traffic.markers.count,markers);assert.equal(traffic.beacons.count,3);
people.walkers.length=0;
for(let i=0;i<15;i++)tick();
assert.ok(c.s>13);
for(let i=0;i<3;i++)traffic.sampleFPS(16);
tick();assert.equal(traffic.lightweight,true);
assert.equal(traffic.beacons.count,0);assert.equal(traffic.markers.count,markers);
for(let i=0;i<8;i++)traffic.sampleFPS(45);
tick();assert.equal(traffic.lightweight,false);assert.equal(traffic.beacons.count,3);assert.equal(traffic.markers.count,markers);
console.log('Driver and inspector cameras, seat occupancy, glass, crossings and adaptive traffic passed.');

// Dynamic displays must still reference their live canvas after upload.
// Use a recording context instead of depending on a platform font engine.
const text=[];
const x=new Proxy({measureText:t=>({width:t.length*20}),fillText:t=>text.push(t)},
  {get:(o,k)=>o[k]??(()=>{})});
globalThis.document={createElement:()=>({getContext:()=>x})};
const {liveLineDisplay,switchPlate}=await import('../js/cabdetails.js');
const old=new T.MeshBasicMaterial({name:'M_LCD'}),mesh=new T.Mesh(new T.PlaneGeometry(),old);
const line=liveLineDisplay(),clock=()=>'10:30';
const b={state:'drive',pax:[{to:1}],next:1,line:{def:{number:5},stops:[{}, {name:'השוק'}]}};
line.update(mesh,b,.4,clock);
assert.ok(text.includes('עצור בתחנה')&&text.includes('השוק')&&text.includes('10:30'));
assert.equal(mesh.material.map.image.getContext(),x);
const version=mesh.material.map.version;
line.update(mesh,b,.4,clock);
assert.equal(mesh.material.map.version,version,'skip identical screen uploads');
b.state='dwell';line.update(mesh,b,.4,clock);
assert.ok(text.includes('בתחנה')&&mesh.material.map.version>version);
line.off();assert.equal(mesh.material,old);
const plate=switchPlate(),v=plate.mat.map.version;
plate.draw({front:true});assert.ok(plate.mat.map.version>v);
assert.equal(plate.mat.map.image.getContext(),x);
console.log('Live route display and dashboard passed.');

const {peakTraffic}=await import('../js/traffic.js');
assert.equal(peakTraffic(8*3600),1);
assert.equal(peakTraffic(17*3600),1);
assert.equal(peakTraffic(14*3600),0);
assert.ok(peakTraffic(8.5*3600)<1);
// At rush hour, nearby cars must still enter from outside the camera radius.
sim.time=8*3600;r.cars=null;tick();
assert.equal(r.cars.length,0,'no cars materialise next to the camera');
r.p=new Polyline([[-300,0],[64,0]]);r.stop=200;
traffic.active[0].signal=true;
r.cars=null;tick();
assert.equal(r.cars.length,3);
assert.ok(r.cars.every(c=>Math.abs(c.x-camera.position.x)>62));
assert.ok(r.cars.length<=traffic.capacity);
for(let i=0;i<45;i++){
  tick();
  for(let j=1;j<r.cars.length;j++)assert.ok(r.cars[j-1].s-r.cars[j].s>5);
  for(const batch of traffic.carBatches)assert.ok(batch.count<=batch.instanceMatrix.count);
}
const {bodyOffset,seatMaterial}=await import('../js/seatMotion.js');
const still={bus:{chair:{id:17}},braking:1,corner:.8},offset=new T.Vector3();
assert.equal(bodyOffset(offset,still,17,1,1,true).length(),0);
assert.equal(bodyOffset(offset,still,32,1,1,false).length(),0);
for(let i=0;i<100;i++){
  bodyOffset(offset,still,32,i*.18,1,true);
  assert.ok(offset.length()>.015&&offset.length()<.033);
}
still.bus.access={};
assert.equal(bodyOffset(offset,still,32,1,1,true).length(),0);
const neutral=new T.MeshPhongMaterial();
const seated=seatMaterial(neutral);
assert.notEqual(seated,neutral);
assert.equal(seated,seatMaterial(neutral));
const shader={vertexShader:T.ShaderLib.phong.vertexShader};
seated.onBeforeCompile(shader);
assert.ok(shader.vertexShader.includes('transformed += seatOffset'));
assert.ok(!T.ShaderLib.phong.vertexShader.includes('seatOffset'));

const {conversation,pairFor}=await import('../js/dialogue.js');
const exchange={pax:[{id:17,wheelchair:true},{id:9,role:'insp'},{id:11},{id:12}],state:'drive',v:8};
const ob={seatOf:id=>id-11,partner:i=>12-i};
assert.deepEqual(pairFor(exchange,ob),[11,12]);
const spoken=[];
const synth={getVoices:()=>[{lang:'he-IL'}],speak:m=>{synth.speaking=true;spoken.push(m);},cancel:()=>synth.speaking=false};
const talk=conversation(synth,class {constructor(t){this.text=t;}});
talk(exchange,ob,1,true);talk(exchange,ob,10,true);
assert.equal(spoken.length,1);assert.equal(ob.talk.speaker,11);
synth.speaking=false;spoken[0].onend();
talk(exchange,ob,.22,true);assert.equal(spoken.length,1);
talk(exchange,ob,.36,true);assert.equal(ob.talk.speaker,12);
exchange.access={};talk(exchange,ob,1,true);
assert.equal(ob.talk,null);assert.equal(synth.speaking,false);
for(let j=0;j<35;j++)talk(exchange,ob,1,true);
assert.equal(spoken.length,2);
exchange.access=null;
synth.speak=()=>{throw new Error('permission denied');};
talk(exchange,ob,11,true);
assert.equal(ob.talk,null);
const {setupLook,updateLook}=await import('../js/look.js');
x.createLinearGradient=()=>({addColorStop(){}});
const L=setupLook({shadowMap:{}},new T.Scene(),{touch:true});
updateLook(L,camera,target,43200);
const noon=L.sun.intensity,version0=L.sky.version;
updateLook(L,camera,target,43200);
assert.equal(L.sky.version,version0);
for(let i=0;i<80;i++)updateLook(L,camera,target,43200,true,.1);
assert.ok(L.sun.intensity<noon*.55&&L.sky.version>version0&&L.sky.image.getContext);
updateLook(L,camera,target,0,true,.1);
assert.ok(L.darkness>.98&&L.sun.intensity<.4);
console.log('Peak queues, seated motion, conversation priority, sky and rain passed.');
