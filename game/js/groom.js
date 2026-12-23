import * as THREE from 'three';

const smooth=THREE.MathUtils.smoothstep;
// Dimensions in metres. Offsets are relative to the bind-pose eyes.
const cuts=[
  // crown lift, wave, part direction, curl
  [.015,.003,.45,.38], [.009,.002,-.2,0], [.009,.003,.1,.79],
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
        const vol=crown*(cap ? .12 : 1)*(lift*crest+.5*wave*lock);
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
        if(cap){
          // Cover the temples just above the ears, without lowering the fringe.
          const side=smooth(Math.abs(x),.047,.07)*smooth(y,-.016,.025);
          px+=Math.sign(x)*.0023*side;
          // Recess the solid hairline slightly behind the textured ends.
          // Keep the sweeping bob and long fringe in their fitted position.
          if(id!==3&&id!==5&&id!==6){
            const line=smooth(z,-.042,-.005)*(1-smooth(y,top*.7,top));
            py+=line*(id===0||id===2||id===7 ? .008 : .004);
            pz-=.0016*line;
          }
          py+=.0012*crown;
        }else{
          // Ease pointed tips back into a rounded crown. Only touch the
          // upper silhouette so tied hair and the sides keep their volume.
          const curlLift=id===7 ? .034 : id===4 ? .012 : .017;
          const limit=top+curlLift-(id===7 ? 3.45 : 4.8)*(px*px+.73*(pz+.084)**2);
          const high=smooth(y,.063,.099);
          py-=.87*Math.max(0,py-limit)*high;
          if(id===0||id===4||id===8){
            // Tuck unsupported tufts at the back into the underlying cap.
            const back=smooth(-pz,.138,.181);
            const arc=.194-.53*Math.max(0,py-.032)-2.65*px*px;
            pz+=back*smooth(y,.018,.071)*Math.max(0,-pz-arc);
            px*=1-.058*high;
          }
        }
        if(id===0){
          // Blend the notched temples into the sideburn, then taper the nape.
          const side=smooth(Math.abs(x),.049,.062)*(1-smooth(y,.055,.075));
          const edge=-.051+.255*y;
          if(cap){
            const tip=(1-smooth(y,.001,.016))*smooth(z,-.077,-.069);
            py+=tip*Math.max(0,.002-y);
            px*=1+.069*smooth(y,.025,.073);
            px+=Math.sign(x)*.003*(1-smooth(y,-.005,.015))*smooth(z,-.082,-.062);
            pz+=side*smooth(z,-.063,-.049)*smooth(y,.006,.022)*(edge-z);
          }else{
            pz-=side*Math.max(0,pz-edge+.004);
            py+=.020*smooth(-y,.046,.065)*smooth(-z,.114,.142);
            px*=1-.18*smooth(-y,.003,.027)*smooth(z,-.096,-.071);
            py+=.008*smooth(-y,0,.007)*smooth(z,-.089,-.072);
            px*=1-smooth(y,.035,.076)*(.127-.065*smooth(z,-.11,-.048));
            pz+=smooth(-z,.147,.18)*smooth(-y,-.042,.029)*.018;
          }
        }else if(id===2&&!cap){
          px*=.952;
          py-=.006*crown;
          pz-=.005*front;
        }else if(id===3){
          // Round the short edge of the asymmetric part above the brow.
          const part=smooth(z,-.028,0)*smooth(y,.022,.051)*(1-smooth(y,.06,.087));
          py-=part*Math.max(0,py-.047-.09*x);
        }
        if(id===4||id===8){
          // On the close cut both layers need clearance over the temples.
          const temple=smooth(Math.abs(x),.052,.069)*smooth(y,.005,.034)*
            (1-smooth(y,.05,.082))*(1-smooth(Math.abs(z+.099),.018,.046));
          px+=Math.sign(x)*.005*temple;
          if(!cap){
            const nape=(1-smooth(y,-.035,-.012))*smooth(-z,.08,.118);
            px*=1-.058*nape;
            pz-=nape*Math.max(0,pz+.133);
          }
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
    // Comb both surfaces in the same head space. A continuous normal
    // across overlapping cards prevents black flecks and wedges at the roots.
    const uv=new Float32Array(p.count*3),norm=g.attributes.normal;
    const n=new THREE.Vector3(),axis=n.clone();
    const long=id===1||id===3||id===5;
    o.material.userData.comb=[sweep,curl,long?1:0];
    for(let i=0;i<p.count;i++){
      const x=p.getX(i), y=p.getY(i)-eyeY,z=p.getZ(i)-eyeZ+.085;
      uv.set([x,y,z],i*3);
      axis.set(x*1.14,(y-.008)*.93,z*.92).normalize();
      const scalp=long?smooth(y,-.105,.046)*(1-smooth(-z,.08,.14)):1;
      n.fromBufferAttribute(norm,i).lerp(axis,.92*scalp).normalize();
      norm.setXYZ(i,n.x,n.y,n.z);
    }
    norm.needsUpdate=true;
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
