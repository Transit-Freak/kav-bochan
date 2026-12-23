import * as THREE from 'three';

const smooth=THREE.MathUtils.smoothstep;
// Dimensions in metres. Offsets are relative to the bind-pose eyes.
const cuts=[
  // crown lift, wave, part direction, curl
  [.019,.004,.45,1], [.009,.002,-.2,0], [.009,.003,.1,1],
  [.011,.002,.85,0], [.014,.003,-.8,0], [.011,.002,0,0],
  [.014,.003,1,0], [.008,.004,.2,1], [.017,.003,.76,0]
];

export function shapeHead(root,file){
  const id=Number(/person_(\d+)$/.exec(file)?.[1]),cut=cuts[id];
  if(!cut)return;
  let body;
  root.traverse(o=>{if(o.material?.name==='Human.body')body=o.geometry;});
  const fit=body?.userData.portrait;
  if(!fit||body.userData.shaped)return;
  body.userData.shaped=true;
  const {eyeY,eyeZ,mouthY}=fit;
  const [lift,wave,sweep,curl]=cut;
  const top=body.boundingBox.max.y-eyeY;
  root.traverse(o=>{
    if(!o.isSkinnedMesh)return;
    const name=o.material.name,cap=name==='hair_cap',hair=cap||/short0|bob0|ponytail|long0|afro/.test(name);
    const g=o.geometry,p=g.attributes.position;
    // Ear shells share a cut edge with the face. Transform both copies
    // identically so changing the cheeks cannot open a seam at the ear.
    if(!hair&&g!==body&&name!=='Human.ears'&&name!=='Human.lips')return;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i), y=p.getY(i)-eyeY,z=p.getZ(i)-eyeZ;
      if(hair){
        const crown=smooth(y,top*.26,top);
        const front=smooth(z,-.114,.014);
        const crest=.66+.23*Math.cos(31*x+sweep*1.45)+.11*Math.cos(z*88+x*51);
        const lock=Math.sin(x*286+z*121+y*53)*Math.cos(y*181-z*127);
        const vol=crown*(cap ? .12 : 1)*(lift*crest+wave*lock);
        const width=1+crown*(cap ? .01 : .095);
        // Pull long bangs above the eyelids while keeping the sides behind the ears.
        const fringe=id===6 ?
          smooth(z,-.034,-.002)*(1-smooth(Math.abs(x),.049,.079))*(1-smooth(y,.005,.08)):0;
        const fringeLine=(cap ? .031 : .039)+.2*x+.002*Math.sin(183*x+46*z);
        const rise=fringe*Math.max(0,fringeLine-y)*.9;
        let px=x*width+vol*sweep*.72-fringe*.007,py=y+vol+rise,pz=z+vol*front*.33+rise*.09;
        if(id===3){
          // Open the bob around both eye sockets. Move the long side sections
          // out towards the temples instead of folding their ends up the face.
          const side=Math.abs(x),part=smooth(z,-.052,-.018)*(1-smooth(y,.026,.071));
          const temple=smooth(side,.008,.036)*(1-smooth(y,.003,.038));
          const arc=.043+.26*x+.003*Math.cos(x*89);
          px+=Math.sign(x)*part*temple*Math.max(0,.069-side);
          py+=part*(1-temple)*Math.max(0,arc-y)*(1-smooth(side,.048,.076));
          pz-=part*temple*.014;
          const end=smooth(-y,.032,.092);
          px*=1.-.069*end;
          py+=.005*end*Math.cos(91*x+38*z);
        }else if(id===4&&!cap){
          py-=.010*crown;
          px-=.007*crown;
        }else if(id===1 || id===5){
          // Separate the tied-back silhouette from the neck.
          const tail=(1-smooth(z,-.205,-.158))*(1-smooth(y,.024,.077));
          px+=tail*(id===1 ? .034 : .012);
          pz-=tail*.028;
        }else if(id===7){
          const curlEdge=smooth(y,.008,.064);
          px*=1+.051*curlEdge;
          py+=.0025*curlEdge*Math.sin(124*x-73*z);
        }
        p.setXYZ(i,px,eyeY+py,eyeZ+pz);
      }else{
        if(y>.048||y<-.153||z<-.105||Math.abs(x)>.09)continue;
        // Soften the cheek-to-jaw transition, keeping the mouth and eye sockets fixed.
        const cheek=smooth(Math.abs(x),.023,.054)*smooth(z,-.105,-.036)*
          Math.exp(-(((y+.043)/.042)**2));
        const jaw=smooth(Math.abs(x),.033,.063)*smooth(z,-.095,-.032)*
          Math.exp(-(((y+eyeY-mouthY+.014)/.028)**2));
        const nose=(1-smooth(Math.abs(x),.002,.019))*smooth(z,.009,.028)*
          Math.exp(-(((y+.032)/.026)**2));
        p.setXYZ(i,x+Math.sign(x)*(.003*cheek+.002*jaw),eyeY+y,eyeZ+z+.0026*cheek-.0035*nose);
      }
    }
    p.needsUpdate=true;
    g.computeBoundingBox();g.computeBoundingSphere();
    if(!hair)return;
    // Store a continuous comb direction across the cap and overlying cards.
    const uv=new Float32Array(p.count*3);
    for(let i=0;i<p.count;i++){
      const x=p.getX(i), y=p.getY(i)-eyeY,z=p.getZ(i)-eyeZ;
      const flow=smooth(y,-.05,.085);
      // Project the temple along the back of the head. A planar X projection
      // folds back on itself here, creating artificial rings around the ears.
      const side=smooth(Math.abs(x),.024,.066);
      const part=x*(1-.24*flow)-sweep*(y*.48+z*.28)*flow+z*.18;
      const back=Math.sign(x)*(.071-.68*(z+.035)+y*(id===3||id===5 ? .08 : .38));
      const u=part+(back-part)*side+.003*Math.sin(41*y+13*z+25*x);
      const v=y-z*(.48+flow*.54);
      uv.set([u*8,v*5,curl],i*3);
    }
    g.setAttribute('vest',new THREE.BufferAttribute(uv,3));
  });
}

// One pre-baked two-channel field. Neutral until decoded, including offline fallback.
const brush=new THREE.DataTexture(new Uint8Array([128,128,128,255]),1,1);
brush.needsUpdate=true;
export const fibreField={value:brush};
let requested=false;
export function loadFibres(){
  if(requested||typeof window==='undefined')return;
  requested=true;
  new THREE.TextureLoader().load(new URL('../assets/people/fibre.png',import.meta.url).href,t=>{
    t.wrapS=t.wrapT=THREE.RepeatWrapping;
    t.flipY=false;
    fibreField.value=t;
  },undefined,()=>{requested=false;});
}

// Tapered locks are attached to the existing hair cap. They share its
// material, head bone and draw call. Build once per cut only for close walkers.
const styles=new WeakMap(),queued=new WeakSet();
export function detailHair(w,near){
  const h=w.hairDetail;
  if(!h)return;
  if(!near||!h.mesh.material.visible){h.mesh.geometry=h.base;return;}
  if(!styles.has(h.base)){
    if(typeof window==='undefined')styles.set(h.base,makeLocks(h));
    else{
      if(!queued.has(h.base)){
        queued.add(h.base);
        const build=()=>{styles.set(h.base,makeLocks(h));queued.delete(h.base);};
        if(typeof requestIdleCallback==='function')requestIdleCallback(build,{timeout:1600});
        else setTimeout(build,80);
      }
      return;
    }
  }
  h.mesh.geometry=styles.get(h.base);
}
function makeLocks({base,outer,id,fit}){
  const attr=base.attributes,p=attr.position,src=outer.attributes.position;
  const candidates=[],head=fit.eyeY,center=fit.eyeZ-.085;
  const [, ,sweep,curl]=cuts[id];
  let seed=2026+id;
  const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  let anchor=0;
  for(let i=1;i<p.count;i++)if(p.getY(i)>p.getY(anchor))anchor=i;
  for(let i=0;i<src.count;i++){
    const y=src.getY(i)-head,x=src.getX(i),z=src.getZ(i)-center;
    if(y>.038 && Math.abs(x)<.108 && z>-.1 && (z<.045||y>.084))candidates.push(i);
  }
  if(!candidates.length||!base.index)return base;
  const locks=curl?184:136,segments=curl?6:4,stride=(segments+1)*2;
  const g=new THREE.BufferGeometry(),count=p.count+locks*stride;
  for(const [name,a] of Object.entries(attr)){
    const b=new THREE.BufferAttribute(new a.array.constructor(count*a.itemSize),a.itemSize,a.normalized);
    for(let i=0;i<p.count;i++)b.copyAt(i,a,i);
    g.setAttribute(name,b);
  }
  const indices=Array.from(base.index.array),dst=g.attributes;
  const root=new THREE.Vector3(),normal=root.clone(),along=root.clone(),cross=root.clone(),v=root.clone();
  for(let k=0;k<locks;k++){
    const sample=candidates[Math.floor(rnd()*candidates.length)];
    root.fromBufferAttribute(src,sample);
    normal.set(root.x,(root.y-head)*.8,root.z-center).normalize();
    const sign=root.x<0?-1:1;
    along.set(.8*sweep+sign*.16,-.55+(id===1 ? .63 : 0),-.68+.22*rnd()).projectOnPlane(normal);
    if(along.lengthSq()<.001)along.set(1,0,0).projectOnPlane(normal);
    along.normalize();
    cross.crossVectors(normal,along).normalize();
    const phase=rnd()*6.283, length=(curl ? .008+.007*rnd() : .012+.014*rnd())*(normal.z>.5 ? .58 : 1);
    const width=.00032+.0009*rnd(), arch=.0017+.0027*rnd();
    const u=outer.attributes.vest.getX(sample),v0=outer.attributes.vest.getY(sample);
    const start=p.count+k*stride;
    for(let j=0;j<=segments;j++){
      const t=j/segments,curve=Math.sin(Math.PI*t),theta=phase+6.28*t;
      const out=arch*curve-.0035*(1-t)-.004*t*t+(curl ? .0015*curve*Math.sin(theta):0);
      const side=curl ? .0021*curve*Math.cos(theta):.002*curve*Math.sin(phase);
      for(let q=0;q<2;q++){
        const i=start+j*2+q;
        v.copy(root).addScaledVector(normal,out).addScaledVector(along,length*t)
          .addScaledVector(cross,side+(2*q-1)*width*(1-.96*t));
        dst.position.setXYZ(i,v.x,v.y,v.z);
        v.copy(normal).addScaledVector(cross,(q-.5)*.6).normalize();
        dst.normal.setXYZ(i,v.x,v.y,v.z);
        dst.vest.setXYZ(i,u+q*.014,v0+t*.14,curl);
        dst.skinIndex.copyAt(i,attr.skinIndex,anchor);
        dst.skinWeight.copyAt(i,attr.skinWeight,anchor);
        if(dst.uv)dst.uv.copyAt(i,attr.uv,anchor);
      }
      const i=start+j*2;
      if(j)indices.push(i-2,i,i-1,i-1,i,i+1);
    }
  }
  g.setIndex(indices);g.computeBoundingSphere();
  return g;
}
