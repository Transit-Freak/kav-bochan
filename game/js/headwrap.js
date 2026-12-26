import * as THREE from 'three';
import {fibreField,loadFibres} from './groom.js';

const {PI,sin,cos}=Math;
const turn=2*PI;

// Parametric cloth and hardware panels share one indexed draw per accessory.
// Join the normals across the texture seam on closed rings.
function surface(){
  const pos=[],uv=[],col=[],index=[],seams=[];
  function panel(cols,rows,fn,flip=false,closed=true){
    const start=pos.length/3;
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const [x,y,z,tone=1,u=i/cols,v=j/rows]=fn(i/cols,j/rows,j);
      pos.push(x,y,z);uv.push(u,v);col.push(tone,tone,tone);
      const d=start+j*(cols+1)+i,b=d-cols-1;
      if(closed&&i===cols)seams.push([d-cols,d]);
      if(i&&j){
        if(flip)index.push(b-1,d-1,b,d-1,d,b);
        else index.push(b-1,b,d-1,d-1,b,d);
      }
    }
  }
  function finish(){
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
    g.setIndex(index);g.computeVertexNormals();
    const n=g.attributes.normal,p=new THREE.Vector3(),q=new THREE.Vector3();
    for(const [a,b] of seams){
      p.fromBufferAttribute(n,a).add(q.fromBufferAttribute(n,b)).normalize();
      for(const i of [a,b])n.setXYZ(i,p.x,p.y,p.z);
    }
    g.computeBoundingSphere();
    return g;
  }
  return {panel,finish};
}

// Use the line between the ears as the horizontal axis. A slight head
// turn in the idle pose must not move one ear pad away from the skin.
export function fitHeadgear(verts,head){
  const v=new THREE.Vector3(),ears=[new THREE.Box3(),new THREE.Box3()];
  for(const {o,P} of verts)if(/ears?/i.test(o.material?.name||'')){
    for(let i=0;i<P.length;i+=3){
      v.fromArray(P,i);
      ears[Number(v.x>head.cx)].expandByPoint(v);
    }
  }
  const [left,right]=ears.map(b=>b.getCenter(new THREE.Vector3()));
  const span=right.distanceTo(left),measured=span>.105&&span<.22&&ears.every(b=>!b.isEmpty());
  const centre=measured ? left.clone().lerp(right,.5) : new THREE.Vector3(head.cx,head.base-.066,head.cz);
  const x=measured ? right.sub(left).normalize() : new THREE.Vector3(1,0,0);
  const z=new THREE.Vector3().crossVectors(x,new THREE.Vector3(0,1,0)).normalize();
  const y=new THREE.Vector3().crossVectors(z,x);
  const basis=new THREE.Matrix4().makeBasis(x,y,z).setPosition(centre);
  const local=basis.clone().invert(),crown=new THREE.Box3();
  let rise=.09,half=.07,skin=.11,width=0;
  for(const {o,kind,P} of verts){
    if(kind!=='hair'&&kind!=='skin')continue;
    for(let i=0;i<P.length;i+=3){
      v.fromArray(P,i).applyMatrix4(local);
      if(v.y<-.04)continue;
      if(kind==='skin')skin=Math.max(skin,v.y);
      if(measured&&/ears?/i.test(o.material.name))half=Math.max(half,Math.abs(v.x));
      if(Math.abs(v.z)<.022){
        rise=Math.max(rise,v.y);
        if (v.y>.036)width=Math.max(width,Math.abs(v.x));
      }
      if((kind==='skin'||o.material.name==='hair_cap')&&v.y>.034 && v.z>-.127)crown.expandByPoint(v);
    }
  }
  const size=crown.getSize(new THREE.Vector3()),mid=crown.getCenter(new THREE.Vector3());
  const clamp=THREE.MathUtils.clamp;
  const base=clamp(skin-.088,.04,.055);
  const visor=basis.clone().multiply(new THREE.Matrix4().makeTranslation(mid.x,base,mid.z))
    .scale(new THREE.Vector3(clamp(.5*size.x+.009,.086,.12),
      clamp(crown.max.y-base+.009,.088,.136),clamp(.5*size.z+.008,.103,.14)));
  const bandHalf=measured ? clamp(width*1.035,half,half*1.16) : .085;
  const audio=basis.clone().scale(new THREE.Vector3(bandHalf,
    clamp(rise+.004,.106,.183),.092));
  return {audio,visor};
}

export function headphonesGeo(){
  const {panel,finish}=surface();
  // Padded headband with a flatter underside and short sliders.
  panel(10,36,(s,t)=>{
    const a=turn*s,b=PI*t,w=.117+.059*sin(b);
    const r=1.092+.053*cos(a);
    return [r*cos(b)*(1+.14*sin(b)**2),.218+(.79+.036*cos(a))*sin(b)*(1+.15*cos(b)**2),w*sin(a),.83+.26*cos(a)];
  },true);
  // Elliptical contact cushions, recessed housing and turned outer rim.
  const shape=[[.795,.53,.32],[.768,.73,.53],[.821,.92,.74],[.916,1,.83],
    [1.002,.99,.46],[1.023,.91,.28],[1.045,.937,1.18],[1.15,.939,1.23],
    [1.207,.904,.88],[1.227,.81,1.97],[1.225,.77,.52],[1.244,.72,1.02],
    [1.268,.54,1.28],[1.28,.001,1.17]];
  for(const side of [-1,1]){
    panel(28,shape.length-1,(s,t,j)=>{
      const a=turn*s,[x,r,k]=shape[j];
      return [side*(x+.045*r*sin(a)),.307*r*sin(a),.407*r*cos(a),k];
    },side>0);
    panel(10,3,(s,t,j)=>{
      const a=turn*s;
      return [side*(1.108+.047*cos(a)),.146+.177*t,.093*sin(a),[.6,.96,1.85,1.12][j]];
    },side>0);
  }
  return finish();
}

export function visorGeo(){
  const {panel,finish}=surface();
  // Six stitched gores, a rolled sweatband, and the fabric-covered button.
  const profile=[[.89,.012,.38],[.986,0,.55],[1,.025,.92],[1,.066,.87],
    [1.002,.079,1.17],[1,.093,.9],[1,.28,1.02],[.988,.47,1.06],[.969,.565,1.08],[.932,.65,1.1],[.889,.72,1.08],
    [.829,.78,1.06],[.742,.842,1.03],[.641,.89,1],[.536,.927,.98],[.422,.957,.95],[.31,.979,.95],[.19,.993,.94],[.008,1,.87]];
  panel(60,profile.length-1,(s,t,j)=>{
    const a=turn*s,[r,h,k]=profile[j];
    const seam=Math.pow(.5+.5*cos(6*a),17),v=r*(1-.012*seam);
    const front=Math.max(0,cos(a));
    return [v*sin(a),h+.06*cos(a)*(1-h),v*cos(a)+.04*front*h*(1-h),k*(1-.18*seam),s*6,-1-h];
  });
  panel(16,5,(s,t)=>{
    const b=t*PI*.6,r=.078*cos(b-.28);
    return [r*sin(turn*s),.989+.053*sin(b-.28),r*cos(turn*s),1.07,s,-1-t];
  });
  // Both faces and the entire edge use the same boundary. The curved
  // roots overlap the sweatband at both temples, even viewed from below.
  const cols=32,rows=6;
  function bill(s,t,h){
    const a=(s-.5)*PI,u=sin(a),c=Math.max(0,cos(a));
    const x=u*(.794-.047*t*t),r=Math.sqrt(1-x*x);
    const end=.80+.61*c+.15*c*c;
    const z=.942*r*(1-t)+end*t;
    const y=.113-.068*x*x-(.034+.067*x*x)*t-.063*t*t;
    return [x,y+h,z];
  }
  panel(cols,rows,(s,t)=>[...bill(s,t,0),1.06-.25*(1-t)**4,s,t],true,false);
  panel(cols,rows,(s,t)=>[...bill(s,t,-.037),.43,s,-1],false,false);
  const perimeter=2*(cols+rows);
  panel(perimeter,3,(s,t,j)=>{
    const i=Math.round(s*perimeter);
    const [u,v]=i<=cols ? [i/cols,0] : i<=cols+rows ? [1,(i-cols)/rows]
      : i<=2*cols+rows ? [(2*cols+rows-i)/cols,1] : [0,(perimeter-i)/rows];
    return [...bill(u,v,[0,-.008,-.029,-.037][j]),[1.13,.95,.69,.45][j],s,-1];
  });
  return finish();
}

// A continuous folded headcloth. Tuck the gathered ends under the
// nape instead of leaving thin strips hanging behind the ear.
export function scarfGeo(){
  const {panel,finish}=surface();
  const edge=(x,z)=>-.16+.246*x**6+.58*Math.max(z,0)**1.65-.065*x-.34*Math.max(-z,0);
  panel(56,22,(s,t)=>{
    const a=turn*s,x=sin(a),z=cos(a);
    const low=Math.asin(edge(x,z)),b=low+(PI/2-low)*t;
    const f=.6*cos(7*a+3*t)+.4*sin(11*a+4*t);
    const fold=sin(28*t+1.8*x+z+.5*f);
    const r=cos(b)*(1.01+.074*sin(PI*t)+.014*f+.013*fold);
    return [r*x,1.01*sin(b),r*z-.072*t,.95+.13*fold+.052*f,3*s,2+t];
  });
  // One wide folded band follows the temples into the back gather.
  panel(64,16,(s,t)=>{
    const a=turn*s,x=sin(a),z=cos(a);
    const b=Math.asin(edge(x,z))-.041+(.372+.083*x+.047*z)*t;
    const fold=sin(PI*t)*sin(3.6*PI*t+.93*x-.51*z);
    const r=cos(b)*(1.071+.046*sin(PI*t)+.02*fold-.129*(1-t)**12-.065*t**12);
    return [x*r,sin(b),r*z-.015*t,1.1+.3*fold-.26*(1-t)**8-.28*t**11,4*s,t];
  });
  for(const side of [-1,1,0])panel(20,12,(s,t)=>{
    const a=turn*s,b=PI*(t-.5),r=cos(b),gather=.03*cos(4*a+2*b);
    return [-.25+.164*side+(.165+gather)*r*sin(a),-.205+sin(b)*(side?.224:.155)-.116*side*r*sin(a),
      -.965-(side?0:.12)+(.175+gather)*r*cos(a),1.15+gather*5,s,2+t];
  });
  return finish();
}
// Lay the knitted top over the back of the crown. Each fit is computed
// once on the idle pose, then kept in head-bone space for all animations.
export function fitKippah(head,pts){
  const centre=new THREE.Vector3(head.cx,head.top,head.cz-.026);
  const half=THREE.MathUtils.clamp(head.rad*.49,.051,.056);
  const length=half*1.14;
  const p=new THREE.Vector3();
  let back=-Infinity,front=-Infinity;
  for(let i=0;i<pts.length;i+=3){
    p.fromArray(pts,i).sub(centre);
    if(Math.abs(p.x)>.02||Math.abs(Math.abs(p.z)-.042)>.009)continue;
    if(p.z<0)back=Math.max(back,p.y);else front=Math.max(front,p.y);
  }
  const slope=THREE.MathUtils.clamp(Number.isFinite(front-back)?(front-back)/.084:.21,.1,.34);
  const tilt=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),-Math.atan(slope));
  const local=tilt.clone().invert();
  const drop=half*.31;
  let high=-Infinity;
  for(let i=0;i<pts.length;i+=3){
    p.fromArray(pts,i).sub(centre).applyQuaternion(local);
    const r2=(p.x/half)**2+(p.z/length)**2;
    if(r2>1)continue;
    high=Math.max(high,p.y+drop*kippahDrop(r2,p.x/half,p.z/length));
  }
  centre.add(new THREE.Vector3(0,(Number.isFinite(high)?high:0)+.0022,0).applyQuaternion(tilt));
  return new THREE.Matrix4().compose(centre,tilt,new THREE.Vector3(half,drop,length));
}

function kippahDrop(r2,x,z){
  return r2*(.70+.21*r2)+.20*x*x+.38*Math.max(0,-z)**4;
}

export function kippahGeo(){
  const {panel,finish}=surface();
  // A continuous, softly turned hem meets the hair around the sides.
  const rings=[[.001,0,1],[.22,0,1],[.42,0,1],[.59,0,1],[.73,0,1],
    [.84,0,1],[.93,0,1],[.982,.035,.95],[1,.12,.87],[1.003,.29,.79],
    [.993,.45,.71],[.95,.65,.57],[.87,1.03,.35]];
  panel(40,rings.length-1,(s,t,i)=>{
    const [r,h,tone]=rings[i],x=sin(s*turn)*r,z=cos(s*turn)*r;
    return [x,-kippahDrop(r*r,x,z)-h,z,tone,s,r+.4*h];
  },true);
  return finish();
}

export function accessoryMaterial(kind){
  const wrap=kind==='scarf',knit=kind==='kippah';
  const m=new THREE.MeshLambertMaterial({
    color:0xffffff,side:kind==='box'?THREE.FrontSide:THREE.DoubleSide,vertexColors:knit||wrap||kind==='audio'||kind==='visor'
  });
  if(!knit&&!wrap&&kind!=='visor')return m;
  loadFibres();
  m.onBeforeCompile=shader=>{
    shader.uniforms.scarfThread=fibreField;
    shader.vertexShader='varying vec2 wrapUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nwrapUV=uv;');
    shader.fragmentShader='uniform sampler2D scarfThread; varying vec2 wrapUV;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 weave=texture2D(scarfThread,wrapUV*vec2(2.5,.68)).rg;
      float fibre=.86+dot(weave,vec2(.19,.09));
      float v=wrapUV.y;
      ${knit ? `
      // Radial rows of alternating stitches. Filter them before the
      // projected yarn becomes narrower than a pixel.
      float aa=max(.0001,fwidth(v));
      float row=v*21.;
      float loop=cos(6.28318*(row+.19*cos(6.28318*wrapUV.x*72.)));
      float closeUp=(1.-smoothstep(.01,.029,aa))*smoothstep(.02,.22,v);
      float seam=abs(v-.884);
      float border=1.-smoothstep(.059,.064+aa,seam);
      float piping=1.-smoothstep(.008,.016+aa,min(abs(v-.741),abs(v-.997)));
      float light=dot(diffuseColor.rgb,vec3(.3,.5,.2));
      vec3 binding=light>.38?vec3(.035,.081,.17):vec3(.64,.53,.35);
      float dash=.5+.5*cos(6.28318*48.*wrapUV.x);
      float inlay=1.-smoothstep(.008,.021+aa,abs(seam-.042*dash));
      float band=border*(.15+.74*mix(.32,inlay,closeUp))+.8*piping;
      diffuseColor.rgb=mix(diffuseColor.rgb,binding,band*(1.-smoothstep(.035,.13,aa)));
      diffuseColor.rgb*=fibre*(1.+.155*loop*closeUp);
      ` : wrap ? `
      float aa=clamp(fwidth(v)*.65,.003,.08);
      float line=min(abs(v-.18),abs(v-.253));
      float piping=1.-smoothstep(.007,.012+aa,line);
      float stitch=1.-smoothstep(.003,.01+aa,abs(v-.86));
      float fade=1.-smoothstep(.016,.085,aa);
      diffuseColor.rgb*=fibre*1.26;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.53,.25),fade*(.66*piping+.28*stitch));
      ` : `
      diffuseColor.rgb*=fibre;
      float d=min(abs(v-.80),abs(v-.91));
      float aa=max(.005,fwidth(v));
      float dash=smoothstep(-.85,-.3,cos(235.62*wrapUV.x));
      float thread=(1.-smoothstep(.005,.011+aa,d))*(1.-smoothstep(.012,.052,aa));
      diffuseColor.rgb*=1.+.49*thread*dash;
      `}
    `);
  };
  m.customProgramCacheKey=()=> knit ? 'knitted-kippah-1' : wrap ? 'woven-headwrap-2' : 'cotton-visor-1';
  return m;
}
