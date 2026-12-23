import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {chairPose, EXTEND, DOOR_Z, REAR_Z, PIVOT, TRACK, RADIUS, TRAVEL, rampFraction} from './access.js';
import {KERB_TOP} from './stops.js';

const V=(...a)=>new T.Vector3(...a);
const half=Math.PI/2, dark=0x212832, rubber=0x191d23, metal=0xa3b3bd, blue=0x1473a2;
const light=0x51bce3,amber=0xffb232, seat=0x36414e;
const MAT=new T.MeshStandardMaterial({vertexColors:true,roughness:.63,metalness:.14});
export const FOOT=.067;
const SILL=-1.245, LIP=-2.13;
let template;
function model(){
  // Bake the nonmoving details together once. Wheels share their geometry.
  const pieces=[];
  function add(g,x,y,z,hex){
    if(!g.index)g.setIndex(Array.from({length:g.attributes.position.count},(_,i)=>i));
    const c=new T.Color(hex),n=g.attributes.position.count;
    const a=new T.BufferAttribute(new Float32Array(n*3),3);
    for(let i=0;i<n;i++)a.setXYZ(i,c.r,c.g,c.b);
    g.setAttribute('color',a);pieces.push(g.translate(x,y,z));
  }
  function part(name){
    const obj=new T.Mesh(mergeGeometries(pieces),MAT);
    pieces.length=0;
    obj.name=name;obj.castShadow=true;obj.receiveShadow=true;
    return obj;
  }
  function box(x,y,z,w,h,d,c,r=0){
    const n=r?3:1,g=new T.BoxGeometry(w,h,d,n,n,n);
    if(r){
      const p=g.attributes.position,high=V(w/2-r,h/2-r,d/2-r),low=high.clone().negate();
      const v=V(),q=V();
      for(let i=0;i<p.count;i++){
        v.fromBufferAttribute(p,i);q.copy(v).clamp(low,high);
        v.sub(q).setLength(r).add(q);p.setXYZ(i,v.x,v.y,v.z);
      }
      g.computeVertexNormals();
    }
    add(g,x,y,z,c);
  }
  function bar(a,b,r,c,n=10){
    const p=V(...a),q=V(...b),axis=q.clone().sub(p),mid=p.lerp(q,.5);
    add(new T.CylinderGeometry(r,r,axis.length(),n)
      .applyQuaternion(new T.Quaternion().setFromUnitVectors(V(0,1,0),axis.normalize())),...mid.toArray(),c);
  }
  function hub(x,r,d,c,n=20){
    add(new T.CylinderGeometry(r,r,d,n).rotateZ(half),x,0,0,c);
  }
  // Telescoping bridge with non-slip running surface and raised edge guides.
  box(0,-.013,0,1,.026,.817,0x67717a);
  box(0,-.0025,0,.995,.005,.792,0x454d55);
  for(let j=0;j<24;j++)box((j-11.5)/25,.0003,0,.007,.0006,.733,0x525d66);
  for(const s of [-1,1]){
    box(0,.009,s*.403,1,.04,.014,amber);
    box(0,.001,s*.376,1,.002,.027,amber);
    box(.469*s,.001,0,.035,.002,.747,amber);
  }
  const ramp=part('Rear_Ramp');

  // Power base, suspension and a central drive wheel on each side.
  box(0,.222,.254,.424,.198,.419,dark,.045);
  box(0,.268,.251,.45,.104,.44,blue,.031);
  box(0,.371,.195,.25,.117,.228,0x48535e,.027);
  box(0,.443,.193,.448,.062,.405,dark,.016);
  box(0,.50,.202,.464,.088,.414,seat,.031);
  box(0,.501,.205,.466,.006,.414,0x596570);
  box(0,.793,-.047,.449,.571,.071,dark,.035);
  box(0,.796,-.024,.426,.543,.056,seat,.026);
  box(0,.837,-.084,.274,.112,.017,0x454e5b,.008);
  for(let i=0;i<4;i++)box(0,.81+i*.016,-.094,.196,.006,.004,rubber);
  for(const s of [-1,1]){
    const x=s*.211;
    bar([x,.41,-.04],[x,1.103,-.04],.014,metal);
    bar([x,1.093,-.04],[x,1.093,-.086],.017,dark);
    bar([x,.406,.135],[s*.26,.475,.135],.014,metal);
    bar([s*.26,.475,.135],[s*.26,.722,.135],.013,metal);
    box(s*.265,.736,.206,.054,.052,.331,dark,.014);
    box(s*.265,.761,.206,.052,.016,.31,seat,.007);
    box(s*.247,.571,.15,.011,.22,.272,0x252b34,.004);
    box(s*.224,.329,.26,.027,.05,.39,light,.009);
    box(s*.19,.266,.044,.049,.028,.013,0xe43f33,.006);
    bar([s*.205,.207,.275],[s*.272,.167,.275],.032,metal);
    for(const [z,to] of [[.006,.106],[.511,.39]]){
      bar([s*.256,.138,z],[x,.249,to],.018,0x485967);
      bar([s*.256,.139,z],[s*.256,.178,z],.022,blue);
    }
    bar([s*.18,.20,.35],[s*.18,.042,.52],.015,metal);
    box(s*.182,.045,.508,.024,.025,.114,dark);
  }
  // Right-hand controller, recessed status light and joystick.
  box(-.266,.757,.413,.066,.051,.118,0x242f3c,.014);
  box(-.266,.784,.388,.031,.003,.012,light);
  bar([-.266,.777,.435],[-.266,.810,.435],.007,metal);
  add(new T.SphereGeometry(.010,10,8),-.266,.812,.435,rubber);
  const chair=part('PowerChair');

  // The footplate telescopes to the seated rider's actual shoe length.
  box(0,-.014,0,.496,.028,1,dark,.012);
  for(const s of [-1,1]){
    box(s*.239,-.009,0,.009,.017,.93,metal);
    box(s*.192,-.016,.497,.068,.014,.005,amber);
  }
  const foot=part('Footplate');
  for(const big of [false,true]){
    const r=big?RADIUS:.064, w=big?.056:.033;
    add(new T.TorusGeometry(r-w*.48,w*.48,10,big?32:18).rotateY(half),0,0,0,rubber);
    hub(0,r-w*.74,w*.81,0x303944);
    hub(0,r-w*.98,w*.87,metal);
    hub(0,r-w*1.08,w*.9,0x323d47);
    if(big){
      for(let i=0;i<7;i++){
        const a=i*Math.PI*2/7;
        add(new T.BoxGeometry(.052,.092,.014).rotateX(a),0,.064*Math.cos(a),.064*Math.sin(a),metal);
      }
      hub(0,.049,.057,dark);hub(0,.034,.059,blue);hub(0,.012,.061,metal);
    }else hub(0,.015,.037,metal);
    const wheel=part(big?'Drive':'Caster');
    for(const s of [-1,1])for(const z of big?[PIVOT]:[.006,.511]){
      const o=wheel.clone();o.position.set(s*(big?TRACK/2:.256),r,z);
      chair.add(o);
    }
  }
  chair.add(foot);
  const rig=new T.Group();rig.name='AccessiblePassenger';rig.add(chair,ramp);
  return rig;
}
export function newChair(){
  template ||= model();
  return template.clone();
}

// Wheel-ground contact on the sloped bridge, in the kneeling bus frame.
// The deck pivot stays over the drive axle. The casters follow the two
// changes of slope independently instead of passing through the floor.
export function placeChair(rig,frame,access,lean,deck,shoeEnd){
  const chair=rig.children[0],ramp=rig.children[1];
  const {x,z,yaw,d}=chairPose(access?access.t-EXTEND:TRAVEL,access?.exit);
  const slide=access?rampFraction(access.t,access.exit):0;
  const curb=x=>(KERB_TOP+lean*1.25-x*Math.sin(lean))/Math.cos(lean);
  const slope=(deck+.002-curb(LIP))/(SILL-LIP);
  const floor=x=>x<LIP?curb(x):x<SILL?deck+.002+(x-SILL)*slope:deck+.002;
  const y=floor(x);
  const tilt=Math.atan2(floor(x+.215)-floor(x-.215),.43);
  rig.matrixAutoUpdate=false;rig.matrix.copy(frame);rig.matrixWorldNeedsUpdate=true;
  ramp.visible=slide>.001;
  if(ramp.visible){
    const l=(SILL-LIP)*slide,dy=l*slope;
    ramp.rotation.z=Math.atan(slope);
    ramp.scale.x=Math.hypot(l,dy);
    ramp.position.set(SILL-l/2,deck+.002-dy/2,DOOR_Z);
  }
  chair.rotation.set(0,yaw,tilt,'ZXY');
  const p=chair.position.set(0,0,-PIVOT).applyQuaternion(chair.quaternion);
  p.x+=x;p.y+=y;p.z+=z;
  for(const wheel of chair.children){
    if(wheel.name==='Footplate'){
      const end=Math.min(.895,Math.max(.698,shoeEnd+.015));
      wheel.scale.z=end-.415;wheel.position.set(0,FOOT,(end+.415)/2);
      continue;
    }
    const big=wheel.name==='Drive',r=big?RADIUS:.064;
    const dx=wheel.position.x*Math.cos(yaw)+(wheel.position.z-PIVOT)*Math.sin(yaw);
    wheel.position.y=r+(floor(x+dx*Math.cos(tilt))-y-dx*Math.sin(tilt))/Math.cos(tilt);
    wheel.rotation.x=(d-wheel.position.x*yaw)/r;
  }
  rig.updateMatrixWorld(true);
  return chair.matrixWorld;
}
export function chairFrame(v,out){
  const root=v.rear||v.obj;
  root.updateWorldMatrix(true,false);
  out.makeTranslation(0,0,v.rear?REAR_Z-DOOR_Z:0).premultiply(root.matrixWorld);
  return out;
}
