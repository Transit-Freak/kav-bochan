import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {DOOR_Z,REAR_Z,rampMotion} from './access.js';
import {KERB_TOP} from './stops.js';

export const SILL=-1.245, LIP=-2.13;
const length=SILL-LIP, hinge=.735, bail=.088;
const steel=0x9ca7ac, rubber=0x282e32, amber=0xffb81c;
const mat=new T.MeshStandardMaterial({vertexColors:true,metalness:.23,roughness:.57});
let template;
function build(){
  const parts=[];
  function add(g,x,y,z,hex) {
    const c=new T.Color(hex),n=g.attributes.position.count;
    const color=new T.BufferAttribute(new Float32Array(n*3),3);
    for(let i=0;i<n;i++)color.setXYZ(i,c.r,c.g,c.b);
    g.setAttribute('color',color);parts.push(g.translate(x,y,z));
  }
  const block=(x,y,z,w,h,d,c)=>add(new T.BoxGeometry(w,h,d),x,y,z,c);
  const cylinder=(x,y,z,r,d,c)=>add(new T.CylinderGeometry(r,r,d,12).rotateX(Math.PI/2),x,y,z,c);
  function mesh(name){
    const m=new T.Mesh(mergeGeometries(parts),mat);
    m.name=name;m.receiveShadow=true;parts.length=0;return m;
  }
  // Double-sided anti-slip leaf. Its rotation axis is at the door sill.
  block(length/2,0,0,length,.009,.81,steel);
  for(const s of [-1,1]){
    block(length/2,.005*s,0,length-.032,.002,.786,0x41494f);
    for(const side of [-1,1]){
      block(length/2,.006*s,side*.371,length-.034,.002,.036,amber);
      block(length/2+side*(length/2-.033),.006*s,0,.031,.002,.711,amber);
    }
    for(let j=0;j<26;j++){
      const x=.055+j*.031;
      const split=x>.70;
      if(split)for(const k of [-1,1])block(x,.006*s,k*.229,.006,.0015,.244,0x5c656b);
      else block(x,.006*s,0,.006,.0015,.699,0x5c656b);
    }
    // Recess and a real folding pull on each face, reachable from
    // the aisle on the way down and from the curb on the way up.
    block(.77,.006*s,0,.15,.004,.195,steel);
    block(.775,.008*s,0,.13,.002,.174,0x171c20);
    for(const k of [-1,1]){
      cylinder(hinge,.01*s,.065*k,.012,.027,steel);
      for(const x of [.086,.46,.812])add(new T.CylinderGeometry(.005,.002,.005,8),x,.007*s,.37*k,rubber);
    }
  }
  const leaf=mesh('ManualRamp');
  for(const s of [-1,1])block(bail/2,0,.063*s,bail,.012,.012,steel);
  cylinder(bail,0,0,.011,.14,steel);
  cylinder(bail,0,0,.012,.108,amber);
  const pull=mesh('PullRing');
  for(const s of [1,-1]){
    const handle=pull.clone();handle.position.set(hinge,s*.016,0);leaf.add(handle);
  }
  for(let j=-3;j<=3;j++)cylinder(0,0,j*.108,.013,.105,j%2?steel:rubber);
  const pivot=mesh('RampHinge');pivot.add(leaf);
  return pivot;
}
export function installRamp(v,deck) {
  template ||= build();
  const root=template.clone();
  root.position.set(SILL,deck+.002,v.rear?REAR_Z:DOOR_Z);
  (v.rear||v.obj).add(root);
  v.ramp=root;
}
export const curbHeight=(x,lean)=>(KERB_TOP+lean*1.25-x*Math.sin(lean))/Math.cos(lean);
export function bridgeHeight(x,lean,deck) {
  if(x<LIP)return curbHeight(x,lean);
  if(x>=SILL)return deck+.002;
  return deck+.002+(x-SILL)*(deck+.002-curbHeight(LIP,lean))/length;
}
export function hingePose(v,bus,lean,deck){
  const {t,exit}=bus.access||{t:0,exit:false};
  const {fraction,grip,fold}=rampMotion(t,exit,bus.type);
  const leaf=v.ramp.children[0];
  const angle=fraction*(Math.PI+Math.asin((deck+.002-bridgeHeight(LIP,lean,deck))/length));
  leaf.rotation.z=angle;
  const a=grip*1.45;
  leaf.children[0].rotation.z=fold?0:a;
  leaf.children[1].rotation.z=fold?-a:0;
  // Centre of the grip in the door frame, including its own hinge.
  const x=hinge+bail*Math.cos(a),y=(fold?-1:1)*(.016+bail*Math.sin(a));
  return new T.Vector3(SILL+x*Math.cos(angle)-y*Math.sin(angle),
    deck+.002+x*Math.sin(angle)+y*Math.cos(angle),DOOR_Z);
}
