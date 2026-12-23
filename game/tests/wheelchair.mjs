// Node 22.7+  |  node tests/wheelchair.mjs
import assert from 'node:assert/strict';
import {Sim} from '../js/sim.js';
import {usesChair, EXTEND, serviceTime, EXIT_TRAVEL, TRAVEL, chairPose, rampFraction, DOOR_Z} from '../js/access.js';

function stop(type,manual=true) {
  const stops=[0,1,2].map(id=>({id}));
  const sim=new Sim(stops);
  const stats={board:0,alight:0,hBoard:Array(24).fill(0),waitSum:0,waitN:0,xferIn:0};
  const L={id:1,stops,stats,queues:[[],[],[]],buses:[],def:{vtype:type},_cyc:false};
  sim.lines=[L];
  sim.ops.rate=()=>{};
  sim.ops.pays=()=>true;
  const b={state:'dwell',ph:'open',line:L,id:99,type,cap:80,door:0,pax:[],next:0,v:0,t:0,dw:0,ta:0,tb:0,kneel:0};
  if(manual)Object.assign(b,{dF:1,dM:0,ctl:{drv:true,front:true,mid:false,gas:0}});
  L.buses=[b];
  function add(id){
    const legs=[{L,from:b.next,to:b.next+1}];
    const p={id,legs,leg:0,t0:sim.time,to:b.next+1,wheelchair:usesChair(id,legs)};
    sim.joinQueue(p);
    return p;
  }
  function tick(n=1){
    for(let i=0;i<n;i++){ sim.time+=.1; sim.moveBus(L,b,null,.1); }
  }
  function finish(exit){
    assert.equal(b.access?.exit,exit);
    const n=b.pax.length;
    if(b.ctl){ b.ctl.gas=1; b.ctl.mid=false; }
    let count=0;
    while(b.access) {
      tick();
      assert.ok(++count<132);
      assert.equal(b.v,0);
      assert.equal(b.state,'dwell');
      assert.equal(b.dM??b.door,1);
      assert.equal(b.pax.length,n);
    }
    if(b.ctl)b.ctl.gas=0;
  }
  return {sim,b,L,add,tick,finish};
}

for(const type of ['std','elec','artic']){
  const {sim,b,L,add,tick,finish}=stop(type);
  const a=add(17);
  assert.ok(a.wheelchair);
  tick(23);
  assert.equal(b.pax.length,0,'front only');
  const ordinary=add(18);
  tick(1);
  assert.deepEqual(b.pax.map(p=>p.id),[ordinary.id],'front remains usable');
  b.ctl.mid=true; b.ctl.front=false;
  b.walking=1;
  tick(25);
  assert.ok(!b.access,'pedestrian on board');
  const second=add(88);
  b.walking=0; tick();
  assert.equal(a.door,type==='artic'?'rear':'mid');
  assert.equal(b.chair,a);
  finish(false);
  tick(20);
  assert.equal(L.queues[0][0],second,'occupied bay');
  assert.equal(L.stats.board,2);
  b.next=1; b.ta=b.tb=0;
  const swap=add(159);
  tick(16);
  assert.ok(!b.access,'clear pedestrian exiting first');
  tick(20);
  assert.equal(b.access?.p,a);
  finish(true);
  assert.ok(!b.chair);
  tick(18);
  assert.equal(b.chair,swap);
  finish(false);
  assert.equal(L.stats.alight,2);
  assert.equal(L.stats.board,3);
  assert.equal(sim.events.filter(e=>e.p===a&&e.type==='alight').length,1);
  const rearOnly=stop(type);
  rearOnly.b.ctl.front=false;
  rearOnly.b.ctl.mid=true;
  const first=rearOnly.add(25), next=rearOnly.add(17);
  rearOnly.tick(18);
  assert.equal(rearOnly.b.chair,next);
  assert.equal(rearOnly.L.queues[0][0],first,'rear-only does not admit ordinary passengers');
  rearOnly.finish(false);
  rearOnly.b.next=1;
  rearOnly.b.ctl.front=true;
  rearOnly.b.ctl.mid=false;
  rearOnly.tick(18);
  assert.equal(rearOnly.b.chair,next,'front cannot be used to alight');
  rearOnly.b.ctl.mid=true;
  rearOnly.tick(13);
  rearOnly.finish(true);
  assert.equal(rearOnly.b.chair,null);
  assert.equal(usesChair(17,[{L},{L}]),false);
  const auto=stop(type,false);
  auto.add(17); auto.tick(10);
  assert.ok(!auto.b.access,'partially open');
  auto.tick(23); auto.finish(false);
  auto.tick(1);
  assert.equal(auto.b.ph,'close');
}
for(const type of ['mini','emini','coach']){
  const {add,sim,L,b}=stop(type);
  assert.ok(!add(17).wheelchair);
  L.queues[0][0].wheelchair=true;
  add(18);
  assert.equal(sim.boarder(L,b,0),1);
}
for(const exit of [false,true]){
  const duration=exit?EXIT_TRAVEL:TRAVEL;
  assert.equal(rampFraction(0,exit),0);
  assert.equal(rampFraction(serviceTime(exit),exit),0);
  let prev=chairPose(0,exit);
  for(let i=1;i<=720;i++){
    const t=duration*i/720, a=chairPose(t,exit);
    assert.ok(Math.abs(1-rampFraction(t+EXTEND,exit))<1e-8);
    if(exit){
      const queue=chairPose(0);
      assert.ok(Math.hypot(a.x-queue.x,a.z-queue.z)>1.06,'separate waiting and exit paths');
    }
    if(a.x>=-2.29 && a.x<-.61){
      assert.ok(Math.abs(a.z-DOOR_Z)<1e-7,'centred on bridge');
      assert.ok(Math.abs(a.yaw-(exit?-1:1)*Math.PI/2)<1e-7,'facing direction of travel');
    }
    assert.ok(Math.hypot(prev.x-a.x,prev.z-a.z)<.014 && Math.abs(prev.yaw-a.yaw)<.03 && Math.abs(a.d-prev.d)<.014);
    prev=a;
  }
}
assert.deepEqual(chairPose(0,true),chairPose(TRAVEL));
assert.ok(chairPose(EXIT_TRAVEL,true).z-chairPose(0).z>1.8);
console.log('Rear door, boarding, alighting, queue, ramp and interlock checks passed');
