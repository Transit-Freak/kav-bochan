import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {chairPose, chairStart, beltMotion, lapFittings, DOOR_Z, REAR_Z, PIVOT, TRACK, RADIUS, TRAVEL} from './access.js';
import {bridgeHeight, LIP, SILL} from './manualRamp.js';

const V=(...a)=>new T.Vector3(...a);
const half=Math.PI/2, dark=0x212832, rubber=0x191d23, metal=0xa3b3bd, blue=0x1473a2;
const light=0x51bce3,amber=0xffb232, seat=0x36414e;
const MAT=new T.MeshStandardMaterial({vertexColors:true,roughness:.63,metalness:.14});
export const FOOT=.067;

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
  // Independent occupant belt. Its two guides are fixed to the chair
  // frame, below the armrests. The wall restraints stay in the bus.
  for(const s of [-1,1]){
    box(s*.218,.615,.241,.036,.066,.067,rubber,.008);
    box(s*.208,.672,.312,.031,.053,.166,dark,.01);
  }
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
  const belt=new T.Group();belt.name='LapBelt';chair.add(belt);
  // Keep the socket and red release button together on the fixed side.
  box(0,0,0,1,.007,.049,0x181d23);
  for(const s of [-1,1])box(0,.0038,s*.020,1,.001,.0015,0x6f7781);
  const web=part('Webbing');
  for(const s of [-1,1]){
    box(0,0,0,.053,.027,.061,0x1e242e,.008);
    if(s<0){
      // Steel tongue with an open catch, visible until inserted.
      for(const side of [-1,1])box(.034,0,.012*side,.023,.005,.009,0xe2e7ec,.001);
      box(.043,0,0,.005,.005,.016,metal,.001);
      box(.028,0,0,.006,.005,.016,metal,.001);
      box(0,.013,0,.03,.004,.043,0x525b69,.002);
    }else{
      box(-.014,0,0,.034,.032,.064,0x313944,.006);
      box(-.011,.017,0,.032,.008,.042,0xe43b25,.003);
      box(-.011,.021,0,.02,.001,.002,0xff8870);
      box(-.031,0,0,.002,.009,.037,0x080a10);
    }
    belt.add(part(s<0?'Tongue':'Receiver'),web.clone());
  }
  belt.add(web.clone(),web.clone());
  const rig=new T.Group();rig.name='AccessiblePassenger';rig.add(chair);
  return rig;
}
export function newChair(){
  template ||= model();
  return template.clone();
}

// Fit once per seated model using the dressed thighs, not standing height.
export function lapHeight(groups){
  let h=.706;
  for(const {geo,kind} of groups){
    if(kind!=='cloth'&&kind!=='skin')continue;
    const p=geo.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=Math.abs(p.getX(i)),z=p.getZ(i),y=p.getY(i)+FOOT;
      if(x<.184&&z>.342&&z<.423&&y<.797)h=Math.max(h,y);
    }
  }
  return h+.012;
}
function fitBelt(belt,access,type,h){
  const {pull,lock}=access?beltMotion(access.t,access.exit,type):{pull:1,lock:1};
  if(belt.userData.height===h&&belt.userData.pull===pull&&belt.userData.lock===lock)return;
  Object.assign(belt.userData,{height:h,pull,lock});
  const fit=lapFittings(pull,lock);
  for(let i=0;i<4;i+=2){
    const s=i===0?-1:1,clasp=belt.children[i],strap=belt.children[i+1];
    const x=i===0?-fit.tongue:fit.receiver;
    const y=h+.003+(i===0?fit.lift:0);
    clasp.position.set(s*x,y,.382);
    // The web turns down outside the thigh, not through it.
    const span=(mesh,x0,y0,x1,y1)=>{
      mesh.position.set(s*(x0+x1)/2,(y0+y1)/2,.382);
      mesh.scale.x=Math.hypot(x0-x1,y1-y0)+.005;
      mesh.rotation.z=-s*Math.atan2(y1-y0,x0-x1);
    };
    span(belt.children[4+i/2],.214,.683,.187,h);
    span(strap,.187,h,x,y);
  }
}

// Wheel-ground contact on the sloped bridge, in the kneeling bus frame.
// The deck pivot stays over the drive axle. The casters follow the two
// changes of slope independently instead of passing through the floor.
export function placeChair(rig,frame,access,lean,deck,shoeEnd,type,height=.747){
  const chair=rig.children[0];
  const {x,z,yaw,d,curvature,pivot}=chairPose(access?access.t-chairStart(type,access.exit):TRAVEL,access?.exit);

  // bridgeHeight runs through the centre of the plate. Roll up onto
  // the anti-slip tread and over the round hinge, including the radius
  // of the tyre in the run-up instead of popping up at each edge.
  // The yellow threshold sits further in on the articulated rear deck.
  const strip=type==='artic'?-.825:-1.215;
  const floor=(x,r=RADIUS)=>{
    const base=bridgeHeight(x,lean,deck);
    if(x<LIP-.085||x>strip+.085)return base;
    const sill=.003*(1-T.MathUtils.smoothstep(Math.abs(x-strip),.026,.071));
    if(x>SILL+.10)return base+sill;
    const tread=.0073*T.MathUtils.smoothstep(x,LIP-.064,LIP);
    const crest=.0135-.5*(x-SILL)**2/(r+.013);
    const top=x<=SILL?tread:tread*(1-T.MathUtils.smoothstep(x,SILL,SILL+.073));
    return base+Math.max(top,crest,sill);
  };
  const y=floor(x);
  const tilt=Math.atan2(floor(x+.215)-floor(x-.215),.43);
  rig.matrixAutoUpdate=false;rig.matrix.copy(frame);rig.matrixWorldNeedsUpdate=true;
  chair.rotation.set(0,yaw,tilt,'ZXY');
  const p=chair.position.set(0,0,-PIVOT).applyQuaternion(chair.quaternion);
  p.x+=x;p.y+=y;p.z+=z;
  for(const wheel of chair.children){
    if(wheel.name==='LapBelt'){fitBelt(wheel,access,type,height);continue;}
    if(wheel.name==='Footplate'){
      const end=Math.min(.895,Math.max(.698,shoeEnd+.015));
      wheel.scale.z=end-.415;wheel.position.set(0,FOOT,(end+.415)/2);
      continue;
    }
    const big=wheel.name==='Drive',r=big?RADIUS:.064;
    const dx=wheel.position.x*Math.cos(yaw)+(wheel.position.z-PIVOT)*Math.sin(yaw);
    wheel.position.y=r+(floor(x+dx*Math.cos(tilt),r)-y-dx*Math.sin(tilt))/Math.cos(tilt);
    const spin=(d-wheel.position.x*yaw)/r;
    if(big)wheel.rotation.x=spin;
    else{
      // Front and rear casters follow opposite tangents about the axle.
      const offset=wheel.position.z-PIVOT;
      const path=Math.atan2(offset*curvature,1-wheel.position.x*curvature);
      const swivel=Math.atan(-offset/wheel.position.x);
      wheel.rotation.set(spin,path+(swivel-path)*pivot,0,'YXZ');
    }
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
