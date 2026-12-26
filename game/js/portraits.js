import {expressionFor,relaxFace,closeLips} from './expressions.js';
import * as THREE from 'three';

import {measureSockets,makeEyes,fairFace} from './facialMesh.js';

const cache=new WeakMap();
const smooth=THREE.MathUtils.smoothstep;

// The nine passenger rigs share a forward-facing bind pose in metres.
// Measure landmarks on each rig rather than assuming a common height.
export function preparePortrait(root,file){
  const expression=expressionFor(file);
  const parts=[];
  root.traverse(o=>{
    if(o.isSkinnedMesh && /\.(body|lips|low-poly)$/i.test(o.material.name))parts.push(o);
  });
  const bounds=key=>{
    const g=parts.find(o=>o.material.name.endsWith(key))?.geometry;
    if(!g)return;
    g.computeBoundingBox();
    return g.boundingBox.clone();
  };
  const mouth=bounds('.lips'),eyes=bounds('.low-poly');
  if(!mouth||!eyes)return;
  const sockets=measureSockets(parts.find(o=>o.material.name.endsWith(".low-poly")).geometry);
  const lip=mouth.getCenter(new THREE.Vector3()), eye=eyes.getCenter(new THREE.Vector3());
  const width=mouth.max.x-lip.x, height=eye.y-lip.y;
  if(width<.018 || width>.04 || height<.04 || height>.11)return;
  // Ease the raised shoulder silhouette. Taper before reaching the collar,
  // elbows and chin, applying the same offset to skin and clothing.
  root.traverse(o=>{
    if(!o.isSkinnedMesh || o.geometry.userData.relaxedShoulders)return;
    const g=o.geometry,p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=Math.abs(p.getX(i)),d=eye.y-p.getY(i);
      if(x<.075||x>.34||d<.1||d>.4)continue;
      const pull=smooth(x,.075,.235)*(1-smooth(x,.25,.34))*
        smooth(d,.1,.162)*(1-smooth(d,.23,.4));
      p.setY(i,p.getY(i)-.054*pull);
      p.setX(i,p.getX(i)*(1-.031*pull));
    }
    p.needsUpdate=true;g.computeBoundingBox();g.computeBoundingSphere();
    g.userData.relaxedShoulders=true;
  });
  for(const o of parts){
    const geo=o.geometry;
    if(geo.userData.portrait)continue;
    const globe=o.material.name.endsWith('low-poly');
    geo.userData.portrait={expression,sockets,mouthY:lip.y,mouthX:lip.x,half:width,eyeY:eye.y,eyeZ:eyes.max.z,eyeX:eyes.max.x-.014,globe};
    if(globe)continue;
    const p=geo.attributes.position;
    if(expression)relaxFace(geo,geo.userData.portrait,expression);
    if(o.material.name==='Human.lips')closeLips(geo,geo.userData.portrait);
    p.needsUpdate=true;
    geo.computeBoundingBox();geo.computeBoundingSphere();
  }
}

// Depth in mm relative to the line through the eyes. The arch of the
// cheek sits just below the socket and turns inward towards the jaw.
function relief(x,y){
  const bump=(u,v)=>Math.exp(-u*u-v*v);
  const rise=5.8*bump((x-35)/22,(y+31+.15*(35-x))/21);
  const hollow=.7*bump((x-46)/17,(y+60)/16);
  const bridge=1.85*bump(x/10,(y+26)/18);
  const brow=1.15*bump((x-28)/20,(y-18)/13);
  const socket=smooth(Math.hypot(x-29,y),12,21);
  return ((rise-hollow+brow)*socket+bridge)*(1-smooth(x,55,71))*
    smooth(y,-88,-63)*(1-smooth(y,27,43));
}

export function fitCheeks(root){
  root.traverse(o=>{
    if(!o.isSkinnedMesh||!/^Human\.(body|lips)$/.test(o.material.name))return;
    const g=o.geometry,fit=g.userData.portrait;
    if(!fit||fit.relief)return;
    const {position:p,normal:n,vest}=g.attributes;
    const axis=new THREE.Vector3();
    for(let i=0;i<p.count;i++){
      const x=1000*Math.abs(p.getX(i)),y=1000*(p.getY(i)-fit.eyeY);
      const z=1000*(p.getZ(i)-fit.eyeZ);
      if(x>=71||z<=-60||y>=43||y<=-88)continue;
      const fade=smooth(z,-60,-19),d=relief(x,y);
      p.setZ(i,p.getZ(i)+.001*d*fade);
      // Use the same continuous slope across UV seams, preserving
      // the authored normals of the nose, lids and mouth.
      const dx=(relief(x+.5,y)-relief(x-.5,y))*Math.sign(p.getX(i))*fade;
      const dy=(relief(x,y+.5)-relief(x,y-.5))*fade;
      const dz=d*(smooth(z+.5,-60,-19)-smooth(z-.5,-60,-19));
      const nz=n.getZ(i)/(1+dz);
      axis.set(n.getX(i)-dx*nz,n.getY(i)-dy*nz,nz).normalize();
      n.setXYZ(i,axis.x,axis.y,axis.z);
    }
    g.userData.portrait={...fit,relief:true};
    p.needsUpdate=n.needsUpdate=true;
    if(vest){faceUV(g,'people/person_1',vest.array);vest.needsUpdate=true;}
    g.computeBoundingBox();g.computeBoundingSphere();
  });
}

// Split only internal rigid head edges. Preserve seams, UVs and bone indices.
// Midpoints follow the two endpoint tangent planes, with a 0.9 mm safety limit.
function closeGeometry(src){
  if(cache.has(src))return cache.get(src);
  const {eyeX,eyeY,eyeZ,globe,mouthX,mouthY,half}=src.userData.portrait;
  const fit=src.userData.portrait;
  if(globe&&fit.lidTint&&fit.sockets.every(Boolean)&&src.attributes.vest){
    const eyes=makeEyes(src);
    cache.set(src,eyes);
    return eyes;
  }
  const {position:p,normal:n,skinIndex:si,skinWeight:sw}=src.attributes;
  const edges=new Map(),idx=src.index.array,count=p.count;
  const edge=(a,b)=>Math.min(a,b)*count+Math.max(a,b);
  const inFace=i=>p.getY(i)>eyeY-.135 && p.getY(i)<eyeY+.102 &&
    Math.abs(p.getX(i))<.104 && p.getZ(i)>eyeZ-.107 && sw.getX(i)>.9999;
  for(let k=0;k<idx.length;k+=3)for(let j=0;j<3;j++){
    const a=idx[k+j],b=idx[k+(j+1)%3];
    if(!inFace(a)||!inFace(b)||si.getX(a)!==si.getX(b))continue;
    const key=edge(a,b);
    edges.set(key,(edges.get(key)||0)+1);
  }
  const mids=new Map();
  for(const [key,hits] of edges)if(hits===2)mids.set(key,count+mids.size);
  const g=new THREE.BufferGeometry(),size=count+mids.size;
  for(const [name,attr] of Object.entries(src.attributes)){
    const d=attr.itemSize,values=new attr.array.constructor(size*d);
    const copy=new THREE.BufferAttribute(values,d,attr.normalized);
    for(let i=0;i<count;i++)for(let c=0;c<d;c++)copy.setComponent(i,c,attr.getComponent(i,c));
    for(const [key,i] of mids){
      const a=Math.floor(key/count),b=key%count;
      for(let c=0;c<d;c++)copy.setComponent(i,c,name.startsWith('skin')?attr.getComponent(a,c):
        (attr.getComponent(a,c)+attr.getComponent(b,c))*.5);
    }
    g.setAttribute(name,copy);
  }
  const pos=g.attributes.position,norm=g.attributes.normal;
  const delta=new THREE.Vector3(),na=new THREE.Vector3(),nb=new THREE.Vector3(),v=new THREE.Vector3();
  for(const [key,i] of mids){
    const a=Math.floor(key/count),b=key%count;
    na.fromBufferAttribute(n,a);nb.fromBufferAttribute(n,b);
    delta.fromBufferAttribute(p,b).sub(v.fromBufferAttribute(p,a));
    if(na.dot(nb)>.45){
      const lift=THREE.MathUtils.clamp((delta.dot(nb)-delta.dot(na))*.125,-.0009,.0009);
      v.fromBufferAttribute(norm,i).normalize();
      norm.setXYZ(i,v.x,v.y,v.z);
      pos.setXYZ(i,pos.getX(i)+v.x*lift,pos.getY(i)+v.y*lift,pos.getZ(i)+v.z*lift);
    }
  }
  const tris=[];
  for(let k=0;k<idx.length;k+=3){
    let a=idx[k],b=idx[k+1],c=idx[k+2];
    let x=mids.get(edge(a,b)),y=mids.get(edge(b,c)),z=mids.get(edge(c,a));
    if(!x&&!y&&!z){tris.push(a,b,c);continue;}
    if(x&&y&&z){tris.push(a,x,z,x,b,y,z,y,c,x,y,z);continue;}
    while(!x||z){[a,b,c]=[b,c,a];[x,y,z]=[y,z,x];}
    if(y)tris.push(a,x,c,x,b,y,x,y,c);
    else tris.push(a,x,c,x,b,c);
  }
  g.setIndex(tris);
  if(!globe)fairFace(g,fit);
  // Relative shapes are applied in bind space before skeletal animation.
  const blink=new THREE.Float32BufferAttribute(new Float32Array(size*3),3);
  const smile=new THREE.Float32BufferAttribute(new Float32Array(size*3),3);
  const gaze=new THREE.Float32BufferAttribute(new Float32Array(size*3),3);
  for(let i=0;i<size;i++){
    const x=pos.getX(i),y=pos.getY(i)-eyeY,z=pos.getZ(i)-eyeZ;
    const dx=Math.abs(x)-eyeX;
    if(!globe){
      const u=(x-mouthX)/half,v=(pos.getY(i)-mouthY)/(eyeY-mouthY);
      const pull=Math.exp(-((Math.abs(u)-1)**2)*3-v*v*14)*smooth(z,-.025,.004);
      const cheek=smooth(Math.abs(x),.017,.036)*(1-smooth(Math.abs(x),.045,.064))*
        Math.exp(-(((y+.034)/.019)**2))*smooth(z,-.042,-.007);
      smile.setXYZ(i,Math.sign(u)*.0012*pull,.0028*pull+.0016*cheek,.0006*cheek-.0007*pull);
    }
    if(globe){
      blink.setXYZ(i,0,-.56*y,-.004);
      gaze.setXYZ(i,.11*(z+.013),0,-.11*dx*Math.sign(x));
    }else if(Math.abs(y)<.02 && Math.abs(dx)<.021 && z>-.014){
      const w=(1-smooth(Math.abs(dx),.009,.021))*(1-smooth(Math.abs(y),.005,.012))*smooth(z,-.014,-.005);
      // Separate lids cover the iris. Only the immediate eye rim follows the
      // blink; moving the brow vertices would stretch their skin coordinates.
      const influence=fit.sockets.every(Boolean) ? .54 : 1;
      blink.setXYZ(i,0,-(y+.001)*w*influence,.001*w*influence);
    }
  }
  g.morphTargetsRelative=true;
  g.morphAttributes.position=[blink,gaze,smile];
  g.computeBoundingSphere();
  cache.set(src,g);
  return g;
}

// Queue a single mesh at a time. Continue displaying the base mesh while busy.
const pending=new Set();
let scheduled=false;
function scheduleDetail(){
  if(scheduled||!pending.size)return;
  scheduled=true;
  const build=()=>{
    const src=pending.values().next().value;
    pending.delete(src);
    closeGeometry(src);
    scheduled=false;
    scheduleDetail();
  };
  if(typeof requestIdleCallback==='function')requestIdleCallback(build,{timeout:1600});
  else setTimeout(build,40);
}

export function updatePortrait(w,near,time){
  if(!w.portrait?.length)return;
  if(near && !w.closeFace && typeof window!=='undefined'){
    let ready=true;
    for(const {base} of w.portrait)if(!cache.has(base)){
      pending.add(base);ready=false;
    }
    if(!ready){scheduleDetail();return;}
  }
  if(near!==!!w.closeFace){
    for(const part of w.portrait){
      part.mesh.geometry=near?closeGeometry(part.base):part.base;
      if(near)part.mesh.updateMorphTargets();
      else part.mesh.morphTargetInfluences=undefined;
    }
    w.closeFace=near;
  }
  if(!near)return;
  const seed=(w.pid*.618033989)%1;
  const phase=(time+seed*5)%(3.2+seed*2);
  const blink=phase<.09?smooth(phase,0,.09):1-smooth(phase,.09,.22);
  // A short glance followed by a longer fixation, independent of game speed.
  const clock=time*(.91+seed*.15)+seed*13;
  const turn=clock%4.3;
  const gaze=(smooth(turn,.1,.23)-smooth(turn,.91,1.04))*(seed>.5 ? .56 : -.56)*(1-blink);
  // A small cheek movement accompanies the mouth, then settles at rest.
  const expressionTime=(clock+seed*23)%8.6;
  const smile=.18+.66*(smooth(expressionTime,.7,2.2)-smooth(expressionTime,3.2,5.4));
  for(const {mesh} of w.portrait){
    mesh.morphTargetInfluences[0]=blink;
    mesh.morphTargetInfluences[1]=gaze;
    mesh.morphTargetInfluences[2]=smile;
  }
}
// Front-facing skin atlas landmarks in 900-unit source coordinates.
// Per-character eye midpoint, eye separation, lip centre, mouth width.
const marks=[
 [155,124,60,192,48],[153,125,62,191,49],[153,123,63,190,52],
 [156,121,62,189,51],[154,120,61,190,54],[158,121,61,187,48],
 [156,126,60,194,48],[154,128,61,195,51],[156,124,61,193,50]
];
export function faceUV(g,file,out){
  const index=Number(/person_(\d+)$/.exec(file)?.[1]);
  const m=marks[index],fit=g.userData.portrait;
  if(!m||!fit)return;
  if(fit.globe){
    fit.lidTint=[(index%3*300+m[0])/900,(Math.floor(index/3)*300+m[1])/900];
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i);
      out[3*i]=(x-Math.sign(x)*(fit.eyeX-.0006))/.00635;
      out[3*i+1]=(p.getY(i)-fit.eyeY+.0011)/.00635;
      out[3*i+2]=[.36,.46,.15,.49,.55,.31,.42,.19,.37][index];
    }
    return;
  }
  const [cx,cy,sep,lipY,lipWidth]=m;
  const {eyeX,eyeY,eyeZ,mouthY,mouthX,half}=fit;
  const p=g.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    const t=(eyeY-y)/(eyeY-mouthY);
    if(t< -2.4||t>3.6||Math.abs(x)>.18)continue;
    const lip=smooth(t,.54,.97)*(1-smooth(t,1.06,1.45));
    const sx=sep/(2*eyeX);
    const k=lip*(1-smooth(Math.abs(x),half,half*2.2));
    const dx=(x-k*mouthX)*(sx*(1-k)+lipWidth/(2*half)*k);
    let dy=t*(lipY-cy);
    // Track the lifted commissures so the lip pigment follows the mouth.
    const edge=Math.abs(x-mouthX)/half;
    if(index===3){
      // The atlas seam is at row 189, while the closed lip edge is
      // ~4 mm below the source mouth landmark. Follow it through the corners.
      const zone=(1-smooth(edge,1.02,1.72))*smooth(t,.76,1.012)*(1-smooth(t,1.19,1.51));
      dy-=(4.45+1.25*smooth(edge,.18,.86))*zone;
    }else dy+=3.1*Math.exp(-((edge-1)**2)*4-((t-1)**2)*25);
    // Keep irises on the animated eyeballs. Only sample the eyelids on skin.
    const ex=Math.abs(Math.abs(dx)-sep*.5);
    if(ex<17 && Math.abs(dy)<10){
      const rim=6.8*Math.sqrt(1-(ex/17)**2);
      dy=Math.sign(dy||1)*Math.max(Math.abs(dy),rim);
    }
    const full=fit.relief||index===3;
    const taper=smooth(dy,38,96);
    if(dy< -6){
      const inner=1-smooth(Math.abs(dx),8,43);
      const ease=fit.expression?.brow||0;
      dy+=inner*((fit.relief?5.7:3.8)+ease)*smooth(-dy,6,15)*(1-smooth(-dy,22,40));
    }
    const a=full ? (1-smooth(Math.abs(dx),47-11*taper,68-15*taper))*(1-smooth(-dy,44,66))*
      (1-smooth(dy,87,105))*smooth(z-eyeZ,-.067,-.02)
      : (1-smooth(Math.abs(dx),42-18*taper,61-17*taper))*(1-smooth(-dy,49,71))*
      (1-smooth(dy,78,98))*smooth(z-eyeZ,-.055,-.014);
    // Ease into the atlas margin instead of stretching one row of the
    // lower lip across the front of the chin.
    const limit=full ? 62-12*taper : 57-16*taper;
    const row=full&&dy>78 ? 78+.81*(dy-78) : dy;
    out[3*i]=(index%3*300+cx+Math.max(-limit,Math.min(limit,dx)))/900;
    out[3*i+1]=(Math.floor(index/3)*300+cy+Math.max(-64,Math.min(full?101:92,row)))/900;
    // Reserve negative blend values for contact shading beneath the chin.
    const under=smooth(t,1.46,1.91)*(1-smooth(t,2.14,3.47))*
      (1-smooth(Math.abs(x),.037,.094))*smooth(z-eyeZ,-.145,-.041);
    const furrow=(1-smooth(Math.abs(dx),6,13))*smooth(-dy,5,14)*(1-smooth(-dy,26,39));
    out[3*i+2]=a*((full ? .92 : .89)-.7*furrow)-under*.56;
  }
}


// The shared walk cycle points every face 15–18 degrees downwards. Offset
// its local head track once, retaining the original nods and avoiding drift.
const corrected=new WeakSet();
export function levelWalk(asset){
  const match=/person_([0-8])$/.exec(asset.userData.file||'');
  if(!match)return;
  const track=asset.animations.find(c=>/^walk$/i.test(c.name))?.tracks.find(t=>t.name==='Head.quaternion');
  if(!track || corrected.has(track) || track.getValueSize()!==4)return;
  const degrees=[13,12,14,11,13,12,13,14,12][+match[1]];
  const q=new THREE.Quaternion(),axis=new THREE.Vector3(1,0,0);
  const correction=q.clone().setFromAxisAngle(axis,-THREE.MathUtils.degToRad(degrees));
  for(let i=0;i<track.values.length;i+=4){
    q.fromArray(track.values,i).multiply(correction).normalize().toArray(track.values,i);
  }
  // Keep the swinging fingers outside the moving thigh, even when the
  // knee comes up on a stair. Correct the local arm keys once per rig.
  const walk=asset.animations.find(c=>/^walk$/i.test(c.name));
  const spread=[[0,0],[4.5,1.4],[0,0],[5,1.6],[2.8,.8],[4.7,1.6],[.6,0],[4.4,1.6],[.75,0]][+match[1]];
  axis.set(0,0,1);
  for(const [side,deg] of [['Left',spread[0]],['Right',-spread[1]]]){
    const arm=walk.tracks.find(t=>t.name===side+'Arm.quaternion');
    if(!deg||!arm||arm.getValueSize()!==4)continue;
    correction.setFromAxisAngle(axis,THREE.MathUtils.degToRad(deg));
    for(let i=0;i<arm.values.length;i+=4){
      q.fromArray(arm.values,i).premultiply(correction).normalize().toArray(arm.values,i);
    }
  }
  corrected.add(track);
}
