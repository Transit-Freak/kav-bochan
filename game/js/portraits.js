import * as THREE from 'three';

const cache=new WeakMap();
const smooth=THREE.MathUtils.smoothstep;

// The nine passenger rigs share a forward-facing bind pose in metres.
// Measure landmarks on each rig rather than assuming a common height.
export function preparePortrait(root){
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
  const lip=mouth.getCenter(new THREE.Vector3()), eye=eyes.getCenter(new THREE.Vector3());
  const width=mouth.max.x-lip.x, height=eye.y-lip.y;
  if(width<.018 || width>.04 || height<.04 || height>.11)return;
  for(const o of parts){
    const geo=o.geometry;
    if(geo.userData.portrait)continue;
    const globe=o.material.name.endsWith('low-poly');
    geo.userData.portrait={eyeY:eye.y,eyeZ:eyes.max.z,eyeX:eyes.max.x-.014,globe};
    if(globe)continue;
    // Move the lip seam and adjacent cheek together, fading out before the nose.
    const p=geo.attributes.position;
    for(let i=0;i<p.count;i++){
      const u=Math.abs(p.getX(i)-lip.x)/width,v=(p.getY(i)-lip.y)/height;
      if(u>2.4 || Math.abs(v)>.6 || p.getZ(i)<lip.z-.048)continue;
      const pull=Math.exp(-((u-1)**2)*3.1-v*v*15)*smooth(p.getZ(i),lip.z-.048,lip.z-.014);
      p.setY(i,p.getY(i)+height*.054*pull);
    }
    p.needsUpdate=true;
    geo.computeBoundingBox();geo.computeBoundingSphere();
  }
}

// Split only internal rigid head edges. Preserve seams, UVs and bone indices.
// Midpoints follow the two endpoint tangent planes, with a 0.9 mm safety limit.
function closeGeometry(src){
  if(cache.has(src))return cache.get(src);
  const {eyeX,eyeY,eyeZ,globe}=src.userData.portrait;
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
  // Relative shapes are applied in bind space before skeletal animation.
  const blink=new THREE.Float32BufferAttribute(new Float32Array(size*3),3);
  const gaze=new THREE.Float32BufferAttribute(new Float32Array(size*3),3);
  for(let i=0;i<size;i++){
    const x=pos.getX(i),y=pos.getY(i)-eyeY,z=pos.getZ(i)-eyeZ;
    const dx=Math.abs(x)-eyeX;
    if(globe){
      blink.setXYZ(i,0,-.56*y,-.004);
      gaze.setXYZ(i,.11*(z+.013),0,-.11*dx*Math.sign(x));
    }else if(Math.abs(y)<.02 && Math.abs(dx)<.021 && z>-.014){
      const w=(1-smooth(Math.abs(dx),.009,.021))*(1-smooth(Math.abs(y),.006,.019))*smooth(z,-.014,-.005);
      blink.setXYZ(i,0,-(y+.001)*w,.001*w);
    }
  }
  g.morphTargetsRelative=true;
  g.morphAttributes.position=[blink,gaze];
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
  const gaze=.58*Math.tanh(3*Math.sin(time*1.12+seed*10))*(1-blink);
  for(const {mesh} of w.portrait){
    mesh.morphTargetInfluences[0]=blink;
    mesh.morphTargetInfluences[1]=gaze;
  }
}
