import * as THREE from 'three';
import {twoBone} from './driver.js';
import {handInfo} from './fingers.js';

const V=(x,y,z)=>new THREE.Vector3(x,y,z);
const rest={curl:[[4,7,4],[5,8,4],[6,9,5],[7,10,5]],add:.93,thumb:8};
// Solve the elbow circle for a lateral position. The rear arc keeps
// the upper arm relaxed while the forearm comes forward over the lap.
function elbowPlane(a,b,c,wrist,x){
  const dir=wrist.clone().sub(a), d=dir.length();
  dir.normalize();
  const L=a.distanceTo(b),F=b.distanceTo(c);
  const along=(L*L-F*F+d*d)/(2*d);
  const radius=Math.sqrt(Math.max(0,L*L-along*along));
  const side=V(1,0,0).addScaledVector(dir,-dir.x).normalize();
  const back=side.clone().cross(dir);
  const u=THREE.MathUtils.clamp((x-a.x-along*dir.x)/Math.max(.0001,radius*side.x),-.96,.96);
  return side.multiplyScalar(u).addScaledVector(back,Math.sqrt(1-u*u));
}

function basis(d,n){
  const normal=n.clone().normalize();
  const axis=d.clone().addScaledVector(normal,-d.dot(normal)).normalize();
  return new THREE.Matrix4().makeBasis(axis,normal,axis.clone().cross(normal));
}

// Refit from the rig's neutral hand. The legacy aggregate finger bone is
// still the parent of all four articulated fingers. Preserve its full width.
// Per source rig, like the leg presets. Longitudinal fraction of the
// thigh, lateral wrist offset, height above hip and elbow offset (metres).
// Derived outfits keep the arm lengths of their source passenger.
const lapFit=[
  [.68, .015,.095,.180],
  [.54, .024,.105,.164],
  [.68, .033,.116,.180],
  [.59, .024,.107,.164],
  [.715,.050,.106,.179],
  [.54, .024,.110,.164],
  [.62, .050,.109,.175],
  [.54, .024,.110,.164],
  [.68, .015,.110,.180]
];

export function restHands(root,gltf,only=null){
  const rig=gltf.userData.source ?? Number(/person_(\d+)$/.exec(gltf.userData.file)?.[1]);
  if(!lapFit[rig])return;
  const [along,out,lift,elbow]=lapFit[rig];
  const bone=n=>root.getObjectByName(n);
  const pos=b=>b.getWorldPosition(V());
  const rotation=b=>b.getWorldQuaternion(new THREE.Quaternion());
  const hips=pos(bone('Hips'));
  for(const side of ['Left','Right']){
    if(only&&side!==only)continue;
    const info=handInfo(root,side);
    if(!info)continue;
    const sign=side==='Left'?1:-1;
    const upper=bone(side+'Arm'),lower=bone(side+'ForeArm'),hand=bone(side+'Hand');
    const thigh=pos(bone(side+'UpLeg')),knee=pos(bone(side+'Leg'));
    for(const name of [side+'FingerBase',info.F1,info.TH]){
      const b=bone(name),ref=gltf.scene.getObjectByName(name);
      if(!b||!ref)continue;
      b.quaternion.copy(ref.quaternion);
      b.scale.copy(ref.scale);
    }
    (root.userData.fingerPose ||= {})[side]=rest;
    const wrist=thigh.clone().lerp(knee,along);
    wrist.x+=sign*out;
    wrist.y=hips.y+lift;
    const shoulder=pos(upper);
    // Flex the elbows backwards, not out across the adjacent seat.
    const pole=elbowPlane(shoulder,pos(lower),pos(hand),wrist,hips.x+sign*elbow);
    twoBone(upper,lower,hand,wrist,pole);
    const local=rotation(hand).invert().multiply(rotation(bone(info.F1)));
    const from=basis(info.dm.clone().applyQuaternion(local),info.palm.clone().applyQuaternion(local));
    const to=basis(V(-sign*.31,0,1),V(-sign*.11,-1,-.37));
    const q=new THREE.Quaternion().setFromRotationMatrix(to.multiply(from.transpose()));
    hand.quaternion.copy(rotation(lower).invert().multiply(q));
    hand.updateWorldMatrix(false,true);
  }
}
