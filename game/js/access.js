// Rear service uses the second door on a two-door bus and the last
// leaf pair on an articulated one. Coordinates are local to each deck.
export const REAR_Z = -1.655, DOOR_Z = .025;
export const hasBay = type => type === 'std' || type === 'elec' || type === 'artic';
export const rearDoor = type => type === 'artic' ? 'rear' : 'mid';

// Reuse existing demand, ticketing and destinations. Do not consume
// the simulation PRNG or mark a rider who needs an inaccessible transfer.
// Keep the unfinished rear-boarding rig out of live demand (including commuters).
// Existing model, bay fixtures and isolated animation tests stay available.
export const wheelchairEnabled=false;
export const activeChair=(id,legs)=>wheelchairEnabled&&usesChair(id,legs);
export const chairCandidate=id=>id>0&&id%71===17;
export function usesChair(id,legs) {
  return chairCandidate(id) && legs?.length === 1 &&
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
  // Start with the weight of the gate, then take the speed off before
  // the stop. Closing uses the opposite profile, still under the hand.
  const u=Math.max(0,Math.min(1,(clock-1.12)/1.10));
  const door=smooth(u+(back ? -.135 : .135)*u*(1-u));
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
  const draw=Math.max(0,Math.min(1,(local-1.98)/1.18));
  return {local,active:elapsed>=0&&elapsed<BELT_TIME,
    pull:smooth(draw+.18*draw*(1-draw)),lock:smooth((local-3.19)/.22)};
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

// Rear landing, in door coordinates. One timed path for the hips and
// separate contacts for the shoes. Turning in place is a pair of steps.
const H=Math.PI/2;
const waiting=[-1.93,.99,-Math.PI+.20];
const outPath=[
  [0,DECK_READY,AISLE_Z,-H],[.45,-1.224,.121,-H],[.91,-1.822,.102,-H],
  [1.34,-2.103,.164,-1.38],[1.79,-2.158,.355,-1.39],
  [2.25,-2.131,.553,-1.69],[2.73,-2.042,.787,-2.155],
  [3.17,-1.947,.929,-2.695],[CLEAR,...waiting]
];
const inPath=[
  [0,...waiting],[.43,-2.086,.724,-2.772],[.89,-2.305,.166,-3.08],
  [1.18,-2.381,-.03,-3.67],[APPROACH,CURB_START,-.1,-3*H]
];
function landingPoint(t,keys){
  let i=0;
  while(i<keys.length-2&&keys[i+1][0]<t)i++;
  const a=keys[i],b=keys[i+1],dt=b[0]-a[0],s=Math.min(1,Math.max(0,(t-a[0])/dt));
  const slope=(i,k)=>{
    if(i===0||i===keys.length-1)return 0;
    const a=keys[i-1],b=keys[i],c=keys[i+1];
    const u=(b[k]-a[k])/(b[0]-a[0]),v=(c[k]-b[k])/(c[0]-b[0]);
    return u*v>0?2*u*v/(u+v):0;
  };
  const at=k=>a[k]+(b[k]-a[k])*smooth(s)+dt*s*(1-s)*((1-s)*slope(i,k)-s*slope(i+1,k));
  return {x:at(1),z:at(2),yaw:at(3)};
}
function standing([x,z,yaw],i){
  const side=i?-.035:.067,forward=i?0:leftRest;
  return [x+side*Math.cos(yaw)+forward*Math.sin(yaw),
    z-side*Math.sin(yaw)+forward*Math.cos(yaw),yaw];
}
const startOut=[DECK_READY,AISLE_Z,-H],endIn=[CURB_START,-.1,-3*H];
// End time, foot, ankle position and heading, swing height.
const stepOut=[
  [.47,1,-1.508,.014,-H,.082],[.937,0,-1.997,.205,-1.47,.066],
  [1.369,1,-2.177,.095,-1.47,.047],[1.84,0,-2.18,.478,-1.25,.045],
  [2.27,1,-2.073,.365,-1.82,.046],[2.71,0,-2.113,.833,-2.23,.043],
  [3.15,1,...standing(waiting,1),.046],[CLEAR,0,...standing(waiting,0),.034]
];
const stepIn=[
  [.392,0,-2.319,.553,-2.753,.047],[.818,1,-2.18,.12,-3.224,.053],
  [1.208,0,...standing(endIn,0),.047],[APPROACH,1,...standing(endIn,1),.038]
];
export function landingWalk(t,returning){
  const path=returning?inPath:outPath,steps=returning?stepIn:stepOut;
  const start=returning?waiting:startOut,duration=returning?APPROACH:CLEAR;
  const {x,z,yaw}=landingPoint(t,path);
  const feet=[standing(start,0),standing(start,1)];
  let t0=0,swing=0;
  for(const [end,i,x,z,heading,height] of steps){
    const f=feet[i],m=smooth((t-t0)/(end-t0)),lift=arc(m);
    const sweep=(i?-1:1)*(returning ? .062 : .042)*lift;
    feet[i]=[f[0]+(x-f[0])*m+sweep*Math.cos(yaw),f[1]+(z-f[1])*m-sweep*Math.sin(yaw),f[2]+(heading-f[2])*m,height*lift];
    if(t<=end){swing=(i?1:-1)*Math.cos(Math.PI*m);break;}
    t0=end;
  }
  const plant=smooth(t/.14)*smooth((duration-t)/.14);
  const walk=smooth(t/.32)*smooth((duration-t)/.34);
  const look=landingPoint(t+.16,path).yaw-yaw;
  const arms=returning?smooth((duration-t)/.32):smooth(t/.32);
  const cross=returning?1:1-smooth((t-.85)/.58);
  return {x,z,yaw,feet,swing:swing*walk*(.27+.73*cross),look,plant,walk,arms,
    dip:(.014+.029*cross+.009*Math.abs(swing))*walk};
}

// Each half stride starts or ends with both shoes down. Use the same
// time-independent contacts on short and articulated buses.
export function aisleGait(phase,steps,stride,back){
  const distance=steps*stride;
  const at=(d,i)=>{
    const rest=d===0||d===distance;
    const turn=!back?smooth((d-distance+stride*1.04)/(stride*1.04)):0;
    const side=rest?(i?-.035:.067):(i?-.07:.07);
    const along=rest&&!i?leftRest:0;
    const yaw=back?0:-Math.PI+H*turn;
    const remaining=back?d:distance-d;
    const cab=1-smooth((distance-remaining-.14)/.28);
    const bay=1-smooth(remaining/stride);
    return {x:-.047*cab+AISLE_X*bay+Math.cos(yaw)*side+Math.sin(yaw)*along,
      z:AISLE_Z+remaining-Math.sin(yaw)*side+Math.cos(yaw)*along,yaw};
  };
  const feet=[];
  for(let i=0;i<2;i++){
    const step=2*Math.floor((phase+.5-i)/2)+i;
    const start=Math.max(0,step-.5),end=Math.min(steps,step+.5);
    const f=at(Math.min(steps,Math.max(0,step-1))*stride,i);
    const g=at(Math.max(0,Math.min(steps,step+1))*stride,i);
    const swing=step>steps?1:step<0?0:smooth((phase-start)/(end-start));
    // Pass the support shoe before turning the toe toward the door.
    const outside=!back&&step===steps-1;
    const turn=outside?smooth((swing-.42)/.58):swing;
    const sweep=outside ? .071 : !back&&step===1 ? .017 : 0;
    feet.push({x:f.x+(g.x-f.x)*swing+sweep*arc(swing),z:f.z+(g.z-f.z)*swing,
      yaw:f.yaw+(g.yaw-f.yaw)*turn,up:(step===0||step===steps ? .036:.064)*arc(swing)});
  }
  return feet;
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
const approachR = .41, entry = WAIT_X+approachR;
const run = turnX-entry, arcStart = DOOR_Z-WAIT_Z-approachR;
const approach = arcStart + approachR*quarter;

// Round each tangent over a short distance. The derivative gives the
// steering ramp. Outside this interval the straight and arc are exact.
const rounded=d=>d<=-.08?0:d>=.08?d:(d+.08)**2/.32;
const slope=d=>Math.min(1,Math.max(0,(d+.08)/.16));

// Mid-wheel power chair. Drive to the unobstructed centre aisle,
// turn on the spot, then reverse in an arc with the back to the pad.
// Wheel travel is signed: reversing and pivoting cannot skid in place.
export function chairPose(time,exit=false) {
  const departing=exit&&time>=TRAVEL-8.2;
  const t=departing?Math.max(0,Math.min(5.2,EXIT_TRAVEL-time)):
    Math.max(0,Math.min(TRAVEL,exit?TRAVEL-time:time));
  let x,z,yaw,d,curvature=0,pivot=0;
  if(t<5.2||departing){
    // Smooth start and stop, constant speed over the sill.
    const u=t/5.2;
    d=(approach+run)*(u<.15 ? u*u/.30 : u>.85 ? .85-(1-u)**2/.30 : u-.075)/.85;
    const arc=rounded(d-arcStart),straight=rounded(d-approach);
    const theta=d>=approach+.08?quarter:(arc-straight)/approachR;
    x=WAIT_X+approachR*(1-Math.cos(theta))+straight;
    z=WAIT_Z+d-arc+approachR*Math.sin(theta);
    curvature=(slope(d-arcStart)-slope(d-approach))/approachR;
    if(!exit)pivot=smooth((t-4.85)/.35);
    yaw=theta;
    // Leave on the other side of the landing from the waiting chair.
    if(exit){ z=2*DOOR_Z-z; yaw=-theta; d=2*(approach+run)-d; }
  }else if(t<8.2){
    x=turnX;z=DOOR_Z;yaw=quarter-Math.PI*smooth((t-5.2)/3);
    d=approach+run;
    pivot=1;
  }else{
    const straight=arcX-turnX;
    const back=(straight+radius*quarter)*smooth((t-8.2)/(TRAVEL-8.2));
    const arc=rounded(back-straight),angle=arc/radius;
    curvature=slope(back-straight)/radius;
    if(!exit)pivot=1-smooth((t-8.2)/.35);
    x=turnX+back-arc+radius*Math.sin(angle);
    z=DOOR_Z+radius*(1-Math.cos(angle));
    yaw=-quarter-angle;
    d=approach+run-back;
  }
  return {x,z,yaw,d,curvature,pivot};
}

// Reserve the rear door and the complete turn envelope, including the
// time between simulation ticks and creation of pedestrian animations.
// Guided service uses the original clock. Stop at stable poses only.
// In particular the chair always crosses in one uninterrupted action.
export function serviceStops(type,exit){
  const a=arrival(type), open=rampStart(exit,type), close=chairEnd(exit,type);
  const stops=[[0,'יציאה מתא הנהג'],[CAB_TIME,'הליכה לדלת האחורית']];
  if(exit)stops.push([a,'שחרור החגורה']);
  stops.push([open,'פתיחת המשטח'],[open+LIFT,'פינוי המעבר'],
    [chairStart(type,exit),exit?'ליווי בירידה':'ליווי בעלייה'],
    [close,'קיפול המשטח'],[close+APPROACH+LIFT,'כניסה לאוטובוס']);
  if(!exit)stops.push([beltStart(exit,type),'חגירת הנוסע']);
  stops.push([serviceTime(exit,type)-a-CAB_TURN,'חזרה לתא הנהג']);
  return stops;
}
export function continueService(bus){
  const a=bus.access;
  if(!a?.stops||a.t!==a.limit)return false;
  a.limit=a.stops[++a.step]?.[0]??serviceTime(a.exit,bus.type);
  return true;
}
export function startAccess(bus,p,exit) {
  bus.access={p,exit,t:0};
  if(bus.ctl?.drv&&bus.ctl.guided){
    Object.assign(bus.access,{stops:serviceStops(bus.type,exit),step:0,limit:0});
  }
  bus.chair=exit?null:p;
  bus.ta=bus.tb=0;
}
export function advanceAccess(bus,dt) {
  const a=bus.access;
  if(!a)return false;
  const end=serviceTime(a.exit,bus.type);
  // Giving up the controls must never strand the rider.
  if(a.stops&&!(bus.ctl?.drv&&bus.ctl.guided)){
    delete a.stops;
    delete a.limit;
  }
  a.t=Math.min(a.limit??end,a.t+dt);
  if(a.t>=end)bus.access=null;
  return true;
}
