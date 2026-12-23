import * as THREE from 'three';

const smooth=THREE.MathUtils.smoothstep;
// Dimensions in metres. Offsets are relative to the bind-pose eyes.
const cuts=[
  // crown lift, wave, part direction, curl
  [.015,.003,.45,.38], [.009,.002,-.2,0], [.009,.003,.1,.79],
  [.011,.002,.85,0], [.014,.003,-.8,0], [.011,.002,0,0],
  [.014,.003,1,0], [.008,.004,.2,1], [.017,.003,.76,0]
];

// Sweep the auburn bob away from the part. The curved hairline turns
// under at the temples and falls into shorter layers at the nape.
function bobPoint(a,t){
  const {sin,cos,PI}=Math;
  const s=sin(a),c=cos(a),front=smooth(c,.31,.9);
  const side=smooth(-s,-.25,.75);
  const part=Math.exp(-Math.pow((s-.38)/.115,2))*front;
  const wave=sin(10*a+2.9*t+.72*sin(5*a-4*t)),fine=cos(19*a+6*t+sin(6*a));
  const lock=.62*wave+.24*fine+.14*sin(33*a-4*t);
  const rim=smooth(t,.7,1);
  const curtain=smooth(c,.29+.053*s,.978+.035*s);
  const fringe=.050+.012*s+.004*part-.007*s*s+.004*wave+.0011*fine;
  const hem=-.056-.013*s*s-.009*side+.005*lock+.003*sin(4*a);
  const edge=THREE.MathUtils.lerp(hem,fringe,curtain);
  const v=t*(PI/2-Math.asin(Math.max(0,edge)/.132));
  const root=(1-t)**2, cascade=sin(PI*t);
  const bend=.115*cascade*sin(2*a)-.34*cascade+.078*sin(4*a+5.6*t)*cascade;
  const phi=a+bend;
  const volume=.044*lock+.026*cos(5*a-4*t);
  const extent=sin(v)*(1+volume-(.135+.104*(1-front))*rim-.042*part+.14*cascade);
  const x=(.093+.002*side)*extent*sin(phi)+.018*root;
  const depth=.106+.009*front;
  const z=depth*extent*cos(phi)-.081-.005*root;
  const y=.13*cos(v)+Math.min(0,edge)*smooth(t,.42,1)+.004*root
    +(.006*lock+.014*side-.006*part)*cascade;
  const light=(.91+.35*lock-.35*part+.04*sin(53*a+5*t))*(1-.22*rim-.18*root);
  return [x,y,z,5*a/(2*PI)+.037*wave+.01*fine,1.14*t,light];
}

// The short silver cut follows the skull from an offset part to a rolled
// hem at the nape. The strand coordinate follows the same curves as the
// geometry. Bind the entire cut to the head, clear of the collar.
function shortHair(root,fit,auburn=false){
  let cap,fringe;
  root.traverse(o=>{
    if(o.material?.name==='hair_cap')cap=o;
    if(o.material?.name?.endsWith(auburn?'ponytail01':'bob02'))fringe=o;
  });
  const joint=cap?.skeleton?.bones.findIndex(b=>b.name==='Head');
  if(!cap||!fringe||!(joint>=0))return;
  const g=new THREE.BufferGeometry(),p=[],idx=[],strand=[],bones=[],weights=[];
  const count=96,rings=17;
  for(let j=0;j<=rings;j++)for(let k=0;k<=count;k++){
    const t=j/rings,a=2*Math.PI*k/count;
    if(auburn){
      const [x,y,z,u,v,tone]=bobPoint(a,t);
      p.push(x,fit.eyeY+y,fit.eyeZ+z);
      strand.push(u,v,tone);
    }else{
      const s=Math.sin(a),c=Math.cos(a);
      const wave=Math.sin(9*a+.8*Math.cos(6*a)+t*4.6);
      const fine=Math.cos(23*a+2.1*Math.sin(5*a)+t*4.);
      const layer=.53*wave+.33*fine+.14*Math.sin(35*a-3*t);
      const front=smooth(c,.025,.68);
      const edge=-.055+.101*front+.015*s*front-.008*s*s*front
        +.005*Math.sin(4*a+.61)+.0014*layer+.061*smooth(Math.abs(s),.873,1)*smooth(s,-.8,.45);
      const v=t*Math.acos(edge/.126);
      const roll=smooth(t,.78,1);
      const bend=.31*(1-t)*Math.sin(a-.53)+.29*Math.sin(5.55*t-.26)*(1-.10*front)+.12*Math.sin(8*t+2*a);
      const r=Math.sin(v)*(1+.052*layer-.125*roll);
      const x=.094*r*Math.sin(a+bend)+.023*(1-t)**2;
      const z=.113*r*Math.cos(a+bend)-.081-.012*(1-t);
      const y=.126*Math.cos(v)+.008*Math.sin(v)*(layer*(1-.83*roll)-.46*s)-.004*(1-t);
      p.push(x,fit.eyeY+y,fit.eyeZ+z);
      strand.push(5*k/count+.033*wave+.012*fine,1.15*t,.92+.18*layer-.29*roll);
    }
    bones.push(joint,0,0,0);weights.push(1,0,0,0);
    const i=j*(count+1)+k;
    if(k&&j){
      const b=i-count-1;
      if(j>1)idx.push(b-1,i-1,b);
      idx.push(i-1,i,b);
    }
  }
  if(auburn){
    // Curl the last row back under the bob so it has a rounded rim,
    // including in profile. Carry the strand coordinates across the fold.
    const rim = rings*(count+1);
    for(let j=1;j<=3;j++)for(let k=0;k<=count;k++){
      const i=rim+k, n=i+j*(count+1), t=j/3;
      const a=k*2*Math.PI/count, front=smooth(Math.cos(a),.12,.72);
      const tuck=1-(1-.07*front)*.215*t*t;
      const y=p[3*i+1]-fit.eyeY;
      p.push(p[3*i]*tuck,fit.eyeY+y-.009*Math.sin(Math.PI*t)+.014*t,
        (p[3*i+2]-fit.eyeZ+.081)*tuck+fit.eyeZ-.081);
      strand.push(strand[3*i],1.14+.045*t,strand[3*i+2]*(1-.61*t));
      bones.push(joint,0,0,0);weights.push(1,0,0,0);
      if(k)idx.push(n-count-2,n-1,n-count-1,n-1,n,n-count-1);
    }

  }
  g.setIndex(idx);
  g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
  g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(bones,4));
  g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
  g.setAttribute('vest',new THREE.Float32BufferAttribute(strand,3));
  g.computeVertexNormals();
  const normal=g.attributes.normal,n=new THREE.Vector3(),m=new THREE.Vector3();
  for(let i=0;i<normal.count;i++){
    n.fromBufferAttribute(g.attributes.position,i);
    n.set(n.x*1.17,n.y-fit.eyeY,n.z-fit.eyeZ+.081).normalize();
    const u=i%(count+1);
    if(i>count&&u!==0&&u!==count)n.lerp(m.fromBufferAttribute(normal,i),.52).normalize();
    normal.setXYZ(i,n.x,n.y,n.z);
  }
  if(auburn)cap.material=cap.material.clone();
  cap.material.userData.comb=[0,0,-1];
  cap.geometry=g;
  fringe.removeFromParent();
  return true;
}

// A baseball cap hides the long hair cards. The exposed crop needs its
// own continuous hairline. Sample the bind-pose scalp once, following
// the brow, the sideburn and the notch above each ear down to the nape.
function fittedCrop(o,body,fit,id,top){
  const joint=o.skeleton?.bones.findIndex(b=>b.name==='Head');
  if(!(joint>=0)||!body.index)return false;
  const {sin,cos,abs,PI}=Math;
  const centre=new THREE.Vector3(0,fit.eyeY+.007,fit.eyeZ-.085);
  const dir=new THREE.Vector3(),hit=dir.clone(),ray=new THREE.Ray(centre,dir);
  const neck=o.skeleton.bones.findIndex(b=>b.name==='Neck');
  const neck1=o.skeleton.bones.findIndex(b=>b.name==='Neck1');
  const src=body.attributes.position,index=body.index.array;
  const faces=[],vertices=[];
  function point(k){
    return vertices[k] ||= new THREE.Vector3().fromBufferAttribute(src,k);
  }
  for(let i=0;i<index.length;i+=3){
    const a=index[i],b=index[i+1],c=index[i+2];
    if(Math.max(src.getY(a),src.getY(b),src.getY(c))<fit.eyeY-.071)continue;
    const p=point(a),q=point(b),r=point(c);
    // Skip the internal mouth, nose and the eye sockets.
    if(Math.min(p.y,q.y,r.y)<fit.eyeY+.018 && Math.min(p.z,q.z,r.z)>fit.eyeZ-.043)continue;
    faces.push([p,q,r,Math.min(p.x,q.x,r.x),Math.max(p.x,q.x,r.x),Math.min(p.z,q.z,r.z),Math.max(p.z,q.z,r.z)]);
  }
  const boy=id===6;
  const cols=72,rings=[0,.025,.071,.15,.24,.32,.40,.48,.56,.64,.72,.80,.88,.95,1];
  const outer=[],crown=[],flow=[],pos=[],idx=[],strand=[],normal=[],bones=[],weights=[];
  for(let k=0;k<=cols;k++){
    const a=2*PI*k/cols-PI,u=abs(a),s=sin(a),c=cos(a);
    const section=faces.filter(f=>(s>0?f[4]>=0:f[3]<=0)&&(c>0?f[6]>=centre.z:f[5]<=centre.z));
    const temple=boy ? 1.295 : 1.23;
    let line=boy ? .382+.129*s+.031*cos(6*a)+.013*sin(10*a) :
      .523+.041*s+.029*cos(6*a)+.008*sin(10*a);
    // Follow the helix instead of cutting a horizontal shelf across it.
    // Keep the rim of the ear just visible, tapering into the sideburn.
    const arch=boy ? .002 : .092;
    line+=(arch-line)*smooth(u,.61,temple);
    const sideburn=abs(u-temple);
    line-=boy ? .222*(1-smooth(sideburn,.012,.218)) : .138*(1-smooth(sideburn,.049,.198));
    if(boy)line-=.56*smooth(u,1.656,2.13)+.086*smooth(u,2.13,2.92);
    else line-=.65*smooth(u,1.78,2.24)+.036*smooth(u,2.23,2.91);
    line+=.005*sin(17*a)+.004*cos(29*a);
    for(let j=0;j<rings.length;j++){
      const t=rings[j],b=line+(PI/2-line)*t;
      dir.set(s*cos(b),sin(b),c*cos(b));
      let radius=0;
      for(const tri of section){
        if(ray.intersectTriangle(tri[0],tri[1],tri[2],false,hit))
          radius=Math.max(radius,hit.distanceTo(centre));
      }
      // A separate ear mesh can leave a small opening in the scalp.
      const estimate=1/Math.hypot(dir.x/.072,dir.y/.099,dir.z/.094);
      radius=THREE.MathUtils.clamp(radius,estimate*.78,estimate*1.30);
      const wave=sin(16*a+3*t+sin(4*a)),roll=smooth(t,0,.135);
      const r=radius+.0018+.002*smooth(u,1.63,2.42)*(1-t)+roll*(.004+.0006*wave)*(1-.50*t);
      pos.push(centre.x+r*dir.x,centre.y+r*dir.y,centre.z+r*dir.z);
      normal.push(dir.x,dir.y,dir.z);
      strand.push(6*k/cols+.22*t+.136*sin(a)*t+.018*wave+.024*sin(7*a-2*t),
        (b-line)*.59,(.945+.128*wave)*(.70+.30*roll));
      // Match the neck blend on the skin below the occiput. The hair
      // above the ears stays rigidly attached to the skull.
      const nape=neck>=0&&neck1>=0 ? smooth(u,1.78,2.37)*smooth(-r*dir.y,.002,.066) : 0;
      bones.push(joint,Math.max(neck,0),Math.max(neck1,0),0);
      weights.push(1-.69*nape,.42*nape,.27*nape,0);
      if(top){
        // Sweep the top back in one continuous piece. Start inside the
        // short cut and keep the hairline, UVs and skinning in register.
        const front=smooth(c,-.83,.91);
        const lift=boy ? (1-Math.exp(-14*front**4*t-10*t*t))*smooth(r*dir.y,-.024,.054-.025*front**4) :
          smooth(t,.052,.368)*smooth(r*dir.y,-.022,.080);
        const form=1/Math.hypot(dir.x/.084,dir.y/.120,dir.z/.121);
        const curl=.55*wave+.45*sin(7*a+5*t);
        const volume=(.009*front+.003*sin(4*a-2*t)+.002*curl)*(1-t)+
          (boy ? (-.007*front**4+.0016*sin(a*3+1.8))*(1-t)+.003*t : 0);
        const gap=.007*t*dir.x+.003*dir.z;
        const root=THREE.MathUtils.lerp(r-(boy ? .00028 : .0018),Math.max(form+volume,r+.0025-gap),lift);
        crown.push(centre.x+root*dir.x+.007*lift*t,
          centre.y+root*dir.y,centre.z+root*dir.z+.003*lift);
        flow.push(strand.at(-3)+(boy ? smooth(t,.06,.9) : smooth(lift,.31,1))*(.10*s+.196*t+.032*curl),
          strand.at(-2),strand.at(-1)*(1+.26*lift*curl));
      }
      const d=k*rings.length+j,h=d-rings.length;
      if(k&&j){
        if(top&&j>1){
          outer.push(h-1,d-1,h);
          if(j<rings.length-1)outer.push(h,d-1,d);
        }
        if(j>4&&j%2)continue;
        const step=j>4?2:1;
        idx.push(h-step,d-step,h);
        if(j<rings.length-1)idx.push(h,d-step,d);
      }
    }
  }
  const g=new THREE.BufferGeometry();
  g.setIndex(idx);
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('normal',new THREE.Float32BufferAttribute(normal,3));
  g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(bones,4));
  g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
  g.setAttribute('vest',new THREE.Float32BufferAttribute(strand,3));
  if(top){
    top.geometry=g.clone();
    top.geometry.setIndex(outer);
    top.geometry.setAttribute('position',new THREE.Float32BufferAttribute(crown,3));
    top.geometry.setAttribute('vest',new THREE.Float32BufferAttribute(flow,3));
    top.material=o.material.clone();
    top.material.name=boy?'Human.short03':'Human.short01';
    top.material.userData.comb=[0,0,-2];
  }
  o.material=o.material.clone();
  o.material.userData.comb=[0,0,-2];
  o.geometry=g;
  return true;
}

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
  const silver=id===3&&shortHair(root,fit);
  let crop,topLayer;
  if(id===6||id===8)root.traverse(o=>{
    if(o.material?.name==='hair_cap')crop=o;
    if(o.material?.name===(id===6?'Human.short03':'Human.short01'))topLayer=o;
  });
  const trimmed=crop&&fittedCrop(crop,body,fit,id,topLayer);
  root.traverse(o=>{
    if(!o.isSkinnedMesh)return;
    const name=o.material.name,cap=name==='hair_cap',hair=cap||/short0|bob0|ponytail|long0|afro/.test(name);
    if(silver&&hair)return;
    if(trimmed&&(o===crop||o===topLayer))return;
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
        // Shorten only below the lip rim. Fade under the jaw and into the
        // cheeks to preserve the neck and both sides of the mouth seam.
        const under=mouthY-eyeY-y;
        const amount=id===2 ? .011 : id===7 ? .0045 : id===1 ? .004 : 0;
        const chin=amount*smooth(under,.016,.047)*smooth(z,-.082,-.021)
          *(1-smooth(Math.abs(x),.021,.065))*(1-smooth(under,.06,.078));
        const round=chin*smooth(under,.033,.05);
        p.setXYZ(i,x+Math.sign(x)*(.003*cheek+.002*jaw),eyeY+y+chin,
          eyeZ+z+.0026*cheek-.0035*nose-.31*round);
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

// Build distinct heads on the existing skeletons. Animation clips, skin
// textures, clothing and the measured seating presets stay shared.
export function varyPortrait(root,source){
  let body;
  root.traverse(o=>{if(o.material?.name==='Human.body')body=o;});
  const fit=body?.geometry.userData.portrait;
  if(!fit)return;
  if(source===1)shortHair(root,fit,true);
  root.traverse(o=>{
    if(!o.isSkinnedMesh)return;
    const name=o.material.name;
    if(/hair_cap|short0|afro|ponytail/.test(name)){
      o.material=o.material.clone();
      o.material.color.setHex(source===0 ? 0x45382c : source===1 ? 0x713e2b : 0x251f19);
      if(source===1)return;
      const g=o.geometry=o.geometry.clone(),{position:p,vest}=g.attributes;
      o.material.userData.comb=source===0 ? [.72,.04,0] : [-.38,1,0];
      for(let i=0;i<p.count;i++){
        let x=p.getX(i),y=p.getY(i)-fit.eyeY,z=p.getZ(i)-fit.eyeZ+.085;
        const crown=smooth(y,.014,.122);
        if(source===7){
          const cut=name==='hair_cap'?0:1;
          y-=.018*crown*cut;
          x*=1-.108*cut*smooth(y,-.01,.055);
          z*=1-.07*crown*cut;
          z+=.0028*smooth(z,.058,.082)*smooth(y,.013,.034)*(1-smooth(y,.053,.08));
        }else{
          x+=.01*crown;
          y+=crown*(.006-.12*x);
        }
        p.setXYZ(i,x,fit.eyeY+y,fit.eyeZ+z-.085);
        vest.setXYZ(i,x,y,z);
      }
      g.computeBoundingBox();g.computeBoundingSphere();
    }else if(/Human\.(body|lips|ears)$/.test(name)){
      const g=o.geometry=o.geometry.clone(),p=g.attributes.position;
      g.userData={...g.userData};
      if(source===0){
        o.material=o.material.clone();o.material.userData.stubble=true;
      }
      for(let i=0;i<p.count;i++){
        const x=p.getX(i),y=p.getY(i),z=p.getZ(i),a=Math.abs(x);
        const jaw=smooth(fit.eyeY-y,.012,.058)*(1-smooth(fit.eyeY-y,.104,.136))*
          smooth(z-fit.eyeZ,-.087,-.035)*(1-smooth(a,.062,.079));
        const nose=(1-smooth(a,.006,.02))*smooth(z-fit.eyeZ,.008,.021)*
          smooth(fit.eyeY-y,.008,.023)*(1-smooth(fit.eyeY-y,.037,.054));
        const shape=source===0 ? .11 : source===1 ? -.016 : -.085;
        const chin=smooth(fit.mouthY-y,.015,.037)*(1-smooth(a,.014,.045));
        const cheek = smooth(z-fit.eyeZ,-.056,-.009) *
          (1-smooth(Math.abs(a-.037),.005,.031)) *
          (1-smooth(Math.abs(y-fit.eyeY+.028),.004,.028));
        const round = jaw * chin;
        p.setXYZ(i,x*(1+jaw*shape),y-round*(source===1 ? .001 : .004),
          z+nose*(source===0 ? .0025 : .002) + (source===1 ? .0034*cheek+.003*round : 0));
      }
      g.computeBoundingBox();g.computeBoundingSphere();
    }
  });
}
