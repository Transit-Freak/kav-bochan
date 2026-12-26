import * as THREE from 'three';
const smooth=THREE.MathUtils.smoothstep;

// Retain a separate centre, radii and skin attachment for each socket.
export function measureSockets(geometry){
  const p=geometry.attributes.position;
  return [-1,1].map(side=>{
    const box=new THREE.Box3(),v=new THREE.Vector3();
    let anchor=0;
    for(let i=0;i<p.count;i++){
      if(p.getX(i)*side<=0)continue;
      v.fromBufferAttribute(p,i);
      if(v.z>box.max.z)anchor=i;
      box.expandByPoint(v);
    }
    const c=box.getCenter(new THREE.Vector3()),r=box.getSize(new THREE.Vector3()).multiplyScalar(.5);
    if(box.isEmpty()||r.x<.008||r.x>.02||r.z<.006||r.y<.008)return null;
    return {c,r,anchor};
  });
}

// An ellipsoid in bind pose with a slightly raised central cornea. The iris
// rings are denser than the back of the eyeball, away from the visible aperture.
export function makeEyes(source,compact=false){
  const fit=source.userData.portrait;
  const {sockets,lidTint}=fit;
  const lid=fit.expression?.lid||0;
  const src=source.attributes, steps=compact?10:24,angles=compact?[0,.27,.46,.8,1.29,2.04,Math.PI]:[0,.13,.25,.36,.445,.54,.69,.9,1.14,1.42,1.8,2.28,2.72,Math.PI];
  const cols=compact?8:20,rows=compact?2:5;
  const pos=[],uv=[],weights=[],joints=[],detail=[],tris=[],glance=[],blink=[];
  for(const {c,r,anchor} of sockets){
    const side=Math.sign(c.x),start=pos.length/3;
    const pigment=src.vest.getZ(anchor);
    for(let i=0;i<angles.length;i++){
      const a=angles[i];
      for(let j=0;j<steps;j++){
        const b=j*Math.PI*2/steps;
        const x=Math.cos(b)*Math.sin(a)*r.x,y=Math.sin(b)*Math.sin(a)*r.y;
        const bulge=.00055*(1-smooth(a,0,.54));
        const z=Math.cos(a)*r.z+bulge-.00043;
        pos.push(c.x+x,c.y+y,c.z+z);
        uv.push(j/steps,a/Math.PI);
        for(let h=0;h<4;h++){
          joints.push(src.skinIndex.getComponent(anchor,h));
          weights.push(src.skinWeight.getComponent(anchor,h));
        }
        // Gentle convergence; both pupils follow the same world-space glance.
        detail.push((x+side*.00028)/.00605,(y+.00053)/.00605,pigment);
        glance.push(.105*z,0,-.105*x);
        blink.push(-.14*x,-.08*y,-.00095);
        if(i===0)continue;
        const u=start+(i-1)*steps+j,v=start+(i-1)*steps+(j+1)%steps;
        if(i>1)tris.push(u,u+steps,v);
        if(i<angles.length-1)tris.push(v,u+steps,v+steps);
      }
    }
    // The eyelids are separate curved patches sharing the eye draw call.
    // The upper one travels farther and meets a shallow arc below the pupil.

    for(const upper of [true,false]){
      const first=pos.length/3,sign=upper?1:-1;
      for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
        const u=2*i/cols-1,t=j/rows;
        const x=u*r.x*.995, arch=Math.max(0,1-u*u);
        const corner=-.00055+.00044*u*side;
        const line=corner-.00115*arch;
        const rim=corner+sign*arch*(upper ? .00305+.00048*lid : .00326);
        const far=corner+sign*.0112*Math.sqrt(arch);
        const open=rim+(far-rim)*t;
        const closed=line+(far-line)*t-sign*.00072*(1-t);
        const surface=dy=>r.z*Math.sqrt(Math.max(0,1-(x/r.x)**2-(dy/r.y)**2));
        const offset=.00077-.00135*t*t;
        const depth=surface(open)+offset;
        pos.push(c.x+x,c.y+open,c.z+depth);
        blink.push(0,closed-open,surface(closed)-surface(open)+.0008*(1-t));
        glance.push(0,0,0);
        uv.push(.5+u*.5,t);
        const lash=upper ? .85 : .29;
        detail.push(lidTint[0]+(x+side*.036)*1.04,lidTint[1]+.026+.005*t,
          -.86+lash*.82*Math.exp(-j*3));
        for(let h=0;h<4;h++){
          joints.push(src.skinIndex.getComponent(anchor,h));
          weights.push(src.skinWeight.getComponent(anchor,h));
        }
        if(!j||!i)continue;
        const d=first+j*(cols+1)+i,b=d-cols-1,a=b-1,l=d-1;
        if(upper)tris.push(a,b,l,l,b,d);
        else tris.push(a,l,b,l,d,b);
      }
    }
  }
  const g=new THREE.BufferGeometry();
  for(const [k,a,n] of [['position',pos,3],['uv',uv,2],['skinWeight',weights,4],['vest',detail,3]])
    g.setAttribute(k,new THREE.Float32BufferAttribute(a,n));
  g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(joints,4));
  g.setIndex(tris);g.computeVertexNormals();
  const normal=g.attributes.normal;
  for(let i=0;i<2;i++)for(let j=0;j<steps;j++){
    const k=i*(steps*angles.length+2*(cols+1)*(rows+1))+j;
    normal.setXYZ(k,0,0,1);normal.setXYZ(k+steps*(angles.length-1),0,0,-1);
  }
  g.morphTargetsRelative=true;
  g.morphAttributes.position=[blink,glance,new Float32Array(pos.length)].map(a=>new THREE.Float32BufferAttribute(a,3));
  g.computeBoundingSphere();
  return g;
}

// Fair the interior of the new mesh, leaving open boundaries, texture seams,
// lip borders and joints fixed. Cap movement at a fraction of a millimetre.
export function fairFace(g,fit){
  const p=g.attributes.position,n=g.attributes.normal,idx=g.index.array;
  const sum=new Float32Array(p.count*3),degree=new Uint16Array(p.count);
  const boundary=new Set(),count=p.count;
  const {eyeY,eyeZ,eyeX}=fit;
  for(let i=0;i<idx.length;i+=3)for(let j=0;j<3;j++){
    const a=idx[i+j],b=idx[i+(j+1)%3];
    const k=Math.min(a,b)*count+Math.max(a,b);
    if(!boundary.delete(k))boundary.add(k);
    degree[a]++;
    sum[a*3]+=p.getX(b);sum[a*3+1]+=p.getY(b);sum[a*3+2]+=p.getZ(b);
  }
  for(const k of boundary){degree[Math.floor(k/count)]=0;degree[k%count]=0;}
  const v=new THREE.Vector3(),d=new THREE.Vector3(),b=new THREE.Vector3();
  for(let i=0;i<p.count;i++){
    if(degree[i]<4)continue;
    v.fromBufferAttribute(p,i);
    if(v.z<eyeZ-.067||Math.abs(v.y-eyeY)>.122||Math.abs(v.x)>.087)continue;
    const rim=Math.hypot(Math.abs(v.x)-eyeX,v.y-eyeY);
    const amount=smooth(rim,.012,.024)*smooth(v.z-eyeZ,-.067,-.026);
    d.fromArray(sum,i*3).divideScalar(degree[i]).sub(v);
    b.fromBufferAttribute(n,i).normalize();
    d.addScaledVector(b,-.72*d.dot(b)).multiplyScalar(.32*amount).clampLength(0,.00068);
    v.add(d);
    p.setXYZ(i,v.x,v.y,v.z);
  }
  // Blend area-weighted shading only on the reworked surface.
  const old=n.clone();
  g.computeVertexNormals();
  for(let i=0;i<p.count;i++){
    const k=degree[i]?smooth(p.getZ(i)-eyeZ,-.067,-.02)*.38:0;
    b.fromBufferAttribute(old,i).lerp(v.fromBufferAttribute(n,i),k).normalize();
    n.setXYZ(i,b.x,b.y,b.z);
  }
}
