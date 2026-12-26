// Node 22.7+  |  node tests/wheelchair.mjs
import assert from 'node:assert/strict';
import {startWalk, nextWalk, walkSample, walkStops} from '../js/walkround.js';
import {continueService, serviceStops} from '../js/access.js';
import {Sim} from '../js/sim.js';
import {usesChair, cabMotion, KNEEL_TIME, GATE_TIME, CAB_TIME, CAB_TURN, chairStart, chairEnd, rampStart, beltMotion, bayStep, BAY_ENTRY_Z, AISLE_X, AISLE_Z, BELT_TIME, lapFittings, assistPhase, LIFT, RETURN, APPROACH, serviceTime, EXIT_TRAVEL, TRAVEL, chairPose, rampMotion, rampStance, rampReturn, landingWalk, aisleGait, CLEAR, CURB_READY, CURB_START, DECK_READY, DOOR_Z} from '../js/access.js';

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
      assert.ok(++count<=Math.ceil(serviceTime(exit,type)*10)+1);
      assert.equal(b.v,0);
      assert.equal(b.state,'dwell');
      assert.equal(b.dM??b.door,1);
      assert.equal(b.pax.length,n);
    }
    if(b.ctl)b.ctl.gas=0;
  }
  return {sim,b,L,add,tick,finish};
}

// Exercise user-paced boarding and alighting, including long pauses,
// conflicting inputs and giving control back to the simulation.
for(const type of ['std','elec','artic']){
  const {b,L,add,tick}=stop(type);
  b.ctl.front=false; b.dF=0; b.ph='xchg';
  assert.equal(startWalk(b),true);
  b.ctl.gas=1;
  for(const mark of walkStops(type)){
    tick(130);
    if(mark<walkStops(type).at(-1))assert.equal(b.walkround?.t,mark);
    assert.equal(b.v,0);
    assert.ok(!b.access&&!b.chair);
    if(b.walkround){
      assert.ok(Number.isFinite(walkSample(b).t));
      nextWalk(b);
    }
  }
  assert.equal(b.walkround,null);
  b.ctl.gas=0;
  const rider=add(17);
  assert.ok(!startWalk(b));
  b.ctl.guided=true;b.ctl.mid=true;
  for(const exit of [false,true]){
    b.next=exit?1:0;
    tick(36);
    assert.equal(b.access?.p,rider);
    assert.equal(b.access.exit,exit);
    assert.ok(!startWalk(b));
    for(const [at] of serviceStops(type,exit)){
      assert.equal(b.access.t,at);
      b.ctl.mid=false;b.ctl.gas=1;
      tick(10);
      assert.equal(b.access.t,at);
      assert.equal(b.dM,1);assert.equal(b.v,0);
      assert.ok(continueService(b));
      assert.ok(!continueService(b),'ignore duplicate tap');
      b.ctl.gas=0;
      let remaining=220;
      while(b.access&&b.access.t<b.access.limit){
        tick();
        assert.ok(--remaining>0);
        assert.equal(b.dM,1);assert.equal(b.v,0);
      }
    }
    assert.equal(b.access,null);
    assert.equal(b.chair,exit?null:rider);
    assert.equal(b.pax.includes(rider),!exit);
    assert.equal(L.stats.board,1);
  }
  assert.equal(L.stats.alight,1);
  const late=stop(type);
  late.b.ctl.front=false;late.b.dF=0;late.b.ph='xchg';
  assert.ok(startWalk(late.b));
  late.tick(7);
  const waiting=late.add(17);
  let left=Math.ceil(walkStops(type).at(-1)*10)+1;
  while(late.b.walkround){
    late.tick();assert.ok(--left>0);
    assert.ok(!late.b.access&&!late.b.dM&&!late.b.v);
  }
  late.b.ctl.mid=true;late.tick(36);
  assert.equal(late.b.access?.p,waiting);
  late.finish(false);
  assert.equal(late.b.chair,waiting);
  late.b.ctl.mid=false;late.b.dM=late.b.door=0;
  assert.ok(!startWalk(late.b));
  const other=stop(type);
  other.b.ctl.guided=true;other.b.ctl.mid=true;
  const p=other.add(17);
  other.tick(34);
  assert.equal(other.b.access.t,0);
  other.b.ctl=null;
  other.finish(false);
  assert.equal(other.b.chair,p);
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
// Compare in ground coordinates, including the lateral drift toward
// the bay. Each new step needs a planted partner for its full duration.
const fixed=(a,b)=>Math.hypot(a.forward-b.forward,a.side-b.side,a.roll-b.roll,(a.pad||0)-(b.pad||0))<1e-8;
function footfalls(sample,duration){
  let last=sample(0);
  // Include each exact handoff even if it falls between video frames.
  const steps=4*Math.ceil(duration*120/4);
  for(let i=1;i<=steps;i++){
    const next=sample(i*duration/steps);
    assert.ok(next.some((f,k)=>fixed(f,last[k])&&f.up<1e-8&&last[k].up<1e-8),
      'no sliding or double flight during a weight transfer');
    for(const [k,f] of next.entries()){
      const a=last[k];
      assert.ok(Math.hypot(f.forward-a.forward,f.side-a.side,f.up-a.up)<.027,
        'no abrupt footfall');
    }
    last=next;
  }
}
// Sample the actual contact targets between frames too. At a handoff
// that straddles a sample both feet may move by a fraction of a mm.
function stepsStayPlanted(sample,duration){
  const n=Math.ceil(240*duration);
  let prev=sample(0);
  for(let j=1;j<=n;j++){
    const next=sample(duration*j/n);
    const [a,b]=next;
    assert.ok(Math.hypot(a.x-b.x,a.z-b.z)>.10,'shoes pass on separate tracks');
    assert.ok(next.some((f,i)=>{
      const p=prev[i];
      return Math.hypot(f.x-p.x,f.z-p.z,f.up,p.up,.14*(f.yaw-p.yaw))<.0006;
    }),'a support foot stays put during every swing');
    for(const [i,f] of next.entries()){
      const p=prev[i];
      assert.ok(Math.hypot(f.x-p.x,f.z-p.z,f.up-p.up)<.019,'continuous step');
      assert.ok(Math.abs(f.yaw-p.yaw)<.09,'no toe snap');
    }
    prev=next;
  }
}
for(const back of [false,true]){
  const length=back?APPROACH:CLEAR;
  stepsStayPlanted(t=>landingWalk(t,back).feet.map(([x,z,yaw,up=0])=>({x,z,yaw,up})),length);
  for(const n of [8,18]){
    stepsStayPlanted(phase=>aisleGait(phase,n,.556,back),n);
  }
}
// Step aside while facing the rider. A planted shoe alone does not
// rule out a wide lunge followed by a spin in the opposite direction.
let heading=landingWalk(0,false).yaw,totalTurn=0;
for(let j=1;j<=360;j++){
  const t=CLEAR*j/360,{feet,yaw}=landingWalk(t,false);
  const [[lx,lz],[rx,rz]]=feet;
  const change=Math.abs(yaw-heading);
  assert.ok(change<.018,'keep turning speed under control');
  assert.ok((lx-rx)*Math.cos(yaw)-(lz-rz)*Math.sin(yaw)>.095,'no crossed legs');
  if(t>1.3)assert.ok(Math.hypot(lx-rx,lz-rz)<.49,'short step off the plate');
  totalTurn+=change;
  heading=yaw;
}
assert.ok(totalTurn<2,'step aside without turning away and spinning back');
const waitPose=landingWalk(CLEAR,false),resume=landingWalk(0,true);
assert.equal(waitPose.arms,1);
assert.equal(resume.arms,1);
assert.equal(landingWalk(0,false).arms,0);
assert.equal(landingWalk(APPROACH,true).arms,0);
assert.ok(Math.hypot(waitPose.x-resume.x,waitPose.z-resume.z,waitPose.yaw-resume.yaw)<1e-8);
for(let i=0;i<2;i++){
  const f=waitPose.feet[i],g=resume.feet[i];
  assert.ok(Math.hypot(f[0]-g[0],f[1]-g[1],f[2]-g[2],f[3])<1e-8);
}
for(const fold of [false,true]){
  footfalls(t=>rampStance(t,fold).feet,LIFT);
  const end=rampStance(LIFT,fold);
  assert.ok(Math.abs(end.advance-(fold?CURB_READY-CURB_START:AISLE_X-DECK_READY))<1e-8);
  if(!fold)continue;
  const planted=rampStance(KNEEL_TIME+2.3,true);
  for(let i=0;i<2;i++){
    assert.ok(fixed(planted.feet[i],end.feet[i]),'wait for the leaf to settle');
    const start=rampReturn(0,0);
    assert.ok(fixed({...end.feet[i],forward:end.feet[i].forward-end.advance},start.feet[i]));
    assert.ok(Math.abs(start.dip-end.dip)<1e-8);
  }
}
for(const exit of [false,true]){
  const drift=(exit?AISLE_Z:BAY_ENTRY_Z)+.1;
  const duration=RETURN*(exit ? .78 : 1);
  footfalls(t=>{
    const u=t/duration,s=rampReturn(u,drift);
    return s.feet.map(f=>({...f,side:f.side-drift*s.advance/(AISLE_X-CURB_READY)}));
  },duration);
}

// Check the transition from the sill to the rider and back to the aisle.
const bayPose=t=>{const {pose,move}=bayStep(t,false);return pose(move)};
assert.deepEqual(bayPose(0),{x:AISLE_X,z:BAY_ENTRY_Z,yaw:Math.PI/2});
assert.deepEqual(bayPose(BELT_TIME),{x:AISLE_X,z:AISLE_Z,yaw:0});
for(let i=1;i<=BELT_TIME*60;i++){
  const a=bayPose((i-1)/60),b=bayPose(i/60);
  const dx=b.x-a.x,dz=b.z-a.z;
  assert.ok(Math.hypot(dx,dz)<.012,'continuous step at the bay');
  assert.ok(Math.abs(b.yaw-a.yaw)<.03,'no snap while turning to the belt');
  if(i<=2*60){
    assert.ok(dx*Math.sin(a.yaw)+dz*Math.cos(a.yaw)>=-1e-9,'approach facing the rider');
    assert.equal(dz,0,'no backwards slide toward the rear');
  }
}

for(const exit of [false,true]){
  const duration=exit?EXIT_TRAVEL:TRAVEL;
  for(const type of ['std','elec','artic']){
    const start=chairStart(type,exit),end=chairEnd(exit,type),finish=serviceTime(exit,type);
    const motion=t=>rampMotion(t,exit,type);
    assert.ok(Math.abs(end-start-duration)<1e-8);
    assert.equal(cabMotion(0,true).door,0);
    assert.equal(cabMotion(0).door,0);
    assert.equal(cabMotion(4+GATE_TIME,true).step,0);
    assert.ok(cabMotion(4+GATE_TIME).step>0);
    const phases=new Set();
    let last=0;
    for(let i=0;i<=Math.ceil(finish*60);i++){
      const t=i/60,phase=assistPhase(t,exit,type);
      phases.add(phase);
      const back=finish-t<t,clock=Math.min(t,finish-t),cab=cabMotion(clock,back);
      assert.ok(cab.door>=0 && cab.door<=1);
      if(cab.grab===1)assert.equal(cab.look,1,'look at the pull before grasping it');
      if(cab.door>0&&cab.door<1){
        assert.equal(cab.grab,1,'hold the handle while the gate moves');
        assert.equal(cab.swivel,0,'operate the gate once seated facing forward');
      }
      if(cab.swivel>0)assert.equal(cab.door,1,'clear the opening before rotating');
      if(!back)assert.equal(cab.turn,0,'no reverse of the return pivot on departure');
      if(cab.turn>0&&cab.turn<1){
        assert.equal(cab.rise,1,'remain standing throughout the return turn');
        assert.equal(cab.step,0,'finish climbing before turning');
      }
      if(back&&cab.step>0)assert.equal(cab.turn,1,'climb facing the seat');
      if(cab.swivel>0)assert.equal(cab.column,1,'clear steering wheel before rotating');
      if(cab.rise>0)assert.equal(cab.swivel,1,'stand facing the opening');
      if(cab.step>0)assert.equal(cab.rise,1,'stand before stepping down');
      if(cab.pivot>0)assert.equal(cab.step,1,'both feet down before turning');
      if(cab.rise>0)assert.equal(cab.door,1,'keep the gate open while crossing');
      if(clock>CAB_TIME+(back?CAB_TURN:0)){
        assert.equal(cab.swivel,1,'no seat snap while the driver is away');
        assert.ok(Math.abs(cab.seatZ-4.594)<1e-8);
      }
      const {fraction,grip,fold}=motion(t);
      assert.ok(grip>=0 && grip<=1 && fraction>=0 && fraction<=1);
      assert.ok(Math.abs(fraction-last)<.014,'continuous hinge rotation');
      assert.ok(fold?fraction<=last:fraction>=last);
      const belt=beltMotion(t,exit,type);
      if(phase==='cross'||phase==='clear'||phase==='fold'||phase==='unfold'){
        assert.equal(belt.lock,0,'unbuckle before crossing');
        assert.equal(belt.pull,0);
      }
      if(phase==='approach')assert.equal(belt.lock,exit?1:0);
      if(phase==='return')assert.equal(belt.lock,exit?0:1);
      const fit=lapFittings(belt.pull,belt.lock);
      assert.equal(fit.receiver,.154,'red release stays bolted to the chair');
      assert.ok(fit.tongue>=-.16 && fit.tongue<=fit.receiver-.053);
      if(!belt.pull)assert.equal(fit.tongue,-.16);
      if(belt.lock>0){
        assert.equal(belt.pull,1);
        assert.ok(Math.abs(fit.lift)<1e-8,'aligned before insertion');
      }
      if(belt.lock===1)assert.ok(fit.tongue+.045>fit.receiver-.031,'tongue enters socket');
      if(belt.active)assert.equal(phase,exit?'unbuckle':'buckle');
      if(belt.active||phase==='approach'||phase==='enter'||phase==='return'){
        assert.equal(fraction,0);
        assert.equal(grip,0);
      }
      if(t>=rampStart(exit,type)+LIFT && t<end+APPROACH){
        assert.equal(fraction,1);
        assert.equal(grip,0,'grip flush before crossing');
      }
      last=fraction;
    }
    assert.deepEqual([...phases],exit?
      ['approach','unbuckle','unfold','clear','cross','fold','return']:
      ['approach','unfold','clear','cross','fold','enter','buckle','return']);
    for(const at of [rampStart(exit,type),end+APPROACH]){
      assert.equal(motion(at+KNEEL_TIME+.59).grip,0,'settle before lifting ring');
      assert.ok(motion(at+KNEEL_TIME+.89).grip>.9,'driver lifts handle first');
      assert.equal(motion(at+KNEEL_TIME+.89).fraction,at<start?0:1);
      assert.ok(Math.abs(motion(at+KNEEL_TIME+1.91).fraction-.5)<1e-8);
    }
  }
  let prev=chairPose(0,exit);
  for(let i=1;i<=720;i++){
    const t=duration*i/720, a=chairPose(t,exit);
    assert.ok(Math.abs(1-rampMotion(t+chairStart('std',exit),exit,'std').fraction)<1e-8);
    if(exit){
      const queue=chairPose(0);
      assert.ok(Math.hypot(a.x-queue.x,a.z-queue.z)>1.06,'separate waiting and exit paths');
    }
    assert.ok(Math.abs(a.curvature-prev.curvature)<.23,'smooth steering into each arc');
    assert.ok(Math.abs(a.pivot-prev.pivot)<.07,'ease into and out of the pivot');
    if(a.x>=-2.29 && a.x<-.61){
      assert.equal(a.curvature,0);
      assert.equal(a.pivot,0);
      assert.ok(Math.abs(a.z-DOOR_Z)<1e-7,'centred on bridge');
      assert.ok(Math.abs(a.yaw-(exit?-1:1)*Math.PI/2)<1e-7,'facing direction of travel');
    }
    assert.ok(Math.hypot(prev.x-a.x,prev.z-a.z)<.014 && Math.abs(prev.yaw-a.yaw)<.03 && Math.abs(a.d-prev.d)<.014);
    prev=a;
  }
}
assert.deepEqual(chairPose(0,true),chairPose(TRAVEL));
assert.ok(chairPose(EXIT_TRAVEL,true).z-chairPose(0).z>1.8);
console.log('Driver, rear door, manual ramp, belt, passenger queue and interlock checks passed');
