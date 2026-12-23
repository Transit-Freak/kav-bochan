// Driver assistance is sampled at simulation time. It is independent of
// camera visibility, pedestrian pools and the frame rate of the phone.
import * as T from 'three';
import {DRIVER_RIG,CAB_DOOR,cabHandle,aim,turn,twoBone} from './driver.js';
import {FINGERS,poseFingers} from './fingers.js';
import {arrival,serviceTime,chairEnd,rampMotion,beltMotion,BELT_TIME,CAB_TIME,LIFT,CLEAR,APPROACH,RETURN,REAR_Z,DOOR_Z} from './access.js';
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
    const lift=smooth(local,1.35,2.05),rise=smooth(local,2,2.82);
    const crouch=smooth(local,.02,.593)*(1-smooth(local,.94,1.92));
    const leanIn=smooth(local,.08,.596)*(1-smooth(local,.85,1.93));
    p={x:fold?mix(-2.442,-1.599,lift):mix(aisle,-.899,lift),
      z:fold?-.1:baseZ,yaw:fold?H:-H,walk:0,crouch,
      bend:leanIn*33+smooth(local,.05,.59)*55*(1-rise),
      hold:smooth(local,.22,.59)*(1-smooth(local,1.929,2.235)),handle,step:lift};
  }else if(fold&&local>=LIFT){
    // Once folded the driver steps across the small gap to the low floor.
    const u=(local-LIFT)/RETURN;
    p=path(u,[[0,-1.599,-.1,H],[.78,aisle,baseZ,H],[1,aisle,baseZ,0]]);
  }else if(fold){
    p=path(local+APPROACH,[[0,-1.93,.99,-PI+.13],[1.08,-2.442,-.1,-PI],[APPROACH,-2.442,-.1,-3*H]]);
  }else if(local<LIFT+CLEAR){
    p=path(local-LIFT,[[0,-.899,baseZ,-H],[1.32,-2.015,.095,-H],[1.68,-2.035,.19,-.14],[2.43,-1.93,.945,-.42],[CLEAR,-1.93,.99,-PI+.13]]);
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
  let p;
  if(clock<CAB_TIME){
    const door=smooth(clock,.91,1.83);
    const seat=1-smooth(clock,.07,.89),slide=smooth(clock,.94,2.49);
    const turnOut=smooth(clock,.49,.98);
    const yaw=back?H*(turnOut-smooth(clock,2.42,CAB_TIME)):-H*(turnOut+smooth(clock,2.42,CAB_TIME));
    const x=mix(.74,aisle,slide);
    p={x,z:4.56-.043*Math.sin(PI*slide),yaw,seat,door,walk:Math.sin(PI*slide),
      bend:14*Math.sin(PI*seat)+(back?0:28)*smooth(clock,.53,.96)*(1-smooth(clock,1.4,1.75)),
      floor:deck+.315*smooth(x,-.025,.225),
      cabReach:back?0:smooth(clock,.61,.91)*(1-smooth(clock,1.23,1.53))};
  }else if(clock<=a){
    const u=(clock-CAB_TIME)/(a-CAB_TIME);
    const v0=.105;
    const r=(u<v0?u*u/(2*v0):u>1-v0?1-v0-(1-u)**2/(2*v0):u-v0/2)/(1-v0);
    const z=mix(4.56,offset+baseZ,r);
    const joint=offset?smooth(-z,3.03,3.44)*(1-smooth(-z,4.78,5.19)):0;
    p={x:aisle,z,floor:deck+.33*joint,door:1-smooth(clock,CAB_TIME,CAB_TIME+.84),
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
function reach(w,side,point,weight,down){
  const get=n=>w.bones.get(side+n);
  const a=get('Arm'),b=get('ForeArm'),c=get('Hand'),f=get('HandFinger1');
  const save=[a,b,c].map(o=>o.quaternion.clone());
  const dir=down?V(0,-.89,.455).normalize():point.clone().sub(W(a)).normalize();
  const target=point.clone().addScaledVector(dir,-W(c).distanceTo(W(f))-.012);
  const sign=side==='Right'?-1:1;
  twoBone(a,b,c,target,V(.28*sign,down ? .05 : -.7,-.75));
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
  const height=mix(hip.y,.555,p.seat||0)-.467*c;
  w.inner.position.set(-hip.x,height-hip.y,-hip.z);
  w.inner.updateMatrixWorld(true);
  const B=n=>w.bones.get(n);
  if(p.bend){
    turn(B('LowerBack'),X,.64*p.bend);
    turn(B('Spine'),X,.36*p.bend);
    turn(B('Neck'),X,-.22*p.bend);
  }
  if(c>0||(p.step>0&&p.step<1)){
    for(const l of w.legs){
      const foot=W(l.foot),side=Math.sign(foot.x);
      // Plant alternating feet as the plate swings up and away.
      const step=side<0?smooth(p.step,.31,1):smooth(p.step,.05,.74);
      const target=foot.clone();
      target.y+=.467*c;
      target.lerp(V(.168*side,.106,side<0 ? .044 : -.018),c);
      target.z+=.78*(step-p.step);
      target.y+=.073*Math.sin(PI*step);
      const flat=l.foot.getWorldQuaternion(new T.Quaternion());
      twoBone(l.up,l.knee,l.foot,target,V(side*.48,.05,1));
      l.foot.quaternion.copy(l.foot.parent.getWorldQuaternion(new T.Quaternion()).invert().multiply(flat));
    }
  }
  const local=pt=>pt.clone().sub(V(p.x,p.floor,p.z)).applyAxisAngle(Y,-p.yaw);
  if(p.hold){
    reach(w,'Right',local(p.handle),p.hold,true);
    reach(w,'Left',W(B('LeftLeg')).add(V(.063,.059,.052)),c,true);
  }
  if(p.cabReach){
    reach(w,'Left',local(cabHandle(p.door*CAB_DOOR.open)),p.cabReach,false);
  }
  if(chair&&(p.fasten||p.watch)){
    const inv=(p.inRear?v.rear:v.obj).matrixWorld.clone().invert();
    const relative=obj=>{
      const point=V().setFromMatrixPosition(obj.matrixWorld).applyMatrix4(inv);
      if(p.inRear)point.z+=v.rear.position.z;
      return local(point);
    };
    if(p.fasten){
      const belt=chair.getObjectByName('LapBelt');
      for(const [side,i,sign] of [['Left',0,1],['Right',2,-1]]){
        const point=relative(belt.children[i]);
        const lift=.157*(1-p.fasten);
        point.add(V(.014*sign,.030+lift,-.014-lift));
        reach(w,side,point,p.fasten,true);
      }
    }
    if(p.watch){
      const r=relative(chair);
      turn(B('Neck'),Y,p.watch*T.MathUtils.clamp(Math.atan2(r.x,r.z)*40,-46,46));
      turn(B('Head'),X,13*p.watch);
    }
  }
  w.inner.userData.fingerPose={
    Left:(p.cabReach>.55||p.fasten>.55)?FINGERS.wrap:FINGERS.relaxed,
    Right:(p.hold>.64||p.fasten>.55)?FINGERS.wrap:FINGERS.relaxed
  };
  poseFingers(w.inner);
  const basis=w.obj.matrix.makeRotationY(p.yaw+(p.jointYaw||0)).setPosition(p.x,p.floor,p.z);
  if(p.inRear){
    basis.elements[14]-=v.rear.position.z;
    basis.premultiply(v.rear.matrixWorld);
  }else basis.premultiply(v.obj.matrixWorld);
  w.obj.updateMatrixWorld(true);
  if(v.gate)v.gate.rotation.y=(p.door||0)*CAB_DOOR.open;
}
