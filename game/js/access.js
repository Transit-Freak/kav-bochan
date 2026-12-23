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

// Time is simulation time, even if the camera is elsewhere. The ramp
// must be clear at both ends before it can retract.
export const EXTEND = .95, TRAVEL = 10.7, SERVICE = 2*EXTEND + TRAVEL;
// On the way out the rider is already facing the door after the arc.
export const EXIT_TRAVEL=TRAVEL-3+.4;
export const serviceTime=exit=>exit?2*EXTEND+EXIT_TRAVEL:SERVICE;
const smooth = x => x<=0?0:x>=1?1:x*x*(3-2*x);
export function rampFraction(t,exit=false) {
  return smooth(Math.min(t,serviceTime(exit)-t)/EXTEND);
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
  const end=serviceTime(a.exit);
  a.t=Math.min(end,a.t+dt);
  if(a.t>=end)bus.access=null;
  return true;
}
