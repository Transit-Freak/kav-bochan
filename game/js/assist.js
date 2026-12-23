// Driver assistance is sampled at simulation time. It is independent of
// camera visibility, pedestrian pools and the frame rate of the phone.
import * as T from 'three';
import {DRIVER_RIG,CAB_DOOR,cabHandle,aim,turn,twoBone} from './driver.js';
import {FINGERS,poseFingers} from './fingers.js';
import {cabMotion,arrival,serviceTime,chairEnd,rampMotion,beltMotion,BELT_TIME,CAB_TIME,LIFT,CLEAR,APPROACH,RETURN,REAR_Z,DOOR_Z} from './access.js';
import {bridgeHeight,curbHeight,SILL} from './manualRamp.js';

const V=(...a)=>new T.Vector3(...a),W=o=>o.getWorldPosition(V());
const PI=Math.PI,H=PI/2,X=V(1,0,0),Y=V(0,1,0);
const smooth=(t,a,b)=>T.MathUtils.smoothstep(t,a,b);
const mix=(a,b,t)=>a+(b-a)*t;
const aisle=-.07,baseZ=.15;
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
    // Work from the aisle beside the knees. At each end of this
    // detour match the exact heading of the walk or the ramp action.
    const q=belt.local,move=smooth(q,0,1.13)*(1-smooth(q,4.12,BELT_TIME));
    const yaw=mix(exit?-H:0,.89,move);
    return {x:mix(aisle,.112,smooth(move,.28,1)),z:mix(baseZ,-.185,move),yaw,
      floor:deck+.002,walk:.43*Math.sin(PI*move),
      bend:68*smooth(q,.89,1.92)*(1-smooth(q,3.51,4.19)),
      fasten:smooth(q,.92,1.85)*(1-smooth(q,3.5,4.18))};
  }
  const {fold,local}=rampMotion(t,exit,type);
  let p;
  if(local>=0&&local<LIFT){
    const lift=smooth(local,1.37,2.115),rise=smooth(local,2,2.82);
    const crouch=smooth(local,.02,.593)*(1-smooth(local,.94,1.92));
    const leanIn=smooth(local,.08,.596)*(1-smooth(local,.85,1.93));
    p={x:fold?mix(-2.442,-1.599,lift):mix(aisle,-.899,lift),
      z:fold?-.1:baseZ,yaw:fold?H:-H,walk:0,crouch,
      bend:leanIn*44+smooth(local,.05,.59)*55*(1-rise),
      hold:smooth(local,.22,.59)*(1-smooth(local,2.027,2.369)),handle,step:lift,gripTime:local};
  }else if(fold&&local>=LIFT){
    // Once folded the driver steps across the small gap to the low floor.
    const u=(local-LIFT)/RETURN;
    p=path(u,[[0,-1.599,-.1,H],[.78,aisle,baseZ,H],[1,aisle,baseZ,0]]);
    p.crossing=1;
    p.slim=smooth(u,0,.14)*(1-smooth(u,.43,.64));
  }else if(fold){
    p=path(local+APPROACH,[[0,-1.93,.99,-PI+.13],[1.08,-2.442,-.1,-PI],[APPROACH,-2.442,-.1,-3*H]]);
  }else if(local<LIFT+CLEAR){
    p=path(local-LIFT,[[0,-.899,baseZ,-H],[1.32,-2.015,.095,-H],[1.68,-2.035,.19,-.14],[2.43,-1.93,.945,-.42],[CLEAR,-1.93,.99,-PI+.13]]);
    p.crossing=-1;
    p.slim=smooth(local,LIFT,LIFT+.22)*(1-smooth(local,LIFT+.88,LIFT+1.3));
  }else{
    p={x:-1.93,z:.99,yaw:-PI+.13,walk:0};
    p.watch=smooth(local,LIFT+CLEAR,LIFT+CLEAR+.4)*(1-smooth(t,chairEnd(exit,type)-.5,chairEnd(exit,type)));
  }
  // When the plate is moving, the driver must still be supported
  // by the pavement or the fixed interior floor.
  if(fold&&local>=0)p.floor=mix(curbHeight(p.x,lean),deck+.002,smooth(p.x,-1.56,SILL));
  else p.floor=bridgeHeight(p.x,lean,deck);
  return p;
}

function route(t,v,b,deck,lean,handle) {
  const type=b.type,exit=b.access.exit,end=serviceTime(exit,type),a=arrival(type);
  const back=t>end-a,clock=back?end-t:t;
  const offset=v.rear?v.rear.position.z+REAR_Z-DOOR_Z:0;
  const cab=cabMotion(clock);
  let p;
  if(clock<CAB_TIME){
    // First clear the wheel and open the gate while still seated.
    // Turn the seat with the hips, then stand *in front* of its cushion.
    const {swivel,seatZ,rise,step,pivot}=cab;
    const yaw=-H*swivel+(back?H:-H)*pivot;
    const x=.74-.489*rise-.273*step-.025*pivot;
    const clear=smooth(clock,3.64,4.06)*(1-smooth(clock,4.48,5.08));
    p={x,z:seatZ+.060*clear,yaw,seat:1-rise,walk:0,clock,
      bend:19*Math.sin(PI*rise),floor:deck+.315*(1-smooth(clock,3.55,4.18)),
      cabReach:smooth(clock,.39,.78)*(1-smooth(clock,1.01,1.37)),
      tuck:smooth(clock,.08,.55)*(1-smooth(clock,3.05,3.7)),
      slim:smooth(clock,3.14,3.78)};
  }else if(clock<=a){
    const u=(clock-CAB_TIME)/(a-CAB_TIME);
    const v0=.105;
    const r=(u<v0?u*u/(2*v0):u>1-v0?1-v0-(1-u)**2/(2*v0):u-v0/2)/(1-v0);
    const z=mix(4.594,offset+baseZ,r);
    const joint=offset?smooth(-z,2.48,2.905)*(1-smooth(-z,5.245,5.67)):0;
    p={x:mix(-.047,0,smooth(r,.057,.142))+aisle*smooth(u,.87,1),z,
      floor:deck+.338*joint,
      slim:1-smooth(u,.84,1),
      yaw:back?0:-PI+H*smooth(u,.84,1),
      walk:smooth(u,0,v0)*(1-smooth(u,1-v0,1))};
  }else {
    p=threshold(t,exit,type,deck,lean,handle);
    p.z+=offset;
    if(p.handle)p.handle.z+=offset;
  }
  // Blend the yaw across the articulation instead of snapping to
  // the rear section as the driver crosses its pivot.
  if(v.rear){
    const dz=p.z-v.rear.position.z;
    p.jointYaw=v.rear.rotation.y*(smooth(-dz,-.5,.5)-(dz<0?1:0));
    p.inRear=dz<0;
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
function reach(w,side,point,weight,down,pole,grip=0){
  const get=n=>w.bones.get(side+n);
  const a=get('Arm'),b=get('ForeArm'),c=get('Hand'),f=get('HandFinger1');
  const save=[a,b,c].map(o=>o.quaternion.clone());
  const dir=down?V(0,-.89,.455-.77*grip).normalize():point.clone().sub(W(a)).normalize();
  const target=point.clone().addScaledVector(dir,-W(c).distanceTo(W(f))-.012);
  const sign=side==='Right'?-1:1;
  twoBone(a,b,c,target,pole||V(.28*sign,down ? .05 : -.7,-.75));
  aim(c,f,W(c).add(dir));
  [a,b,c].forEach((o,i)=>o.quaternion.slerp(save[i],1-weight));
}
export function poseHelper(w,v,b,deck,lean,handle,chair){
  const t=b.access.t,p=route(t,v,b,deck,lean,handle);
  w.obj.visible=true;w.obj.matrix.identity();w.obj.updateMatrixWorld(true);
  for(const [bone,q] of w.restPose)bone.quaternion.copy(q);
  w.inner.position.set(0,0,0);
  w.idle.setEffectiveWeight(1-p.walk);
  w.walkAct.setEffectiveWeight(p.walk);
  w.mixer.setTime(t*1.24);
  for(const [bone,q] of w.restPose)q.copy(bone.quaternion);
  if(p.seat)for(const [bone,q] of w.seated)bone.quaternion.slerp(q,p.seat);
  w.inner.updateMatrixWorld(true);
  const hip=W(w.hips),c=p.crouch||0;
  const height=mix(hip.y,.555,p.seat||0)-.397*c;
  w.inner.position.set(-hip.x,height-hip.y,-hip.z);
  w.inner.updateMatrixWorld(true);
  const B=n=>w.bones.get(n);
  if(p.bend){
    turn(B('LowerBack'),X,.64*p.bend);
    turn(B('Spine'),X,.36*p.bend);
    turn(B('Neck'),X,-.22*p.bend);
  }
  if(p.slim && p.walk)turn(B('Spine'),Y,19*p.slim*p.walk);
  if(p.clock!=null){
    const q=p.clock,plant=smooth(q,.15,.68)*(1-smooth(q,4.55,5.21));
    if(plant>0)for(let i=0;i<2;i++){
      const l=w.legs[i],side=i?-1:1;
      const step=i?smooth(q,3.95,4.57):smooth(q,3.34,3.97);
      const pedal=.086*smooth(q,.05,.32)*(1-smooth(q,1.63,2.06));
      const level=.315*(1-smooth(step,.59,1))-(p.floor-deck);
      const goal=V(side*.08-.018*Math.sin(PI*p.cab.swivel),.13+pedal+Math.sin(PI*step)*.089+level,
        p.x-mix(.249,-.026,step));
      goal.z=mix(.434-.044*smooth(q,.23,.62)*(1-smooth(q,1.8,2.22)),goal.z,smooth(q,2.2,2.6));
      const target=W(l.foot).lerp(goal,plant);
      twoBone(l.up,l.knee,l.foot,target,V(side*.05+(i ? .27 : 0)*Math.sin(PI*step),.62,1));
      // Turn the toes into the opening before the knees cross the hinge.
      const toes=smooth(q,.98,1.41)*(1-smooth(q,1.91,2.31));
      const flat=V(-.97*toes,-.24,1-1.475*toes).normalize();
      aim(l.foot,l.toe,W(l.foot).add(W(l.toe).sub(W(l.foot)).normalize().lerp(flat,plant)));
    }
  }
  if(c>0||(p.step>0&&p.step<1)){
    for(const l of w.legs){
      const foot=W(l.foot),side=Math.sign(foot.x);
      // Plant alternating feet as the plate swings up and away.
      const step=side<0?smooth(p.step,.31,1):smooth(p.step,.05,.74);
      const target=foot.clone();
      target.y+=.397*c;
      target.lerp(V(.112*side,.11,side<0 ? .071 : -.206),c);
      target.z+=.78*(step-p.step);
      target.y+=.073*Math.sin(PI*step);
      const flat=l.foot.getWorldQuaternion(new T.Quaternion());
      twoBone(l.up,l.knee,l.foot,target,V(side*.049,.05,1));
      l.foot.quaternion.copy(l.foot.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(flat));
    }
  }
  // Sample the animated soles on the landing and across the hinge.
  // The curb, sloped plate and folded handle have different heights.
  if(p.crossing||(p.walk && p.clock==null)){
    const v=V(),cos=Math.cos(p.yaw),sin=Math.sin(p.yaw);
    let lift=0;
    w.inner.updateMatrixWorld(true);
    for(const {mesh,indices} of w.shoes)for(const i of indices){
      mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);
      const x=p.x+v.x*cos+v.z*sin;
      let surface=p.floor;
      if(p.crossing){
        const d=p.crossing<0?SILL-x:x-SILL;
        surface=p.crossing<0?bridgeHeight(x,lean,deck):x>=SILL?deck+.002:curbHeight(x,lean);
        if(Math.abs(d)<.051)surface=deck+.021;
        else if(d>=0&&d<.9)surface+=d>.68?.031:.01;
      }
      lift=Math.max(lift,surface+.003-p.floor-v.y);
    }
    p.floor+=Math.min(.095,lift);
  }
  const local=pt=>pt.clone().sub(V(p.x,p.floor,p.z)).applyAxisAngle(Y,-p.yaw);
  if(p.hold){
    const over=smooth(p.gripTime,1.57,1.862);
    const lift=.041*(1-smooth(p.gripTime,.59,.785))+.009*over+.246*smooth(p.gripTime,1.9,1.988);
    reach(w,'Right',local(p.handle).add(V(0,lift,0)),p.hold,true,V(-.28,.05,-.75+.97*over-.7*smooth(p.gripTime,1.86,2.06)),over);
    reach(w,'Left',W(B('LeftLeg')).add(V(.018,.071,-.035)),c,true);
  }
  if(p.tuck||p.slim){
    const stride=.047*Math.sin(t*1.24*2*PI/w.walkAct.getClip().duration);
    for(const [side,k] of [['Left',1],['Right',-1]]){
      if(p.tuck){
        const lift=Math.sin(PI*smooth(p.clock,.08,.55));
        // Release the rim, then lower each hand as its thigh clears the seat.
        const lower=smooth(p.clock,k<0?2.11:2.28,3.24);
        const hand=V(k*(.138+.13*lift+.049*lower),height+.329+.191*lift-.422*lower,
          .237+.081*lift-.073*lower);
        reach(w,side,hand,p.tuck,false);
      }
      if(p.slim)reach(w,side,V(k*.16,height-.161,.145+.045*p.walk+k*stride),p.slim,true);
    }
  }
  if(p.cabReach)reach(w,'Right',local(cabHandle(p.cab.door*CAB_DOOR.open)),p.cabReach,false,V(.06,-.76,.58));
  if(chair&&(p.fasten||p.watch)){
    const inv=(p.inRear?v.rear:v.obj).matrixWorld.clone().invert();
    const relative=obj=>{
      const point=V().setFromMatrixPosition(obj.matrixWorld).applyMatrix4(inv);
      if(p.inRear)point.z+=v.rear.position.z;
      return local(point);
    };
    if(p.fasten){
      const tongue=relative(chair.getObjectByName('Tongue'));
      const lift=.157*(1-p.fasten);
      tongue.add(V(.042,.034+lift,.018-lift*.35));
      reach(w,'Left',tongue,p.fasten,true);
      reach(w,'Right',W(B('RightLeg')).add(V(-.036,.085,.025)),p.fasten,true);
    }
    if(p.watch){
      const r=relative(chair);
      turn(B('Neck'),Y,p.watch*T.MathUtils.clamp(Math.atan2(r.x,r.z)*40,-46,46));
      turn(B('Head'),X,13*p.watch);
    }
  }
  w.inner.userData.fingerPose={
    Left:(p.fasten>.55)?FINGERS.wrap:FINGERS.relaxed,
    Right:(p.cabReach>.55||p.hold>.64)?FINGERS.wrap:FINGERS.relaxed
  };
  poseFingers(w.inner);
  const basis=w.obj.matrix.makeRotationY(p.yaw+(p.jointYaw||0)).setPosition(p.x,p.floor,p.z);
  if(p.inRear){
    basis.elements[14]-=v.rear.position.z;
    basis.premultiply(v.rear.matrixWorld);
  }else basis.premultiply(v.obj.matrixWorld);
  w.obj.updateMatrixWorld(true);
  if(v.column)v.column.rotation.x=.53*p.cab.column;
  if(v.driverSeat){
    v.driverSeat.rotation.y=-H*p.cab.swivel;
    v.driverSeat.position.z=p.cab.seatZ;
  }
  if(v.gate)v.gate.rotation.y=p.cab.door*CAB_DOOR.open;
}
