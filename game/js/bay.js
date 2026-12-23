import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {keep} from './texkeep.js';

// Bay opposite the middle doors in the full-size low-floor templates.
// The rear standing spot and the heels of the next row stay on the plinth.
export const BAY={rear:-.54,front:1.2,railX:.326,strapZ:-.04};
const V=(...a)=>new THREE.Vector3(...a);
const beltTile=[938,300,70,70];
const floorTile=[6,6,530,302],signTile=[6,320,496,176],seatTile=[550,6,274,490],bellTile=[845,15,160,160],accessTile=[930,199,84,84];

// Shared square stop key. The printed label is RTL, the four Braille
// cells below it run left to right. Bake the dot relief into the atlas.
export function paintStop(c,x,y,size){
  c.save();
  c.translate(x,y);c.scale(size/160,size/160);
  const face=c.createLinearGradient(-38,-80,30,80);
  face.addColorStop(0,'#ffe16a');face.addColorStop(.19,'#ffd03a');face.addColorStop(1,'#f2ac0a');
  c.fillStyle=face;c.fillRect(-82,-82,164,164);
  c.fillStyle='#1d1710';c.direction='rtl';c.textAlign='center';
  c.font='bold 57px DejaVu Sans, Arial, sans-serif';
  c.fillText('עצור',0,-4,128);
  const cells=['1246','2346','2456','1235'];
  cells.forEach((dots,n)=>{
    for(const dot of dots){
      const u=(n-1.5)*32+(dot>3?6.5:-6.5),v=20+(dot-1)%3*13;
      const shine=c.createLinearGradient(u-1,v-5,u+2,v+5);
      shine.addColorStop(0,'#ffed9d');shine.addColorStop(.5,'#ffce48');shine.addColorStop(1,'#bc7509');
      c.fillStyle=shine;c.beginPath();c.arc(u,v,4.5,0,Math.PI*2);c.fill();
    }
  });
  c.restore();
}

function bayMap(){
  const canvas=document.createElement('canvas');
  canvas.width=1024;canvas.height=512;
  const c=canvas.getContext('2d');
  const fill=(color,x,y,w,h,r=0)=>{
    c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();
  };
  function wheel(x,y,k,color){
    c.save();c.translate(x,y);c.scale(k,k);
    c.strokeStyle=c.fillStyle=color;c.lineCap=c.lineJoin='round';
    c.beginPath();c.arc(-11,-34,8.6,0,Math.PI*2);c.fill();
    c.lineWidth=7;c.beginPath();c.arc(-12,13,24,.32,4.30);c.stroke();
    c.lineWidth=8.5;c.beginPath();c.moveTo(-12,-19);c.lineTo(-9,3);
    c.lineTo(15,3);c.lineTo(26,27);c.lineTo(36,23);c.stroke();
    c.lineWidth=6;c.beginPath();c.moveTo(-11,-9);c.lineTo(10,-9);c.stroke();
    c.restore();
  }
  fill('#fff',0,0,1024,512);
  fill('#193f5b',0,0,541,314);
  fill('#dfb445',9,9,524,296,19);fill('#244f6b',14,14,514,286,14);
  wheel(271,157,2.42,'#dde8e9');
  for(let i=0;i<4;i++){
    const u=48+i*41;
    for(const x of [64,478])fill('#85a3b4',x,u+36,4,20,2);
  }
  fill('#102837',4,318,500,180,15);
  fill('#ecf2f3',10,324,488,168,12);
  fill('#06569d',16,330,144,156,8);wheel(88,407,1.35,'white');
  c.direction='rtl';c.textAlign='center';c.fillStyle='#153e61';
  c.font='bold 44px DejaVu Sans, Arial, sans-serif';c.fillText('מקום שמור',326,398,310);
  c.font='bold 31px DejaVu Sans, Arial, sans-serif';c.fillText('לכיסא גלגלים',326,448,310);
  const cloth=c.createLinearGradient(547,0,828,0);
  for(const [p,color] of [[0,'#101f30'],[.13,'#152f55'],[.5,'#183962'],[.87,'#152f55'],[1,'#101f30']])cloth.addColorStop(p,color);
  fill(cloth,545,0,284,508);
  for(let i=0;i<7;i++)for(let j=0;j<16;j++){
    const x=574+i*34+(j%2)*13,y=16+j*30;
    c.strokeStyle=(j+i)%4?'#4c6892':'#294975';c.lineWidth=1.5;
    c.strokeRect(x,y,6,8);
    fill('#102e51',x+10,y-5,4,6,1);
  }
  for(const x of [568,804])for(let j=9;j<492;j+=11)fill('#95afbd',x,j,1.7,6);
  paintStop(c,925,95,160);
  fill('#0d4277',926,195,92,92);wheel(970,241,.88,'white');
  // Woven belt symbol on the retractor.
  fill('#22272d',929,296,88,78);
  c.save();c.translate(973,335);
  c.fillStyle='#ecf0f2';c.beginPath();c.arc(0,-20,8,0,Math.PI*2);c.fill();
  fill('#ecf0f2',-15,-10,30,36,9);
  c.lineCap='round';c.lineJoin='round';
  for(const [color,width] of [['#22272d',10],['#ffca45',5]]){
    c.strokeStyle=color;c.lineWidth=width;
    c.beginPath();c.moveTo(22,-18);c.lineTo(-21,17);c.lineTo(21,17);c.stroke();
  }
  c.restore();
  // Black herringbone webbing, bound edges and inset running stitches.
  fill('#15191e',841,194,78,314);
  for(let x=0;x<62;x++){
    fill(x%3?'#22262b':'#2f3339',849+x,201,1,300);
    for(let y=202+Math.abs(31-x)%5;y<499;y+=5)fill('#373a40',849+x,y,1,1);
  }
  for(const x of [853,905]){
    fill('#0e1016',x-2,201,3,300);
    for(let y=204;y<497;y+=9)fill('#666974',x+1,y,1.5,4.5);
  }
  let seed=147;
  const grain=c.getImageData(0,0,1024,512),d=grain.data;
  for(let i=0;i<d.length;i+=4){
    const x=i/4%1024,y=Math.floor(i/4096);
    if(x>829||(x<543&&y>312))continue;
    const light=(seed=seed*16807%2147483647)/2147483647-.5;
    for(let j=0;j<3;j++)d[i+j]+=light*(x<543?29:17);
  }
  c.putImageData(grain,0,0);
  const t=new THREE.CanvasTexture(canvas);
  t.flipY=false;t.anisotropy=4;t.colorSpace=THREE.SRGBColorSpace;
  return keep(t);
}

// Use one atlas and one draw for the hardware, cushion and markings.
let template;
function fixture(deck){
  if(template)return template.clone();
  const shapes=[];
  const rail=0xf3bf20,ink=0x25303c,alloy=0x99a8b3,black=0x181e27;
  function add(g,color,tile){
    const p=g.attributes.position,uv=g.attributes.uv;
    const tint=new THREE.Color(color);
    const colors=new THREE.Float32BufferAttribute(new Float32Array(p.count*3),3);
    for(let i=0;i<p.count;i++){
      colors.setXYZ(i,tint.r,tint.g,tint.b);
      if(tile)uv.setXY(i,(tile[0]+uv.getX(i)*tile[2])/1024,(tile[1]+(1-uv.getY(i))*tile[3])/512);
      else uv.setXY(i,.915,.77);
    }
    g.setAttribute('color',colors);
    shapes.push(g);
  }
  function block(x,y,z,w,h,d,color,r=0,tile){
    const n=r?(r<.02?3:4):1,g=new THREE.BoxGeometry(w,h,d,n,n,n);
    if(r){
      const p=g.attributes.position;
      const hi=V(w,h,d).multiplyScalar(.5).addScalar(-r),lo=hi.clone().negate();
      const u=V(),q=V();
      for(let i=0;i<p.count;i++){
        u.fromBufferAttribute(p,i);q.copy(u).clamp(lo,hi);
        u.sub(q).setLength(r).add(q);p.setXYZ(i,u.x,u.y,u.z);
      }
      g.computeVertexNormals();
    }
    add(g.translate(x,y,z),color,tile);
  }
  function rod(a,b,r,color){
    const axis=V(...b).sub(V(...a)),c=V(...a).lerp(V(...b),.5);
    const g=new THREE.CylinderGeometry(r,r,axis.length(),12);
    const q=new THREE.Quaternion().setFromUnitVectors(V(0,1,0),axis.normalize());
    add(g.applyQuaternion(q).translate(c.x,c.y,c.z),color);
  }
  function wall(x,y,z,w,h,tile){
    add(new THREE.PlaneGeometry(w,h).rotateY(-Math.PI/2).translate(x,y,z),0xffffff,tile);
  }
  // Non-slip inset flush with the low aisle. End caps on the exposed plinths.
  add(new THREE.PlaneGeometry(1.223,.704).rotateX(-Math.PI/2).rotateY(-Math.PI/2)
    .translate(.77,deck+.002,.12),0xffffff,floorTile);
  block(1.202,.52,.33,.028,.338,1.74,0xc2c9cf);
  block(1.179,.408,.33,.021,.093,1.74,ink);
  for(const z of [BAY.rear,BAY.front]){
    block(.77,.676,z,.816,.012,.033,alloy);
    block(.77,.679,z,.804,.013,.019,rail);
    block(.77,deck+.015,z,.816,.028,.024,ink);
  }
  // High-contrast double handhold, fixed to the wall at both ends.
  block(1.176,.959,.137,.04,.613,1.233,0xa2adb9,.016);
  block(1.149,.963,.137,.02,.571,1.197,0xd3d9db,.008);
  for(const y of [.729,1.196])for(const z of [-.421,.696]){
    rod([1.133,y,z],[1.142,y,z],.009,alloy);
    block(1.132,y,z,.003,.002,.01,black);
  }
  for(const y of [.887,1.193]){
    const path=new THREE.CurvePath();
    const point=(x,z)=>V(x,y,z);
    path.add(new THREE.QuadraticBezierCurve3(point(1.145,-.362),point(1.072,-.362),point(1.072,-.289)));
    path.add(new THREE.LineCurve3(point(1.072,-.289),point(1.072,.532)));
    path.add(new THREE.QuadraticBezierCurve3(point(1.072,.532),point(1.072,.605),point(1.145,.605)));
    add(new THREE.TubeGeometry(path,22,.017,10,false),rail);
    for(const z of [-.362,.605])rod([1.121,y,z],[1.147,y,z],.032,ink);
  }
  // Raised stop button between the handrails. The icon, push surface
  // and small indicator lens are distinct even at an oblique angle.
  const call=.312;
  block(1.128,1.04,call,.032,.223,.147,ink,.016);
  block(1.113,1.04,call,.039,.216,.14,0x154579,.019);
  block(1.097,1.04,call,.016,.204,.124,0x0d4277,.008);
  wall(1.0886,1.111,call,.046,.046,accessTile);
  for(const dz of [-.048,.048])for(const y of [.956,1.119]){
    rod([1.087,y,call+dz],[1.09,y,call+dz],.0037,alloy);
    block(1.0867,y,call+dz,.001,.0013,.0043,ink);
  }
  const buttonY=1.025;
  block(1.089,buttonY,call,.014,.096,.096,0x091f37,.006);
  block(1.082,buttonY,call,.011,.089,.089,0x12171e,.005);
  block(1.075,buttonY,call,.015,.082,.082,0xf1aa0b,.004);
  wall(1.0673,buttonY,call,.076,.076,bellTile);
  block(1.088,.955,call,.007,.015,.043,black,.003);
  block(1.084,.955,call,.005,.009,.035,0xa62e24,.002);
  block(1.081,.957,call,.001,.002,.027,0xff7651);
  // Window placard with a solid backing and the same chair symbol.
  block(1.181,1.648,.126,.02,.241,.642,ink,.009);
  wall(1.169,1.648,.126,.624,.221,signTile);
  // Backrest for a rearward-facing wheelchair. The single cushion has
  // a 0.87 m vertical span (UN R107, Annex 8, 3.8.6 example proportions).
  const x=.826,z=.866,bottom=deck+.43,top=deck+1.30;
  const slope=Math.tan(5*Math.PI/180);
  block(x,deck+.011,z,.102,.022,.118,ink,.01);
  for(const b of [z-.043,z+.043])rod([x,deck+.022,b],[x,deck+.028,b],.012,alloy);
  block(x,(deck+.022+1.30)/2,z,.052,1.30-deck-.022,.042,alloy,.008);
  block(x,deck+.047,z,.063,.061,.053,black,.006);
  function pad(w,d,depth,color,tile){
    const h=top-bottom;
    const g=new THREE.BoxGeometry(w,h,d,8,20,4);
    const p=g.attributes.position;
    for(let i=0;i<p.count;i++){
      const v=p.getY(i),u=p.getX(i),a=p.getZ(i);
      const r=v>0 ? .054 : .038;
      const cx=THREE.MathUtils.clamp(u,-w/2+r,w/2-r);
      const cy=THREE.MathUtils.clamp(v,-h/2+r,h/2-r);
      const dx=u-cx,dy=v-cy,len=Math.hypot(dx,dy);
      const shrink=len>r?r/len:1;
      const lumbar=1-THREE.MathUtils.smoothstep(v/h,-.34,-.02);
      const turn=(1-2*Math.abs(a)/d);
      const edge=THREE.MathUtils.smoothstep(len,r-.028,r);
      const inset=d*.20*(1-turn)*edge;
      p.setXYZ(i,x+(cx+dx*shrink)*(1-.10*lumbar)*(1-.035*edge*(1-turn)),
        (bottom+top)/2+cy+dy*shrink-Math.sign(v)*inset*edge*Math.abs(dy)/r,
        depth+a-Math.sign(a)*inset+slope*v);
    }
    g.computeVertexNormals();add(g,color,tile);
  }
  pad(.298,.052,z+.007,ink);
  pad(.300,.078,.819,0xffffff,seatTile);
  const steel=0xb3bcc3,polymer=0x22272d;
  for(const y of [.942,1.324]){
    rod([.5,y,.75],[.5,y,z],.016,alloy);
    rod([.5,y,z],[1.19,y,z],.016,steel);
    rod([.5,y-.026,.75],[.5,y+.026,.75],.025,ink);
    rod([.5,y-.021,z],[.5,y+.021,z],.022,alloy);
    rod([1.15,y,z],[1.201,y,z],.035,ink);
  }
  // Park the two straps against the backrest frame. Each end goes
  // inside a clamp on one of the two cross rails.
  const webTile=[846,201,68,300];
  for(const side of [-1,1]){
    const a=x+side*.19;
    block(a,1.133,.857,.055,.375,.017,polymer,.006);
    block(a,1.147,.846,.048,.321,.005,0xffffff,0,webTile);
    block(a,1.318,z,.064,.054,.056,black,.011);
    block(a,1.311,.836,.059,.024,.009,polymer,.004);
    rod([a-.027,1.303,.831],[a+.027,1.303,.831],.004,alloy);
    // Steel slider just above the recessed release.
    for(const dx of [-.027,.027])block(a+dx,1.011,.84,.006,.039,.011,steel);
    for(const dy of [-.017,.017])rod([a-.028,1.011+dy,.838],[a+.028,1.011+dy,.838],.0035,steel);
    block(a,.962,.857,.066,.092,.058,black,.012);
    block(a,.963,.829,.054,.058,.015,polymer,.007);
    block(a,.965,.821,.039,.026,.008,0x10131b,.003);
    block(a,.965,.816,.031,.016,.006,side<0?0xc63728:alloy,.002);
    for(const dx of [-.019,.019])rod([a+dx,.943,.819],[a+dx,.943,.825],.0027,steel);
  }

  // Wall belt in its retracted position. The casing, exit and latch all
  // share one datum: the lower lip where the belt leaves the retractor.
  const line=.518,exit=1.016,beltX=1.120;
  const trim=0x38404a,recess=0x101419;
  block(1.132,exit+.059,line,.026,.106,.099,black,.010);
  block(1.115,exit+.059,line,.039,.104,.094,trim,.017);
  block(1.099,exit+.059,line,.021,.091,.085,polymer,.010);
  wall(1.0882,exit+.064,line,.038,.038,beltTile);
  for(const dz of [-.031,.031]){
    rod([1.087,exit+.064,line+dz],[1.09,exit+.064,line+dz],.0036,alloy);
    block(1.0869,exit+.064,line+dz,.001,.001,.004,ink);
  }
  // The bottom guide overlaps the shell. In the stowed pose the grip
  // touches the underside of the guide; no free length hangs below it.
  block(beltX,exit+.008,line,.033,.016,.077,recess,.006);
  block(beltX,exit-.011,line,.026,.022,.068,polymer,.005);
  add(new THREE.BoxGeometry(.048,.017,.003).rotateY(-Math.PI/2)
    .translate(beltX-.012,exit-.0065,line),0xffffff,[846,201,68,17]);
  rod([beltX-.013,exit-.015,line-.026],[beltX-.013,exit-.015,line+.026],.0025,steel);

  // The steel tongue sits directly under the webbing, in the same plane
  // as the slot. Round the shoulders and nose around a through hole.
  const bladeY=exit-.022;
  const plate=new THREE.Shape();
  plate.moveTo(-.025,.005);
  plate.lineTo(.025,.005);
  plate.lineTo(.025,-.002);
  plate.quadraticCurveTo(.025,-.007,.019,-.007);
  plate.quadraticCurveTo(.014,-.007,.014,-.011);
  plate.lineTo(.014,-.030);
  plate.quadraticCurveTo(.014,-.036,.008,-.036);
  plate.lineTo(-.008,-.036);
  plate.quadraticCurveTo(-.014,-.036,-.014,-.030);
  plate.lineTo(-.014,-.011);
  plate.quadraticCurveTo(-.014,-.007,-.019,-.007);
  plate.quadraticCurveTo(-.025,-.007,-.025,-.002);
  plate.closePath();
  const slot=new THREE.Path();
  slot.moveTo(-.0045,-.024);
  slot.lineTo(.0045,-.024);
  slot.absarc(.0045,-.020,.004,-Math.PI/2,Math.PI/2,false);
  slot.lineTo(-.0045,-.016);
  slot.absarc(-.0045,-.020,.004,Math.PI/2,3*Math.PI/2,false);
  plate.holes.push(slot);
  const tongue=new THREE.ExtrudeGeometry(plate,{depth:.003,bevelThickness:.0006,
    bevelSize:.0006,bevelSegments:1,curveSegments:3});
  // Merge with the other indexed parts and retain a brushed metal finish.
  tongue.setIndex(Array.from({length:tongue.attributes.position.count},(_,i)=>i));
  add(tongue.rotateY(-Math.PI/2).translate(beltX+.0015,bladeY,line),steel);
  const {position:plateP,color:plateC}=tongue.attributes;
  for(let i=0;i<plateP.count;i++){
    const u=plateP.getZ(i)-line,v=plateP.getY(i)-bladeY;
    const bright=.37+.43*Math.exp(-((u*112+v*32+.46)**2));
    plateC.setXYZ(i,bright*.82,bright*.91,bright);
  }
  // Lower the central rail and its loop together with the standing spot.
  rod([.5,deck,.75],[.5,.68,.75],.019,rail);
  rod([.5,deck,.75],[.5,deck+.047,.75],.035,ink);
  const h=deck+2;
  rod([BAY.railX,h,-.7],[BAY.railX,h,.75],.016,rail);
  for(const b of [-.7,.75]){
    rod([BAY.railX,h,b],[.5,h,b],.016,rail);
    rod([.5,h-.026,b],[.5,h+.026,b],.028,ink);
    rod([BAY.railX,h-.019,b],[BAY.railX,h+.019,b],.023,ink);
  }
  const material=new THREE.MeshStandardMaterial({name:'M_Bay',map:bayMap(),vertexColors:true,roughness:.72});
  template=new THREE.Mesh(mergeGeometries(shapes),material);
  template.name='Interior_AccessibleBay';
  return template.clone();
}

// The source combines the old pad, rail and buckles with the rest of the
// cabin by material. Discard only triangles entirely inside their footprint.
export function installBay(root,deck,drop){
  if(root.getObjectByName('Interior_AccessibleBay'))return;
  root.updateMatrixWorld(true);
  const inverse=root.matrixWorld.clone().invert(),mat=new THREE.Matrix4(),p=V();
  root.traverse(o=>{
    if(!o.isMesh||!o.material)return;
    for(let q=o;q;q=q.parent)if(q.name==='Section_Rear')return;
    const m=o.material.name;
    if(/^M_Sign(5|7|8)$/.test(m)){o.visible=false;return;}
    if(!/^M_(Pole|Trim|StopBtn|SeatFabric|Steel|USB)$/.test(m))return;
    mat.multiplyMatrices(inverse,o.matrixWorld);
    const g=o.geometry,a=g.attributes.position;
    // Clear both intermediate posts across the mid-door path. Keep the two end posts.
    if(o.name.startsWith('SM_Pole')){
      const mid=new THREE.Box3().setFromBufferAttribute(a).applyMatrix4(mat).getCenter(p);
      if(Math.abs(mid.z+.36)<.01)o.visible=false;
      return;
    }
    if(!g.index)return;
    const remove=new Uint8Array(a.count);
    for(let i=0;i<a.count;i++){
      p.fromBufferAttribute(a,i).applyMatrix4(mat);
      if(p.y<.65||p.y>1.89)continue;
      const wall=p.x>.73&&p.x<(m==='M_USB'?1.21:1.185)&&p.z>-.52&&p.z<.76;
      const foot=m==='M_Trim'&&Math.abs(Math.abs(p.x)-.5)<.04&&p.y<.71&&
        (Math.abs(p.z+.36)<.04||(p.x>0&&Math.abs(p.z-.75)<.04));
      if(wall||foot)remove[i]=1;
    }
    const idx=g.index.array,keep=[];
    for(let i=0;i<idx.length;i+=3){
      if(remove[idx[i]]&&remove[idx[i+1]]&&remove[idx[i+2]])continue;
      keep.push(idx[i],idx[i+1],idx[i+2]);
    }
    if(keep.length!==idx.length){
      o.geometry=g.clone();o.geometry.setIndex(keep);
    }
  });
  const straps=root.getObjectByName('Straps');
  straps?.userData.spots.forEach((q,i)=>{
    if(q[0]<0||Math.abs(q[2]-.08)>.02)return;
    q[0]=BAY.railX; q[1]-=drop; q[2]=BAY.strapZ;
    mat.makeTranslation(...q);
    for(const m of straps.children){m.setMatrixAt(i,mat);m.instanceMatrix.needsUpdate=true;}
  });
  root.add(fixture(deck));
}
