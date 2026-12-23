import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { paintStop } from './bay.js';
import { keep } from './texkeep.js';

// Shared, deterministic maps. UVs are measured from the upper left, including
// on restored ImageData textures. No per-bus textures or additional draw calls.
const maps=new Map();
function texture(key,w,h,paint,repeat=false){
  if(maps.has(key))return maps.get(key);
  const c=document.createElement('canvas');
  c.width=w;c.height=h;
  const x=c.getContext('2d');
  let seed=137;
  const random=()=> (seed=seed*16807%2147483647)/2147483647;
  paint(x,random,w,h);
  const t=new THREE.CanvasTexture(c);
  t.colorSpace=THREE.SRGBColorSpace;t.flipY=false;t.anisotropy=4;
  if(repeat)t.wrapS=t.wrapT=THREE.RepeatWrapping;
  maps.set(key,keep(t));
  return t;
}

function gradient(x,a,b,c,d,colors){
  const g=x.createLinearGradient(a,b,c,d);
  colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v));
  return g;
}
function rect(x,color,l,t,w,h,r=0){
  x.fillStyle=color;
  if(!r){ x.fillRect(l,t,w,h);return; }
  x.beginPath();x.roundRect(l,t,w,h,r);x.fill();
}
function bolt(x,u,v){
  rect(x,'#eeeeef',u-6,v-5,12,12,6);
  rect(x,'#4c5660',u-6,v-6,12,12,6);
  rect(x,'#b1bbc3',u-4,v-4,8,8,4);
  rect(x,'#515764',u-2.6,v-.75,5.2,1.5);
}
function nap(x,rnd,w,h,grain){
  const image=x.getImageData(0,0,w,h),d=image.data;
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const n=4*(w*j+i);
    const f=1+grain*(rnd()-.5+(((i+(j>>1))&1) ? .21 : -.21));
    d[n]*=f;d[n+1]*=f;d[n+2]*=f;
  }
  x.putImageData(image,0,0);
}

// Moquette with a broken chevron repeat, piping, darker side bolsters
// and a contact gradient where the seat meets its backrest.
export function upholstery(style='city'){
  return texture(style,384,512,(x,rnd,w,h)=>{
    const coach=style==='coach',electric=style==='electric';
    const [base,side,ink,thread,accent]=coach
      ? ['#365052','#233337','#4e6868','#70918c','#d5b276']
      : electric ? ['#154564','#11273d','#215a7a','#498ba0','#e3ac50']
        : ['#1c4478','#102b50','#2d609b','#5e97bd','#e1a255'];
    rect(x,side,0,0,w,h);
    x.save();
    x.beginPath();x.roundRect(46,-24,w-92,h+48,44);x.clip();
    rect(x,base,0,0,w,h);
    for(let j=-2;j<16;j++)for(let i=-2;i<10;i++){
      const u=i*51+((j&1)*25),v=j*39;
      x.save();x.translate(u,v);x.rotate(-.57);
      rect(x,ink,-15,-8,31,7,1);
      rect(x,side,-10,2,17,4,1);
      rect(x,(i+2*j)%7===0?accent:thread,10,2,7,4,1);
      x.restore();
    }
    x.restore();
    for(const u of [46,w-46]){
      rect(x,'#08192bbb',u-2,0,4,h);
      rect(x,'#90adbc70',u+2,0,1.7,h);
      for(let j=0;j<h;j+=10)rect(x,'#9ebad5a8',u-6,j,1.5,6);
    }
    rect(x,gradient(x,0,0,w,0,['#010a20a6','#d1e8ff09','#000a220c','#cfefff09','#030918a6']),0,0,w,h);
    rect(x,gradient(x,0,0,0,h,['#c4daff28','#ffffff00','#00061200','#00081812','#010b225f']),0,0,w,h);
    for(const [r,c] of [[6,'#030b20a6'],[9,'#b0c5e85c']]){
      x.strokeStyle=c;x.lineWidth=2;x.beginPath();x.roundRect(r,r,w-2*r,h-2*r,17);x.stroke();
    }
    // Flattened pile in the contact area and small rubs along the piping.
    const fade=x.createRadialGradient(183,322,12,183,322,140);
    fade.addColorStop(0,'#a1bfc417');fade.addColorStop(1,'#a1bfc400');
    rect(x,fade,0,0,w,h);
    for(let i=0;i<56;i++)rect(x,'#f4ead833',i%2?9:w-10,26+rnd()*(h-52),1,1+rnd()*3);
    nap(x,rnd,w,h,.32);
  });
}

function shell(){
  return texture('shell',320,448,(x,rnd,w,h)=>{
    rect(x,gradient(x,0,0,0,h,['#c3cbd1','#9ca7b0','#829199','#65727e']),0,0,w,h);
    rect(x,'#e4e9eb88',18,54,284,353,23);
    rect(x,'#475665',18,51,284,352,23);
    rect(x,gradient(x,0,50,0,405,['#788893','#98a5ac','#819098','#667681']),21,54,278,346,21);
    for(const u of [38,282])for(const v of [71,380])bolt(x,u,v);
    for(let i=0;i<4;i++){
      const y=305+i*14;
      rect(x,'#e2edf055',68,y+2,184,6,3);
      rect(x,'#43525e',68,y,184,6,3);
      rect(x,'#626f78',70,y+2,180,3,1);
    }
    rect(x,gradient(x,0,0,w,0,['#1a28374d','#ffffff09','#13223610','#ffffff09','#1a28374d']),0,0,w,h);
    for(let i=0;i<34;i++){
      const u=30+rnd()*(w-74),v=68+rnd()*(h-132);
      x.strokeStyle=i%2?'#fafbff40':'#35445936';x.lineWidth=.7;
      x.beginPath();x.moveTo(u,v);x.lineTo(u+2+rnd()*21,v+rnd()*7-3.5);x.stroke();
    }
    nap(x,rnd,w,h,.054);
  });
}

function ceiling(){
  return texture('ceiling',768,512,(x,rnd,w,h)=>{
    rect(x,gradient(x,0,0,w,0,['#77828b','#d9dfe2','#c5ccd1','#d9dfe2','#77828b']),0,0,w,h);
    rect(x,'#67727d',0,0,w,3);rect(x,'#fff',0,3,w,2);
    rect(x,'#77858a',234,18,300,476,15);
    rect(x,'#d0d6d9',236,20,296,472,14);
    for(let i=0;i<34;i++)for(let j=0;j<54;j++)
      rect(x,'#858f95',249+i*8+(j%2)*4,43+j*8,3,3,1.5);
    for(const u of [250,518])for(const v of [32,480])bolt(x,u,v);
    for(const sign of [-1,1]){
      x.save();x.translate(sign===1?0:w,0);x.scale(sign,1);
      rect(x,'#485460',17,0,3,h);
      for(let i=0;i<5;i++){
        const u=34+i*12;
        rect(x,'#424c54',u,19,7,h-38,3);
        rect(x,'#d8dadd',u+7,19,2,h-38);
      }
      rect(x,'#6c7881',113,0,85,h);
      rect(x,'#c4cbd1',116,0,79,h);
      rect(x,'#747e87',124,0,63,h);
      rect(x,gradient(x,126,0,185,0,['#bbd0db','#fcfdfe','#fffef4','#fcfdfe','#bbd0db']),126,4,59,h-8);
      for(let j=8;j<h-8;j+=4)rect(x,'#b4c8ce3b',128,j,55,1);
      rect(x,'#667078',214,0,3,h);
      x.restore();
    }
  },true);
}

// Blender exported the upholstery with a constant UV and separate
// vertices on split normals. Join positions only for finding each cushion.
// Keep the original vertices, indices, grab handles and seating coordinates.
function islands(g){
  const p=g.attributes.position,idx=g.index?.array;
  const weld=new Map(),links=new Uint32Array(p.count);
  function root(i){
    while(links[i]!==i)i=links[i]=links[links[i]];
    return i;
  }
  for(let i=0;i<p.count;i++){
    const key=p.getX(i)+','+p.getY(i)+','+p.getZ(i);
    if(!weld.has(key))weld.set(key,i);
    links[i]=weld.get(key);
  }
  for(let i=0;i<(idx?.length??p.count);i+=3){
    const k=root(idx?idx[i]:i);
    links[root(idx?idx[i+1]:i+1)]=k;
    links[root(idx?idx[i+2]:i+2)]=k;
  }
  const groups=new Map();
  for(let i=0;i<p.count;i++){
    const k=root(i);
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(i);
  }
  return groups.values();
}

function mapPanels(mesh,local,shellBack){
  const g=mesh.geometry,p=g.attributes.position;
  const pts=Array.from({length:p.count},(_,i)=>new THREE.Vector3().fromBufferAttribute(p,i).applyMatrix4(local));
  const coords=new THREE.BufferAttribute(new Float32Array(p.count*2),2);
  const box=new THREE.Box3(),size=new THREE.Vector3();
  for(const group of islands(g)){
    box.makeEmpty();
    for(const i of group)box.expandByPoint(pts[i]);
    box.getSize(size);
    const vertical=size.y>.16;
    for(const i of group){
      const v=pts[i],u=(v.x-box.min.x)/Math.max(size.x,.001);
      const a=vertical?(box.max.y-v.y)/size.y:(v.z-box.min.z)/Math.max(size.z,.001);
      if(shellBack&&!vertical)coords.setXY(i,u,.975);
      else coords.setXY(i,u,a);
    }
  }
  g.setAttribute('uv',coords);
}

// Cross-sections in millimetres. At the ends the housing is a round
// collar on the 38 mm pole. In the middle it flares out to a flat key bed.
function stopShell(){
  const vertices=[],indices=[];
  const rows=[[25,25,52,1],[33,25,51.5,1],[41,25,47,.93],[50,24,36,.73],
    [57,23,26,.32],[61,23,23,0],[64,22,22,0],[65,18.5,18.5,0]];
  const profile=rows.slice().reverse().map(([h,...rest])=>[-h,...rest]).concat(rows);
  const ring=16;
  for(const [j,[h,r,front,mix]] of profile.entries()){
    for(let i=0;i<ring;i++){
      const a=i*2*Math.PI/ring,s=Math.sin(a),c=Math.cos(a);
      const u=THREE.MathUtils.lerp(s,Math.sign(s)*Math.pow(Math.abs(s),.31),c>0?mix:0);
      const v=c>0?front*THREE.MathUtils.lerp(c,Math.pow(c,.23),mix):c*r;
      vertices.push(u*r/1000,h/1000,v/1000);
      if(j){
        const a=(j-1)*ring+i,b=(j-1)*ring+(i+1)%ring;
        indices.push(a,b,a+ring,b,b+ring,a+ring);
      }
    }
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(vertices.length/3*2),2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Keep the same two batches per bus section. Both source centres are
// measured after moving the buttons away from the ticket validators.
function callButtons(o,local,housing){
  const p=o.geometry.attributes.position,batch=[];
  const bounds=new THREE.Box3(),pt=new THREE.Vector3(),size=new THREE.Vector3();
  const shell=housing?stopShell():null;
  function tint(g,u,v){
    const a=g.attributes.uv;
    for(let i=0;i<a.count;i++)a.setXY(i,u,v);
    batch.push(g);
  }
  for(const group of islands(o.geometry)){
    bounds.makeEmpty();
    for(const i of group)bounds.expandByPoint(pt.fromBufferAttribute(p,i).applyMatrix4(local));
    bounds.getSize(size);
    if(size.y<.001)continue; // unreferenced corners of removed wall hardware
    const {x,y,z}=bounds.getCenter(pt);
    if(housing){
      // Preserve the small rectangular rear wall units in the original batch.
      batch.push((size.y<.1?new THREE.BoxGeometry(size.x,size.y,size.z):shell.clone())
        .translate(x,y,size.y<.1?z:z-.030));
      continue;
    }
    const cy=y-.010,pole=z-.054,button=cy-.007;
    for(const side of [-1,1]){
      const recess=new THREE.CylinderGeometry(.0042,.0052,.0025,12);
      tint(recess.rotateX(Math.PI/2-side*.96).translate(x,cy+side*.05595,pole+.02655),.9,.22);
    }
    tint(new THREE.BoxGeometry(.034,.035,.0025).translate(x,button,pole+.0524),.9,.22);
    const key=new THREE.BoxGeometry(.031,.032,.003);
    const a=key.attributes.uv,n=key.attributes.normal;
    for(let i=0;i<a.count;i++){
      if(n.getZ(i)>.99)a.setXY(i,(4+a.getX(i)*192)/256,(4+(1-a.getY(i))*192)/256);
      else a.setXY(i,.5,.9);
    }
    batch.push(key.translate(x,button,pole+.0544));
  }
  if(!batch.length)return;
  o.geometry=mergeGeometries(batch).applyMatrix4(local.clone().invert());
  if(housing){
    o.material=new THREE.MeshStandardMaterial({name:'M_StopBtn',color:0x1248ad,roughness:.28});
  }else{
    const map=texture('call',256,256,c=>{
      paintStop(c,100,100,192);
      rect(c,'#0b172a',209,0,47,190);
      rect(c,'#d59013',0,210,256,46);
    });
    o.material=new THREE.MeshStandardMaterial({name:'M_StopFace',map,roughness:.4});
  }
}

export function finishCabin(root,kind){
  root.updateMatrixWorld(true);
  const inverse=root.matrixWorld.clone().invert(),mat=new THREE.Matrix4();
  const v=new THREE.Vector3();
  root.traverse(o=>{
    const m=o.material;
    if(!o.isMesh||!m)return;
    if(m.name==='M_StopBtn'||m.name==='M_StopFace'){
      callButtons(o,mat.multiplyMatrices(inverse,o.matrixWorld),m.name==='M_StopBtn');
      return;
    }
    if(m.name==='M_Pole'){
      m.roughness=.33;m.metalness=.19;
      m.color.setHex(0xf1bf27);
      return;
    }
    const isBack=m.name==='M_SeatShell';
    if(isBack&&o.name.endsWith('_Grab')){
      m.color.setHex(0x73808a);m.roughness=.39;return;
    }
    if(isBack||m.name==='M_SeatFabric'){
      // The shell and overhead handles share the source material.
      if(o.geometry.attributes.position.count<300)return;
      mat.multiplyMatrices(inverse,o.matrixWorld);
      mapPanels(o,mat,isBack);
      const panel=o.material=m.clone();
      panel.map=isBack?shell():upholstery(kind==='elec'?'electric':'city');
      panel.color.setHex(0xffffff);panel.metalness=0;panel.roughness=isBack ? .52 : .95;
      panel.normalMap=null;
    }else if(m.name==='M_CeilPerf'){
      const p=o.geometry.attributes.position,uv=new THREE.BufferAttribute(new Float32Array(p.count*2),2);
      mat.multiplyMatrices(inverse,o.matrixWorld);
      for(let i=0;i<p.count;i++){
        v.fromBufferAttribute(p,i).applyMatrix4(mat);
        uv.setXY(i,.5+v.x/1.85,v.z/1.32);
      }
      o.geometry.setAttribute('uv',uv);
      m.map=ceiling();m.roughness=.69;m.metalness=.08;
      m.emissiveMap=m.map;m.emissive.setHex(0xffffff);m.emissiveIntensity=.34;
    }
  });
}

// The aisle and the vertical faces of the raised seat platforms occupy
// different strips of one repeating map. This avoids stretched vinyl at doors.
export function deckTexture(){
  return texture('deck',640,256,(x,rnd,w,h)=>{
    const image=x.createImageData(w,h);
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const u=Math.abs(i-256)/200,dist=Math.abs(u-.36);
      const edge=1-THREE.MathUtils.smoothstep(dist,0,.125);
      const shadow=1-.26*edge-.26*THREE.MathUtils.smoothstep(u,.39,1.23);
      const fleck=rnd(),shade=fleck<.042?48:fleck<.105?-27:0;
      const level=(80+shade+26*(rnd()-.5)+4*Math.cos(j*Math.PI/128))*shadow;
      const k=4*(j*w+i),d=image.data;
      d[k]=level*.92;d[k+1]=level;d[k+2]=level*1.085;d[k+3]=255;
    }
    x.putImageData(image,0,0);
    rect(x,'#1a2029',512,0,128,h);
    rect(x,gradient(x,524,0,628,0,['#1e2931','#4d5963','#35424f','#54616b','#252f3a']),524,0,104,h);
    for(let i=534;i<608;i+=6){
      rect(x,'#28343e',i,0,2,h);rect(x,'#75828d',i+2,0,1,h);
    }
    rect(x,'#adb6bf',613,0,12,h);rect(x,'#65747e',614,0,2,h);
    rect(x,'#f6c336',617,0,6,h);rect(x,'#ffe192',622,0,1,h);
    for(const v of [38,166]){
      rect(x,'#141d22',608,v-2,4,4,2);rect(x,'#adb9c4',609,v-2,2,2,1);
    }
  },true);
}

export function deckUV(g,world){
  const p=g.attributes.position,normal=g.attributes.normal;
  const uv=new THREE.BufferAttribute(new Float32Array(p.count*2),2);
  const v=new THREE.Vector3(),n=new THREE.Vector3();
  let top=-Infinity;
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i).applyMatrix4(world);
    n.fromBufferAttribute(normal,i).transformDirection(world);
    top=Math.max(top,v.y);
    if(Math.abs(n.y)>.6)uv.setXY(i,(256+200*v.x)/640,v.z/1.28);
    else{
      const across=Math.abs(n.x)>.6?v.z:v.x;
      uv.setXY(i,(524+104*THREE.MathUtils.clamp((v.y-.36)/.315,0,1))/640,across/1.28);
    }
  }
  g.setAttribute('uv',uv);
  return top;
}
