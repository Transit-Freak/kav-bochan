// Driver assistance is sampled at simulation time. It is independent of
// camera visibility, pedestrian pools and the frame rate of the phone.
import * as T from 'three';
import {DRIVER_RIG,CAB_DOOR,cabHandle,aim,turn,twoBone} from './driver.js';
import {handInfo,FINGERS,poseFingers} from './fingers.js';
import {cabMotion,arrival,serviceTime,chairEnd,rampMotion,rampStance,rampReturn,landingWalk,aisleGait,CURB_START,CURB_READY,DECK_READY,beltMotion,bayStep,BAY_ENTRY_Z,AISLE_X as aisle,AISLE_Z as baseZ,BELT_TIME,CAB_TIME,CAB_TURN,KNEEL_TIME,LIFT,CLEAR,APPROACH,RETURN,REAR_Z,DOOR_Z} from './access.js';
import {bridgeHeight,curbHeight,SILL} from './manualRamp.js';

const V=(...a)=>new T.Vector3(...a),W=o=>o.getWorldPosition(V());
const PI=Math.PI,H=PI/2,X=V(1,0,0),Y=V(0,1,0);
const smooth=(t,a,b)=>T.MathUtils.smoothstep(t,a,b);
const mix=(a,b,t)=>a+(b-a)*t;
function path(t,keys){
  let i=1;
  while(i<keys.length-1&&t>keys[i][0])i++;
  const a=keys[i-1],b=keys[i],u=smooth(t,a[0],b[0]);
  return {x:mix(a[1],b[1],u),z:mix(a[2],b[2],u),yaw:mix(a[3],b[3],u),walk:Math.sin(PI*u)};
}
// Pose relative to the last doorway. The driver accompanies the rider
// from beside the bridge, never from inside the wheel path.
function threshold(t,exit,type,deck,lean,handle){
  const belt=beltMotion(t,exit,type);
  if(belt.active){
    const q=belt.local,place=bayStep(q,exit);
    return {...place.pose(place.move),floor:deck+.002,walk:0,place,
      dip:.055*smooth(q,.78,1.81)*(1-smooth(q,3.59,4.30)),
      bend:63*smooth(q,.89,1.92)*(1-smooth(q,3.59,4.25)),
      fasten:smooth(q,.99,1.89)*(1-smooth(q,3.54,4.13))};
  }
  const {fold,local}=rampMotion(t,exit,type);
  let p;
  if(local>=0&&local<LIFT){
    const pull=local-KNEEL_TIME;
    const rise=smooth(pull,2,2.82);
    const stance=rampStance(local,fold),{advance,crouch}=stance;
    const leanIn=smooth(local,.18,KNEEL_TIME+.596)*(1-smooth(pull,.85,2.3));
    p={x:fold?CURB_START+advance:aisle-advance,stance,
      z:fold?-.1:baseZ,yaw:fold?H:-H,walk:0,crouch,
      plant:smooth(local,0,.11)*(fold?1:smooth(LIFT-local,0,.11)),
      bend:leanIn*17+smooth(local,.15,KNEEL_TIME+.59)*53*(1-rise),
      hold:smooth(local,.09,.58)*(1-smooth(pull,2.13,2.71)),handle,gripTime:pull};
  }else if(fold&&local>=LIFT){
    // Once folded the driver steps across the small gap to the low floor.
    const u=(local-LIFT)/RETURN;
    p=exit?path(u,[[0,CURB_READY,-.1,H],[.78,aisle,baseZ,H],[1,aisle,baseZ,0]]):
      path(u,[[0,CURB_READY,-.1,H],[1,aisle,BAY_ENTRY_Z,H]]);
    if(!exit||u<.78){
      const progress=exit?u/.78:u;
      p.crossStep=4*progress;
      p.stance=rampReturn(progress,(exit?baseZ:BAY_ENTRY_Z)+.1);
      p.plant=1-smooth(progress,.956,1);
    }
    // The last key only turns in place. Playing a forward stride here
    // would kick the parked chair's drive wheel during the turn.
    if(exit&&u>=.78){
      p.walk=0;
      p.pivot=1-p.yaw/H;
    }
    p.crossing=1;
    p.slim=smooth(u,0,.087)*(1-smooth(u,.43,.64));
  }else if(fold||local<LIFT+CLEAR){
    const q=fold?local+APPROACH:local-LIFT;
    const landing=landingWalk(q,fold);
    p={...landing,landing,slim:fold?0:smooth(q,0,.22)*(1-smooth(q,.88,1.3))};
    if(!fold)p.crossing=-1;
  }else{
    p={x:-1.93,z:.99,yaw:-PI+.20,walk:0};
    p.watch=smooth(local,LIFT+CLEAR,LIFT+CLEAR+.4)*(1-smooth(t,chairEnd(exit,type)-.5,chairEnd(exit,type)));
  }
  // When the plate is moving, the driver must still be supported
  // by the pavement or the fixed interior floor.
  if(p.crossStep!=null)p.floor=mix(curbHeight(CURB_READY,lean),deck+.002,smooth(p.crossStep,.54,1.58));
  else if(fold&&local>=0)p.floor=mix(curbHeight(p.x,lean),deck+.002,smooth(p.x,-1.56,SILL));
  else p.floor=fold||p.watch!=null||p.landing&&p.z>.44?curbHeight(p.x,lean):bridgeHeight(p.x,lean,deck);
  return p;
}

function route(t,v,b,deck,lean,handle) {
  const type=b.type,exit=b.access.exit,end=serviceTime(exit,type),a=arrival(type);
  const back=t>end-a-CAB_TURN,clock=back?end-t:t;
  const delay=back?CAB_TURN:0;
  const offset=v.rear?v.rear.position.z+REAR_Z-DOOR_Z:0;
  const cab=cabMotion(clock,back);
  let p;
  if(clock<CAB_TIME+delay){
    // First clear the wheel and open the gate while still seated.
    // Turn the seat with the hips, then stand *in front* of its cushion.
    const {swivel,seatZ,rise,step,pivot}=cab;
    const yaw=-H*swivel-H*pivot-PI*cab.turn;
    const q=cab.pose-delay;
    const x=.74-.489*rise-.273*step-.025*pivot-(back ? .069*step*(1-pivot):0);
    const clear=smooth(q,3.64,4.06)*(1-smooth(q,4.48,5.08));
    // Clear the inside pull, then step slightly forward past the
    // first aisle seat. The return uses the opposite leading foot.
    const inset=back ? smooth(cab.pose,2.25,2.59)*(1-smooth(q,4.68,5.19)) :
      smooth(cab.pose,2.22,2.56)*(1-smooth(q,3.56,4.17));
    // Shift over the toes before standing. On return the hips reach
    // the cushion before the shoulders settle against the backrest.
    const weight=back?smooth(cab.pose,2.04,2.60)*(1-smooth(cab.pose,2.60,3.26)):
      smooth(cab.pose,2.15,2.68)*(1-smooth(cab.pose,2.68,3.33));
    p={x,z:seatZ+(back ? .026 : .060)*clear-.044*inset,yaw,seat:1-rise,walk:0,clock:cab.pose,back,q,
      bend:(back?15:21)*weight+(back?8:3)*Math.sin(PI*step),weight,
      floor:deck+.315*(1-smooth(q,3.55,4.18)),
      cabReach:cab.grab,
      tuck:smooth(cab.pose,.08,.55)*(1-smooth(cab.pose,3.05,3.7)),
      leftRelease:smooth(cab.pose,.23,.72)*(1-smooth(cab.pose,3.05,3.7)),
      slim:smooth(cab.pose,3.14,3.78)};
  }else if(clock<=a+delay){
    const u=(clock-delay-CAB_TIME)/(a-CAB_TIME);
    const v0=.395/(a-CAB_TIME);
    const r=(u<v0?u*u/(2*v0):u>1-v0?1-v0-(1-u)**2/(2*v0):u-v0/2)/(1-v0);
    const z=mix(4.594,offset+baseZ,r);
    const distance=4.594-offset-baseZ,steps=2*Math.round(distance/1.13);
    // Start the step up before the leading toe reaches the turntable.
    const joint=offset?smooth(-z,2.36,2.785)*(1-smooth(-z,5.245,5.67)):0;
    // Give the aisle-side shoulder a centimetre of clearance on
    // both passes. Blend it into the approach to the next row.
    const clearance=.01*smooth(z,1.13,1.55)*(1-smooth(z,1.72,2.01));
    const shoulderRoom=(back ? .012 : .008)*smooth(z,1.83,2.07)*(1-smooth(z,2.26,2.54))-
      .008*smooth(z,3.40,3.61)*(1-smooth(z,3.84,4.03));
    // Finish the turn in the last step regardless of bus length.
    const turnIn=smooth(clock-delay,a-.81,a);
    p={x:mix(-.047,0,smooth(4.594-z,.14,.42))+shoulderRoom-clearance+aisle*turnIn,z,
      narrow:smooth(4.594-z,.22,.74)*(1-smooth(4.594-z,3.24,3.72)),
      rearRows:offset ? smooth(-z,.83,1.43)*(1-smooth(-z,5.02,5.46)) : 0,
      floor:deck+.338*joint,
      stride:distance/steps,phase:steps*(back?1-r:r),steps,back,offset,
      plant:smooth(u,0,.043)*(1-smooth(u,.957,1)),
      slim:1-smooth(clock-delay,a-.64,a),
      yaw:back?0:-PI+H*turnIn,
      walk:smooth(u,0,v0)*(1-smooth(u,1-v0,1))};
  }else {
    p=threshold(t,exit,type,deck,lean,handle);
    p.z+=offset;
    if(p.handle)p.handle.z+=offset;
  }
  if(b.access.turn!=null)p.yaw=-H*(1-b.access.turn);
  // Blend the yaw across the articulation instead of snapping to
  // the rear section as the driver crosses its pivot.
  if(v.rear){
    const dz=p.z-v.rear.position.z;
    p.jointYaw=v.rear.rotation.y*(smooth(-dz,-.5,.5)-(dz<0?1:0));
    p.inRear=dz<0;
  }
  // On electric and articulated buses the validator protrudes into the turn
  // immediately outside the cab. Keep the shoulder on the aisle side.
  if((offset||type==="elec")&&(p.clock!=null||p.stride)){
    p.x+=.033*(1-smooth(4.594-p.z,.10,.47))*cab.pivot;
  }
  p.cab=cab;
  return p;
}

export function makeHelper(people){
  if(!DRIVER_RIG)return null;
  const vi=people.variants.findIndex(v=>v.gltf===DRIVER_RIG.gltf);
  if(vi<0)return null;
  const clips=people.variants[vi].gltf.animations;
  if(!clips.some(a=>/walk/i.test(a.name))||!clips.some(a=>/idle/i.test(a.name)))return null;
  const w=people.makeWalker(vi);
  w.obj.name='RampAssistant';w.obj.matrixAutoUpdate=false;
  w.blob.visible=false;
  w.idle=w.mixer.clipAction(w.idleClip).play();
  w.restPose=Array.from(w.bones.values(),b=>[b,b.quaternion.clone()]);
  w.seated=w.restPose.map(([b])=>[b,DRIVER_RIG.quats.get(b.name)]).filter(e=>e[1]);
  return w;
}

// Work in a pelvis-centred frame so the same IK works on both sides
// of the hinge and when the rear section turns relative to the cab.
function reach(w,side,point,weight,down,pole,grip=0,direction,palm){
  const get=n=>w.bones.get(side+n);
  const a=get('Arm'),b=get('ForeArm'),c=get('Hand'),f=get('HandFinger1');
  const save=[a,b,c].map(o=>o.quaternion.clone());
  const dir=direction||(down?V(0,-.89,.455-.77*grip).normalize():point.clone().sub(W(a)).normalize());
  const target=point.clone().addScaledVector(dir,-W(c).distanceTo(W(f))-.012);
  const sign=side==='Right'?-1:1;
  twoBone(a,b,c,target,pole||V(.28*sign,down ? .05 : -.7,-.75));
  aim(c,f,W(c).add(dir));
  if(palm){
    const info=handInfo(w.inner,side);
    if(info){
      const normal=info.palm.clone().applyQuaternion(f.getWorldQuaternion(new T.Quaternion()));
      normal.projectOnPlane(dir).normalize();
      palm.projectOnPlane(dir).normalize();
      turn(c,dir,T.MathUtils.radToDeg(Math.atan2(V().crossVectors(normal,palm).dot(dir),normal.dot(palm))));
    }
  }
  [a,b,c].forEach((o,i)=>o.quaternion.slerp(save[i],1-weight));
}
// Cache intermediate finger poses so gripping never snaps from open
// to a fist in a single frame, even when the animation is scrubbed.
function gripTable(b){
  const a=FINGERS.relaxed;
  return Array.from({length:41},(_,i)=>{
    const t=i/40;
    return {add:mix(a.add,b.add,t),thumb:mix(a.thumb,b.thumb,t),
      curl:a.curl.map((row,j)=>row.map((v,k)=>mix(v,b.curl[j][k],smooth(t,j*.036,1-(3-j)*.029))))};
  });
}
const grips=gripTable(FINGERS.wrap);
// The short little finger hooks less deeply around the 24 mm bar.
// Leave the original column and belt grips intact at full closure.
const ring=gripTable({add:1,thumb:26,curl:[[-4,74,58],[12,92,47],[12,70,60],[-12,52,61]]});
const grasp=(value,table=grips)=>table[Math.round(40*smooth(value,.42,.98))];
// Keep the ankle in ground orientation while the upper leg and knee
// are solved. Ease into the neighbouring pose at the ends of a walk.
function plantFoot(l,target,yaw,pitch,pole,weight){
  const blend=weight<1?[l.up,l.knee,l.foot]:null;
  const rest=blend?.map(b=>b.quaternion.clone());
  const sole=l.foot.getWorldQuaternion(new T.Quaternion());
  sole.premultiply(new T.Quaternion().setFromAxisAngle(X,pitch));
  if(yaw)sole.premultiply(new T.Quaternion().setFromAxisAngle(Y,yaw));
  twoBone(l.up,l.knee,l.foot,target,V(pole,0,1));
  l.foot.quaternion.copy(l.foot.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(sole));
  if(blend)blend.forEach((b,k)=>b.quaternion.slerp(rest[k],1-weight));
}
// Align the grip across the bar, using the knuckle row of the actual rig.
// Keep the current elbow plane and rotate the wrist about the grip centre,
// so solving for the hand never moves the ramp, shoulder, feet or chair.
function holdRing(w,target,t){
  const contact=smooth(t,.36,.60)*(1-smooth(t,1.83,2.04));
  if(!contact)return;
  const info=handInfo(w.inner,'Right');
  if(!info)return;
  const bone=name=>w.bones.get('Right'+name);
  const upper=bone('Arm'),elbow=bone('ForeArm'),hand=bone('Hand'),row=bone('HandFinger1');
  upper.updateWorldMatrix(true,true);
  const angle=mix(.28,-.16,smooth(t,1.40,1.87));
  const direction=q=>new T.Quaternion().setFromRotationMatrix(
    new T.Matrix4().makeBasis(q[0],q[1],V().crossVectors(q[0],q[1])));
  const along=info.dm.clone().transformDirection(row.matrixWorld);
  const inward=info.palm.clone().transformDirection(row.matrixWorld);
  const dest=direction([V(0,-Math.cos(angle),Math.sin(angle)),V(0,-Math.sin(angle),-Math.cos(angle))]);
  const rotate=dest.multiply(direction([along,inward]).invert());
  const centre=V();
  for(const finger of info.fingers)centre.addScaledVector(finger.m,.25);
  centre.applyMatrix4(row.matrixWorld).addScaledVector(along,.010).addScaledVector(inward,.020);
  const solution=W(hand).sub(centre).applyQuaternion(rotate).add(target);
  const orientation=rotate.multiply(hand.getWorldQuaternion(new T.Quaternion()));
  const prior=[upper,elbow,hand].map(b=>b.quaternion.clone());
  twoBone(upper,elbow,hand,solution,W(elbow).sub(W(upper)).normalize());
  hand.quaternion.copy(elbow.getWorldQuaternion(new T.Quaternion()).invert().multiply(orientation));
  [upper,elbow,hand].forEach((b,i)=>b.quaternion.slerp(prior[i],1-contact));
}
export function poseHelper(w,v,b,deck,lean,handle,chair){
  const t=b.access.t,p=route(t,v,b,deck,lean,handle);
  w.obj.visible=true;w.obj.matrix.identity();w.obj.updateMatrixWorld(true);
  for(const [bone,q] of w.restPose)bone.quaternion.copy(q);
  w.inner.position.set(0,0,0);
  // The aisle stride is solved below. Layering the full walking clip on
  // top of it also rocks the spine and doubles the shoulder motion.
  const clipWeight=(p.stride||p.landing||p.crossStep!=null)?0:p.walk;
  w.idle.setEffectiveWeight(1-clipWeight);
  w.walkAct.setEffectiveWeight(clipWeight);
  w.mixer.setTime(t*1.24);
  for(const [bone,q] of w.restPose)q.copy(bone.quaternion);
  // The steering grip also curls the three legacy finger joints.
  // Release those before moving the wrists off the rim.
  if(p.seat)for(const [bone,q] of w.seated){
    const grip=/FingerBase|HandFinger1|^[LR]Thumb/.test(bone.name);
    const release=bone.name.startsWith('L')?p.leftRelease:p.tuck;
    bone.quaternion.slerp(q,p.seat*(grip?1-release:1));
  }
  w.inner.updateMatrixWorld(true);
  const hip=W(w.hips),c=p.crouch||0;
  const phase=p.phase||0;
  const height=p.stride?mix(hip.y,.917+.012*Math.cos(2*PI*phase),p.walk):
    mix(hip.y,.555,p.seat||0)-.512*c-(p.stance?.dip||p.dip||0);
  w.inner.position.set(-hip.x,height-hip.y,-hip.z);
  w.inner.updateMatrixWorld(true);
  const B=n=>w.bones.get(n);
  if(p.bend){
    turn(B('LowerBack'),X,.64*p.bend);
    turn(B('Spine'),X,.36*p.bend);
    if(c){
      turn(B('Spine'),V(0,0,1),10*c);
      turn(B('LowerBack'),Y,16*c);
      turn(B('Neck'),Y,-13*c);
    }
    turn(B('Neck'),X,-(p.handle ? .46 : .22)*p.bend);
    if(p.handle)turn(B('Head'),X,-.09*p.bend);
    if(p.place)turn(B('Neck'),X,-.11*p.bend);
  }
  if(p.stride){
    // The outside foot follows the last turn. Keep shoulder motion in
    // counterphase and let the eyes lead the turn toward the rear door.
    const swing=Math.sin(PI*phase)*p.walk;
    const shift=.0075*Math.sin(PI*phase)*p.walk;
    p.x+=Math.cos(p.yaw)*shift;
    p.z-=Math.sin(p.yaw)*shift;
    const angle=p.narrow*p.walk*5.2;
    const glance=p.back?0:Math.sin(PI*smooth(phase,p.steps-1.48,p.steps));
    turn(B('Spine'),Y,angle+3.25*swing+5*glance);
    turn(B('Spine'),X,2.1*p.walk);
    turn(B('Neck'),Y,-angle*.9-3*swing+21*glance);
    turn(B('Head'),X,5*glance);
    const feet=aisleGait(phase,p.steps,p.stride,p.back);
    for(let i=0;i<2;i++){
      const l=w.legs[i],f=feet[i],z=f.z+p.offset;
      const level=p.offset ? .338*smooth(-z,2.36,2.785)*(1-smooth(-z,5.245,5.67)):0;
      const goal=V(f.x-p.x,(i ? .091 : .095)+f.up+level+deck-p.floor,z-p.z).applyAxisAngle(Y,-p.yaw);
      plantFoot(l,goal,f.yaw-p.yaw,0,i?-.04:.04,p.plant);
    }
  }
  if(!p.stride&&p.slim&&p.walk)turn(B('Spine'),Y,19*p.slim*p.walk);
  if(p.pivot){
    // Plant the outside foot, set the inside foot, then follow with
    // the other one. The ankle and toes turn together in deck space.
    for(let i=0;i<2;i++){
      const l=w.legs[i],step=i?smooth(p.pivot,.4,1):smooth(p.pivot,0,.6);
      const yaw=H*(p.pivot-step);
      const goal=W(l.foot).applyAxisAngle(Y,yaw);
      goal.y+=.033*Math.sin(PI*step);
      const dir=W(l.toe).sub(W(l.foot)).applyAxisAngle(Y,yaw);
      twoBone(l.up,l.knee,l.foot,goal,V(i?-.05:.05,0,1));
      aim(l.foot,l.toe,W(l.foot).add(dir));
    }
  }
  if(p.clock!=null){
    const q=p.clock,walk=p.q;
    // Follow the moving pull with the shoulders, then lead the seat
    // with the gaze. Do not rotate the whole seated rig as a unit.
    const glance=p.cab.look,lead=Math.sin(PI*p.cab.swivel)*(p.back?1:-1);
    turn(B('Spine'),Y,-6*glance+5*lead);
    turn(B('Spine'),X,2.5*glance);
    turn(B('Head'),Y,(-8+17*p.cab.door)*glance+9*lead);
    const lookAhead=Math.sin(PI*p.cab.pivot)*(p.back?1:-1);
    turn(B('Neck'),Y,-26*glance+18*lookAhead+(p.back?25*Math.sin(PI*p.cab.turn):0));
    // Lead the seat swivel with a glance into the opening, and look
    // down at the step before transferring weight.
    const scan=smooth(q,p.back?1.37:.90,p.back?2.07:1.48)*
      (1-smooth(q,p.back?2.07:1.48,p.back?2.48:2.32));
    turn(B('Neck'),Y,(p.back?15:-22)*scan);
    turn(B('Head'),X,7*glance+6*scan+7*p.weight+13*Math.sin(PI*p.cab.step));
    turn(B('Spine'),Y,(p.back?3:-4)*scan);
    for(let i=0;i<2;i++){
      const l=w.legs[i],side=i?-1:1;
      const plant=smooth(q,i ? .08 : .47,i ? .57 : .91)*(1-smooth(walk,4.55,5.21));
      if(!plant)continue;
      // Clear the pedal first. Step around the swivel with the toes
      // following the knees, then plant both feet to stand.
      const step=i?smooth(walk,3.95,4.57):smooth(walk,3.34,3.97);
      const shift=smooth(q,i?1.78:2.06,i?2.23:2.49);
      const level=.315*(1-smooth(step,p.back ? .52 : .59,1))-(p.floor-deck);
      const goal=V(side*mix(.114,.08,smooth(q,2.04,2.53))+(i?0:.041*(1-p.cab.swivel)),
        .094+level+.011*(1-shift)+.052*Math.sin(PI*step)+.036*Math.sin(PI*shift),
        p.x-mix(.249,p.back?-.095:-.026,p.back?smooth(step,0,.74):step));
      goal.z=mix(.289+.197*shift,goal.z,smooth(q,2.21,2.59));
      if(!i)goal.y+=.052*Math.sin(PI*smooth(p.cab.swivel,.035,.56));
      if(p.back){
        goal.z*=(1-2*p.cab.turn);
        goal.y+=.056*Math.sin(PI*smooth(q,i?3.31:3.61,i?3.78:4.09))
          +.048*Math.sin(PI*smooth(q,i?3.95:4.21,i?4.37:4.57));
      }
      // Turn in four short placements. Keep the supporting toe facing
      // its planted heading instead of sliding both shoes together.
      let toeYaw=0;
      if(p.back&&p.cab.turn>0&&p.cab.turn<1){
        const t=1-p.cab.turn;
        const foot=.5*(smooth(t,i?0:.22,i ? .28 : .5)+smooth(t,i ? .5 : .72,i ? .78 : 1));
        toeYaw=PI*(foot-t);
        goal.applyAxisAngle(Y,toeYaw);
      }
      const target=W(l.foot).lerp(goal,plant);
      if(i)target.y+=.058*Math.sin(PI*smooth(q,.08,.57));
      twoBone(l.up,l.knee,l.foot,target,V(side*.05+(i ? .27 : 0)*Math.sin(PI*step),.62,1));
      const flat=V(side*.065,-.24+.345*(1-shift),1).applyAxisAngle(Y,toeYaw).normalize();
      aim(l.foot,l.toe,W(l.foot).add(W(l.toe).sub(W(l.foot)).normalize().lerp(flat,plant)));
    }
  }
  if(p.crossStep!=null)turn(B('Spine'),Y,3.5*Math.sin(PI*p.crossStep)*p.walk);
  if(p.place){
    // Interpolate the shoes in deck space. One sole supports the
    // driver while the other steps across and changes heading.
    const {pose,move,lead}=p.place,now=pose(move);
    for(let i=0;i<2;i++){
      const l=w.legs[i],first=i===lead;
      const u=first?smooth(move,0,.5):smooth(move,.5,1);
      const at=pose(u),angle=at.yaw-now.yaw;
      const goal=W(l.foot).applyAxisAngle(Y,angle);
      goal.add(V(at.x-now.x,p.dip+.046*Math.sin(PI*u),at.z-now.z).applyAxisAngle(Y,-now.yaw));
      const dir=W(l.toe).sub(W(l.foot)).applyAxisAngle(Y,angle);
      twoBone(l.up,l.knee,l.foot,goal,V(i?-.06:.06,0,1));
      aim(l.foot,l.toe,W(l.foot).add(dir));
    }
    turn(B('Neck'),Y,12*Math.sin(PI*move)*(lead?-1:1));
  }
  if(p.landing){
    const {feet,look,swing}=p.landing;
    turn(B('Neck'),Y,24*look);
    turn(B('Spine'),Y,10*look-3*swing);
    turn(B('Spine'),X,3*p.walk);
    for(let i=0;i<2;i++){
      const l=w.legs[i],side=i?-1:1;
      const [x,z,yaw,up=0]=feet[i];
      const level=(z>.44?curbHeight:bridgeHeight)(x,lean,deck)-p.floor;
      const pad=z<.44&&x<SILL&&x>-2.14?(x<-1.9 ? .031 : .012):0;
      const target=V(x-p.x,(i ? .091 : .095)+up+level+pad,z-p.landing.z).applyAxisAngle(Y,-p.yaw);
      const slope=Math.atan2(bridgeHeight(x+.08,lean,deck)-bridgeHeight(x-.08,lean,deck),.16);
      plantFoot(l,target,yaw-p.yaw,-slope*Math.sin(yaw),side*.05,p.plant);
    }
  }
  if(p.stance){
    // Solve in the fixed ground frame. The pavement is level in world
    // space even when the kneeling bus tilts toward the curb.
    const {advance,feet}=p.stance;
    for(let i=0;i<2;i++){
      const l=w.legs[i],{side,forward,roll,up,pad=0,board=0}=feet[i];
      const z=forward-advance,tilt=p.yaw>0?lean*(1-board):0;
      const target=V(side,(i ? .091 : .095)+.088*roll+(up+pad),z);
      if(p.crossStep!=null){
        const floor=mix(curbHeight(p.x+z,lean),deck+.002,board);
        target.y+=floor-p.floor;
      }else target.y-=z*Math.tan(tilt);
      plantFoot(l,target,0,tilt+.63*roll,i?-.072-.185*roll:.072,p.plant);
    }
  }
  // Sample the animated soles on the landing and across the hinge.
  // The curb, sloped plate and folded handle have different heights.
  if(p.stance||p.crossing||(p.walk && p.clock==null)){
    const v=V(),cos=Math.cos(p.yaw),sin=Math.sin(p.yaw);
    let lift=0;
    w.inner.updateMatrixWorld(true);
    for(const {mesh,indices} of w.shoes)for(const i of indices){
      mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);
      const x=p.x+v.x*cos+v.z*sin;
      let surface=p.stance&&p.yaw>0?curbHeight(x,lean):p.floor;
      if(p.landing&&(!p.crossing||p.landing.z+v.z*cos-v.x*sin>.44))surface=curbHeight(x,lean);
      else if(p.crossing){
        const d=p.crossing<0?SILL-x:x-SILL;
        surface=p.crossing<0?bridgeHeight(x,lean,deck):x>=SILL?deck+.002:curbHeight(x,lean);
        if(Math.abs(d)<.051)surface=deck+.021;
        else if(d>=0&&d<.9)surface+=d>.68 ? .031 : .01;
      }
      lift=Math.max(lift,surface+.003-p.floor-v.y);
    }
    p.floor+=Math.min(.095,lift);
  }
  const local=pt=>pt.clone().sub(V(p.x,p.floor,p.z)).applyAxisAngle(Y,-p.yaw);
  if(p.hold){
    const over=smooth(p.gripTime,1.36,1.92);
    const release=smooth(p.gripTime,1.85,2.39);
    const lift=.036*(1-smooth(p.gripTime,.59,.785))+.017*over+.097*smooth(p.gripTime,1.84,2.19);
    const target=local(p.handle).add(V(0,lift,0));
    // Route the wrist between the knees before lowering it to the ring.
    const approach=1-smooth(p.gripTime,-.25,.57);
    target.z+=.394*approach;
    target.y+=.248*approach;
    target.x+=.056*approach;
    // Ease out via the side of the hip. Avoid following the free edge
    // through the second half of its arc once the ring is released.
    target.lerp(V(-.244,height+.092,.235),release);
    const inside=1-smooth(p.gripTime,.98,1.36);
    reach(w,'Right',target,p.hold,true,V(-.51+.92*inside,.05,-.75+.52*over-.38*release),over*(1-release));
  }
  if(c){
    reach(w,'Left',W(B('LeftLeg')).add(V(.117,.128,.046)),c,true,V(.42,-.45,-.86),0,
      V(-.12,-.41,.81).normalize(),V(0,-1,0));
  }
  if(p.tuck||p.slim||p.stride||p.landing||p.watch!=null){
    const stride=.047*Math.sin(p.crossStep!=null?PI*p.crossStep:t*1.24*2*PI/w.walkAct.getClip().duration);
    for(const [side,k] of [['Left',1],['Right',-1]]){
      if(p.tuck){
        const release=k>0?p.leftRelease:p.tuck;
        const lift=Math.sin(PI*release)*(1-smooth(p.clock,.77,1));
        const settle=smooth(p.clock,.51,.94);
        const lower=smooth(p.clock,k<0?2.13:2.36,3.34);
        const rest=smooth(p.clock,k<0?1.12:.84,k<0?1.76:1.59)*(1-lower);
        const hand=V(k*(.166+.047*lift+.064*lower),height+.304+.203*lift-.100*settle-.227*lower,
          .207+.089*lift+.075*settle-.073*lower);
        // Relax the free wrist during the swivel instead of holding
        // the two hands level in mid-air.
        hand.y-=rest*(k<0 ? .026 : .037);
        hand.z+=rest*(k<0 ? -.009 : .022);
        hand.x+=k*.054*rest;
        const dir=V(-k*.10,-.68+.52*settle-.79*lower,.74+.24*settle-.57*lower).normalize();
        if(k>0){
          // Bring the free hand back inside the rim without trapping
          // the wrist against the shirt as the steering column tilts.
          const rim=smooth(p.clock,.51,.67)*(1-smooth(p.clock,.81,1.18));
          hand.z-=.058*rim;
          hand.x+=.028*rim;
        }
        const away=smooth(p.clock,.54,.94)*(1-smooth(p.clock,1.38,1.95));
        const pole=V(k*(.23-.08*lift+.27*away+.095*smooth(p.clock,2.23,2.6)),-.7,-.75);
        const palm=V(-k*(.26+.75*lower),lower-1,0);
        if(k<0){
          const liftOff=smooth(p.clock,.29,.49)*(1-smooth(p.cabReach,.07,.36))*
            (1-smooth(p.clock,.69,.86));
          hand.x-=.033*liftOff;
          pole.x-=.15*liftOff;
        }
        if(k<0&&p.cabReach){
          const th=p.cab.door*CAB_DOOR.open;
          const grip=local(cabHandle(th));
          const along=V(-.58,-.14,.80).normalize();
          grip.add(V(.024,.002,.027));
          // Draw the fingers clear of the stile before moving inboard.
          hand.z-=.104*p.cab.door*Math.sin(PI*p.cabReach);
          hand.lerp(grip,p.cabReach);
          // Keep the elbow outside the rib cage as the hand crosses
          // between the steering wheel and the closed gate.
          const clear=(1-p.cab.door)*Math.sin(PI*p.cabReach);
          hand.x-=.005*clear;
          hand.z+=.054*clear;
          pole.x-=.34*clear;
          dir.lerp(along,p.cabReach).normalize();
          pole.lerp(V(-.35,-1,-.46),p.cabReach);
          palm.lerp(V(-.63,0,-.78),p.cabReach);
        }
        reach(w,side,hand,release,false,pole,0,dir,palm);
      }
      if(p.stride||p.clock!=null){
        const swing=-k*Math.sin(PI*phase)*p.walk;
        const stride=p.stride?p.walk:0;
        // Leave the hands low and free beside the pockets. Carry the
        // wrists just forward in the tight rows between the seat backs.
        const narrow=p.stride ? (p.narrow+p.rearRows)*stride : 0;
        const rear=p.rearRows||0;
        // Slip the sleeve past the pull on the open gate on the
        // return step up to the driving platform.
        const gate=k<0&&p.clock!=null&&p.back ?
          smooth(p.q,3.39,3.76)*(1-smooth(p.q,4.12,4.46)) : 0;
        const stepUp=k<0&&p.clock!=null&&p.back?smooth(p.q,3.44,3.86)*(1-smooth(p.q,4.15,4.47)):0;
        // Keep a free hand clear of the high knee on the articulated
        // platform, on both the ascent and the descent.
        const overJoint=p.offset?Math.max(
          smooth(-p.z,1.75,2.18)*(1-smooth(-p.z,2.89,3.35)),
          smooth(-p.z,4.72,5.12)*(1-smooth(-p.z,5.81,6.26))):0;
        const atDoor=p.stride&&p.back?1-smooth(4.594-p.z,.04,.55):0;
        const pivot=Math.sin(PI*p.cab.turn);
        const balance=p.clock!=null?k*(p.back?-1:1)*Math.sin(PI*p.cab.step):0;
        const hand=V(k*(.202+.053*stride-.034*narrow-.016*rear-.007*gate),height+.028-.030*stride+.013*narrow+.013*swing+.117*stepUp+.034*atDoor+.054*pivot+.023*balance+.145*overJoint,
          .275-.068*stride+.074*narrow+.032*rear+.057*swing+.030*gate+.043*balance-.056*atDoor*smooth(swing,-.3,.3)-.055*pivot);
        const dir=V((-.17+.14*p.walk)*k,-.75,.66-.28*stride+.10*swing).normalize();
        reach(w,side,hand,Math.max(p.slim,p.walk),false,V(k*(.275+.070*stride-(k>0 ? .046 : .165)*narrow+(k>0 ? -.029 : .077)*rear-.040*gate),-.32,-1),0,dir,V(-k,-.18,.08));
      }else if(p.landing||p.watch!=null){
        const waiting=p.watch!=null;
        const weight=waiting?1:p.landing.arms;
        const swing=waiting?0:k*p.swing;
        const hand=V(k*(.265+.023*p.walk)+(k<0 ? -.022*p.walk : 0),height-.106+.018*p.walk,
          .069+.118*(p.slim||0)-.078*swing);
        reach(w,side,hand,weight,true,V(k*.42,-.1,-1),0,
          V(-k*.093,-1,.13-.17*swing).normalize(),V(-k,-.1,.095));
      }else if(p.slim){
        const clear=k>0&&p.crossStep!=null ? .043*(1-smooth(p.crossStep,.45,.96)) : 0;
        reach(w,side,V(k*(.25+clear),height-.096,.154+.045*p.walk+k*stride),p.slim,true,
          V(k*.32,0,-1),0,V(k*.13,-1,.25).normalize(),V(-k,0,.1));
      }
    }
  }
  if(chair&&(p.fasten||p.watch)){
    const inv=(p.inRear?v.rear:v.obj).matrixWorld.clone().invert();
    const relative=obj=>{
      const point=V().setFromMatrixPosition(obj.matrixWorld).applyMatrix4(inv);
      if(p.inRear)point.z+=v.rear.position.z;
      return local(point);
    };
    if(p.fasten){
      const tongue=relative(chair.getObjectByName('Tongue'));
      const lift=.161*(1-p.fasten);
      // Arc around the thigh on reach and release. The tongue stays
      // locked to the grip while the buckle is moving.
      tongue.add(V(.042+.126*Math.sin(PI*p.fasten),.034+lift,.018-lift*.35));
      reach(w,'Left',tongue,p.fasten,true);
      // Keep the free hand on the outside of the working knee.
      reach(w,'Right',W(B('RightLeg')).add(V(-.152,.119,.101)),p.fasten,true,
        V(-.48,-.13,-.69),0,V(-.07,-.87,.46).normalize(),V(1,0,.12));
    }
    if(p.watch){
      const r=relative(chair);
      turn(B('Neck'),Y,p.watch*T.MathUtils.clamp(Math.atan2(r.x,r.z)*40,-46,46));
      turn(B('Head'),X,13*p.watch);
    }
  }
  w.inner.userData.fingerPose={
    Left:grasp(p.fasten||0),
    Right:p.hold?grasp(smooth(p.gripTime,.49,.78)*(1-smooth(p.gripTime,1.79,2.04)),ring):grasp(p.cabReach||0)
  };
  poseFingers(w.inner);
  if(p.handle&&p.hold)holdRing(w,local(p.handle),p.gripTime);
  const basis=w.obj.matrix.makeRotationY(p.yaw+(p.jointYaw||0)).setPosition(p.x,p.floor,p.z);
  if(p.inRear){
    basis.elements[14]-=v.rear.position.z;
    basis.premultiply(v.rear.matrixWorld);
  }else basis.premultiply(v.obj.matrixWorld);
  w.obj.updateMatrixWorld(true);
  // Follow the head in world space, including the articulated floor.
  // Keep the eye just in front of the face. Only the camera follows a
  // target, never the hand IK or the wheelchair's world transform.
  if(b.ctl?.drv){
    const forward=V(0,0,1).transformDirection(basis);
    const eye=W(B('Head')).addScaledVector(forward,.106);
    eye.y+=.091;
    const aimAt=(point,weight)=>{
      if(weight>0)forward.lerp(point.sub(eye).normalize(),weight).normalize();
    };
    forward.y-=.195;
    if(p.cab.look)aimAt(cabHandle(p.cab.door*CAB_DOOR.open).applyMatrix4(v.obj.matrixWorld),p.cab.look*.82);
    if(p.handle&&p.hold)aimAt(local(p.handle).applyMatrix4(basis),p.hold*.96*(1-smooth(p.gripTime,1.94,2.5)));
    if(chair&&p.watch)aimAt(V(0,1.1,.12).applyMatrix4(chair.matrixWorld),p.watch);
    if(chair&&p.fasten)aimAt(W(chair.getObjectByName('Tongue')),p.fasten*.94);
    v.obj.userData.serviceEye={eye,forward:forward.normalize(),limit:b.walkround?.limit??b.access.limit??-1};
  }
  if(v.column)v.column.rotation.x=.53*p.cab.column;
  if(v.driverSeat){
    v.driverSeat.rotation.y=-H*p.cab.swivel;
    v.driverSeat.position.z=p.cab.seatZ;
  }
  if(v.gate)v.gate.rotation.y=p.cab.door*CAB_DOOR.open;
}
