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
    if(!hair&&g!==body)return;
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
        const fringe=(id===6||(id===3&&!cap)) ?
          smooth(z,-.034,-.002)*(1-smooth(Math.abs(x),.049,.079))*(1-smooth(y,.005,.08)):0;
        const fringeLine=id===6 ? (cap ? .031 : .039)+.2*x+.002*Math.sin(183*x+46*z) : .016;
        const rise=fringe*Math.max(0,fringeLine-y)*.9;
        p.setXYZ(i,x*width+vol*sweep*.72-fringe*.007,eyeY+y+vol+rise,eyeZ+z+vol*front*.33+rise*.09);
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
      const u=x*(1-.24*flow)-sweep*(y*.48+z*.28)*flow+.005*Math.sin(41*y+13*z+25*x)+z*.31;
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
