// Rear service uses the second door on a two-door bus and the last
// leaf pair on an articulated one. Coordinates are local to each deck.
export const REAR_Z = -1.655, DOOR_Z = .025;
export const hasBay = type => type === 'std' || type === 'elec' || type === 'artic';
export const rearDoor = type => type === 'artic' ? 'rear' : 'mid';

// Reuse existing demand, ticketing and destinations. Do not consume
// the simulation PRNG or mark a rider who needs an inaccessible transfer.
export function usesChair(id,legs) {
  return id > 0 && id % 71 === 17 && legs?.length === 1 &&
    hasBay(legs[0].L.def?.vtype || 'std');
}

// The same simulation clock drives the driver's bones, hinged panel,
// passenger and interlock, even if the camera changes during assistance.
const smooth = x => x<=0?0:x>=1?1:x*x*(3-2*x);
export const TRAVEL=10.7, EXIT_TRAVEL=TRAVEL-3+.4;
// Reserve a seated interval to operate the swing gate in each direction.
export const GATE_TIME=1.8;
// Set both feet before picking up the recessed ring. The time for
// the actual pull and the hinge angle stay the same in both directions.
export const KNEEL_TIME=.64;
export const CAB_TIME=5.25+GATE_TIME, LIFT=3.1+KNEEL_TIME, CLEAR=3.6, RETURN=2.45, APPROACH=1.55;
// On return climb facing the cab, then take two extra steps to turn
// on the platform. Leave the gate on its open stop while away.
export const CAB_TURN=1.24;
export function cabMotion(clock,back=false){
  // On the way back the service clock counts down. Only restart the
  // steering and seat motion once the hand is clear of the handle.
  // Ease the pause into and out of the seated motion with continuous velocity.
  const stop=x=>x<=0?0:x<.52?x*x/1.04:x-.26;
  const pose=clock-stop(clock-.60)+stop(clock-.60-GATE_TIME);
  const ease=(a,b)=>smooth((pose-a)/(b-a));
  const grab=smooth((clock-.44)/.64)*(1-smooth((clock-2.28)/.73));
  const look=smooth((clock-.09)/.83)*(1-smooth((clock-2.55)/.92));
  const door=smooth((clock-1.12)/1.10);
  const swivel=back?ease(1.04,2.16):ease(1.21,2.35);
  const turn=back?ease(3.31,3.31+CAB_TURN):0;
  const delay=back?CAB_TURN:0;
  return {
    column:back?ease(.42,1.02):ease(.54,1.19),
    pose,grab,look,door,
    swivel,seatZ:4.56+.034*swivel+.012*Math.sin(Math.PI*swivel),
    rise:back?ease(2.25,3.27):ease(2.39,3.34),turn,
    step:ease(3.4+delay,4.53+delay),pivot:ease(4.54+delay,CAB_TIME-GATE_TIME+delay)
  };
}
// Keep a similar cadence in the single and articulated bus.
const aisleTime=type=>type==='artic'?10.24:4.56;
export const arrival=type=>CAB_TIME+aisleTime(type);
export const BELT_TIME=5;
export const rampStart=(exit,type)=>arrival(type)+(exit?BELT_TIME:0);
export const chairStart=(type,exit=false)=>rampStart(exit,type)+LIFT+CLEAR;
export const chairEnd=(exit,type)=>chairStart(type,exit)+(exit?EXIT_TRAVEL:TRAVEL);
export const serviceTime=(exit,type)=>chairEnd(exit,type)+APPROACH+LIFT+RETURN+arrival(type)+CAB_TURN+(exit?0:BELT_TIME);
// Fasten only once the chair is parked and the driver is back inside.
// On departure reverse the same motion before walking to the plate.
export const beltStart=(exit,type)=>exit?arrival(type):serviceTime(false,type)-arrival(type)-CAB_TURN-BELT_TIME;
// Metres in the rear doorway frame. Finish crossing facing the rider,
// reach sideways, then head up the aisle after securing the belt.
export const BAY_ENTRY_Z=-.185, AISLE_X=-.07, AISLE_Z=.15;
export function bayStep(q,exit){
  const fromRamp=!exit && q<2.5;
  const yaw=fromRamp?Math.PI/2:exit?-Math.PI/2:0;
  const z=fromRamp?BAY_ENTRY_Z:AISLE_Z;
  const move=smooth(q/1.13)*(1-smooth((q-4.12)/(BELT_TIME-4.12)));
  const toward=exit?q>4.12:q<1.13;
  const pose=m=>({x:AISLE_X+(.112-AISLE_X)*m,z:z+(BAY_ENTRY_Z-z)*m,yaw:yaw+(.89-yaw)*m});
  return {pose,move,lead:toward?0:1};
}
export function beltMotion(t,exit,type){
  const elapsed=t-beltStart(exit,type);
  const local=exit?BELT_TIME-elapsed:elapsed;
  return {local,active:elapsed>=0&&elapsed<BELT_TIME,
    pull:smooth((local-1.98)/1.18),lock:smooth((local-3.19)/.22)};
}
// Chair-local metres. Only the metal tongue is free to travel. Settle
// at the slot before the short final insertion, in reverse on release.
export function lapFittings(pull,lock){
  const receiver=.154;
  return {receiver,tongue:-.16+.236*pull+.024*lock,lift:.066*Math.sin(Math.PI*pull)};
}
export function assistPhase(t,exit,type){
  const open=rampStart(exit,type),close=chairEnd(exit,type)+APPROACH;
  if(t<arrival(type))return 'approach';
  if(beltMotion(t,exit,type).active)return exit?'unbuckle':'buckle';
  if(t<open+LIFT)return 'unfold';
  if(t<chairStart(type,exit))return 'clear';
  if(t<close-APPROACH)return 'cross';
  if(t<close+LIFT)return 'fold';
  if(!exit&&t<beltStart(exit,type))return 'enter';
  return 'return';
}
// Ankle positions in the ground frame. Subtract the pelvis advance
// only when posing the rig, so a planted foot stays fixed even during
// a weight transfer. The last stance on the curb starts the walk back.
const arc=t=>Math.sin(Math.PI*t);
const stagger=.208, leftRest=.039, rightSet=.122;
export const CURB_START=-2.442, CURB_READY=-1.599, DECK_READY=-.899;
export function rampStance(local,fold){
  const pull=local-KNEEL_TIME;
  const ease=(a,b)=>smooth((pull-a)/(b-a));
  const crouch=ease(.06-KNEEL_TIME,.593)*(1-ease(.94,1.92));
  const distance=fold?CURB_READY-CURB_START:AISLE_X-DECK_READY;
  const advance=distance*ease(1.37,2.153)-.075*crouch;
  // Widen the stance before the pull. Release the rear toe only
  // after the leading shoe has landed clear of the rotating panel.
  const placeL=smooth((local-.06)/.29),placeR=smooth((local-.37)/.54);
  const left=ease(1.399,1.708),right=ease(1.739,2.282);
  const settle=fold?0:ease(2.635,3.045);
  // Leave enough knee flexion for the stride without stretching a leg.
  const dip=.112*ease(1.49,1.86)*(1-ease(1.96,2.31))+.034*ease(1.98,2.28)*(1-settle);
  const lead=leftRest+.015*placeL;
  const feet=[
    {forward:lead+(distance-stagger-lead)*left+(leftRest+stagger)*settle,
      side:.067+.068*(placeL-left),roll:0,up:.023*arc(placeL)+.038*arc(left)+.035*arc(settle)},
    {forward:distance*right-rightSet*(placeR-right),
      side:-.035-.14*(placeR-right),roll:placeR-right,up:.037*arc(placeR)+.084*arc(right)}
  ];
  return {advance,dip,crouch,feet};
}

// Four alternating steps from the curb to the aisle. The first pair
// lands on the folded leaf and handle, the second on the level floor.
export function rampReturn(u,drift){
  const distance=AISLE_X-CURB_READY,advance=distance*smooth(u);
  const phase=u*4;
  const a=smooth(phase),b=smooth(phase-1),c=smooth(phase-2),d=smooth(phase-3);
  const dip=.034*(1-smooth((u-.78)/.22))+.024*smooth(u/.2)*(1-smooth((u-.72)/.24));
  const left=-stagger+(.558+stagger)*a+(distance+leftRest-.558)*c;
  const right=1.012*b+(distance-1.012)*d;
  const sideAt=x=>drift*(advance-x)/distance;
  return {advance,dip,feet:[
    {forward:left,side:.067+sideAt(left+stagger-(leftRest+stagger)*a),
      up:.076*arc(a)+.068*arc(c),pad:.012*(a-c),roll:0,board:a},
    {forward:right,side:-.035+sideAt(right),
      up:.081*arc(b)+.056*arc(d),pad:.032*(b-d),roll:0,board:b}
  ]};
}
// Lift the flush pull ring, follow the leaf past vertical, then let it
// settle. The ring returns to its recess before the passenger crosses.
export function rampMotion(t,exit,type) {
  const fold=t>=chairEnd(exit,type);
  const local=fold?t-chairEnd(exit,type)-APPROACH:t-rampStart(exit,type);
  const pullTime=local-KNEEL_TIME;
  const lift=smooth((pullTime-.94)/1.94);
  const grip=smooth((pullTime-.60)/.34)*(1-smooth((pullTime-1.98)/.34));
  return {fraction:fold?1-lift:lift,grip,fold,local};
}
export const PIVOT = .275, TRACK = .546, RADIUS = .167;
export const WAIT_X = -2.79, WAIT_Z = -.98;
const quarter = Math.PI/2, turnX = -.016, arcX = .34, radius = .30;
const approachR = .49, entry = WAIT_X+approachR;
const run = turnX-entry, arcStart = DOOR_Z-WAIT_Z-approachR;
const approach = arcStart + approachR*quarter;

// Mid-wheel power chair. Drive to the unobstructed centre aisle,
// turn on the spot, then reverse in an arc with the back to the pad.
// Wheel travel is signed: reversing and pivoting cannot skid in place.
export function chairPose(time,exit=false) {
  const departing=exit&&time>=TRAVEL-8.2;
  const t=departing?Math.max(0,Math.min(5.2,EXIT_TRAVEL-time)):
    Math.max(0,Math.min(TRAVEL,exit?TRAVEL-time:time));
  let x,z,yaw,d;
  if(t<5.2||departing){
    // Smooth start and stop, constant speed over the sill.
    const u=t/5.2;
    d=(approach+run)*(u<.15 ? u*u/.30 : u>.85 ? .85-(1-u)**2/.30 : u-.075)/.85;
    const theta=Math.min(quarter,Math.max(0,(d-arcStart)/approachR));
    x=WAIT_X+approachR*(1-Math.cos(theta))+Math.max(0,d-approach);
    z=WAIT_Z+Math.min(d,arcStart)+approachR*Math.sin(theta);
    yaw=theta;
    // Leave on the other side of the landing from the waiting chair.
    if(exit){ z=2*DOOR_Z-z; yaw=-theta; d=2*(approach+run)-d; }
  }else if(t<8.2){
    x=turnX;z=DOOR_Z;yaw=quarter-Math.PI*smooth((t-5.2)/3);
    d=approach+run;
  }else{
    const straight=arcX-turnX;
    const back=(straight+radius*quarter)*smooth((t-8.2)/(TRAVEL-8.2));
    const angle=Math.max(0,back-straight)/radius;
    x=turnX+Math.min(straight,back)+radius*Math.sin(angle);
    z=DOOR_Z+radius*(1-Math.cos(angle));
    yaw=-quarter-angle;
    d=approach+run-back;
  }
  return {x,z,yaw,d};
}

// Reserve the rear door and the complete turn envelope, including the
// time between simulation ticks and creation of pedestrian animations.
export function startAccess(bus,p,exit) {
  bus.access={p,exit,t:0};
  bus.chair=exit?null:p;
  bus.ta=bus.tb=0;
}
export function advanceAccess(bus,dt) {
  const a=bus.access;
  if(!a)return false;
  const end=serviceTime(a.exit,bus.type);
  a.t=Math.min(end,a.t+dt);
  if(a.t>=end)bus.access=null;
  return true;
}
