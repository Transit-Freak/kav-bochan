import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {REAR_Z,DOOR_Z} from './access.js';
import {keep} from './texkeep.js';

// Bay opposite the middle doors in the full-size low-floor templates.
// The rear standing spot and the heels of the next row stay on the plinth.
export const BAY={rear:-.54,front:1.2,railX:.251,strapZ:-.04};
const V=(...a)=>new THREE.Vector3(...a);
const floorTile=[6,6,530,302],signTile=[7,323,252,175],seatTile=[550,6,274,490];
const chairTile=[275,322,128,128],pramTile=[407,322,128,128];
const grilleTile=[845,15,160,160],accessTile=[930,199,84,84],portTile=[939,301,68,68];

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
  // Match the blue stickers below the handhold, including the stroller bay.
  fill('#217bb7',2,318,262,185,9);
  c.textAlign='center';c.direction='rtl';c.fillStyle='white';
  c.font='bold 21px DejaVu Sans, Arial, sans-serif';
  c.fillText('מקום זה שמור לאדם',133,354,234);
  c.fillText('בכיסא גלגלים',133,380,234);
  c.font='16px DejaVu Sans, Arial, sans-serif';
  c.fillText('هذا المكان مخصص لمستخدم كرسي متحرك',133,414,239);
  c.direction='ltr';c.font='bold 14px DejaVu Sans, Arial, sans-serif';
  c.fillText('This place is reserved for a person',133,449,232);
  c.fillText('in a wheelchair',133,470,229);
  for(const u of [339,471]){
    fill('#fff',u-64,322,128,128);
    fill('#1869ab',u-60,326,120,120,60);
  }
  wheel(339,386,1.02,'white');
  c.save();c.translate(471,386);c.lineWidth=4;
  c.fillStyle=c.strokeStyle='white';c.lineCap='round';
  c.beginPath();c.moveTo(-39,-5);c.lineTo(-1,-5);c.lineTo(-1,-32);
  c.quadraticCurveTo(-35,-32,-39,-5);c.fill();
  c.beginPath();c.arc(-4,-1,34,.02,Math.PI-.02);c.fill();
  c.beginPath();c.moveTo(20,13);c.lineTo(31,-26);c.lineTo(40,-26);c.stroke();
  for(const u of [-22,14]){
    c.beginPath();c.arc(u,30,9,0,2*Math.PI);c.fillStyle='#1869ab';c.fill();c.stroke();
  }
  c.restore();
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
  // Recessed speaker holes with a bright lower lip.
  fill('#b4b6b5',843,8,164,168);
  for(let j=-3;j<=3;j++)for(let i=-2;i<=2;i++){
    if(Math.abs(j)===3&&Math.abs(i)===2)continue;
    const x=916+i*25,y=87+j*19;
    fill('#eaebe9',x,y+2,17,9,4);
    fill('#414444',x,y,17,9,4);fill('#151b20',x+1,y+1,15,5,2);
  }
  fill('#145798',926,195,92,92);wheel(970,241,.88,'white');
  const glow=c.createRadialGradient(973,335,3,973,335,35);
  glow.addColorStop(0,'#c0ceff');glow.addColorStop(.76,'#91aaff');glow.addColorStop(1,'#4054b4');
  fill(glow,933,296,80,78);
  // Contact shadows baked into the free strip below the two round decals.
  // The oblique band is aligned with the real end points in panel space.
  c.save();
  c.beginPath();c.rect(271,454,267,56);c.clip();
  c.translate(277,505);c.scale(255/1.22,-47/.86);c.translate(.473,-.424);
  const shade=c.createLinearGradient(0,.424,0,1.284);
  shade.addColorStop(0,'#93999e');shade.addColorStop(.24,'#b6b9ba');
  shade.addColorStop(.90,'#d2d1ce');shade.addColorStop(1,'#ababaa');
  c.fillStyle=shade;c.fillRect(-.53,.32,1.43,1.1);
  c.lineCap='round';
  const shadow=(a,b,x,y,w,h,alpha)=>{
    for(let i=1;i<=5;i++){
      c.strokeStyle='rgba(22,26,33,'+alpha/5+')';
      c.lineWidth=w+i*h;
      c.beginPath();c.moveTo(a,b);c.lineTo(x,y);c.stroke();
    }
  };
  shadow(.60,1.132,.469,.923,.047,.003,.32);
  shadow(.654,1.110,.654,1.158,.095,.007,.42);
  shadow(.344,1.081,.344,1.126,.102,.006,.25);
  shadow(.243,1.082,.243,1.133,.043,.004,.28);
  shadow(.161,1.113,.161,1.114,.059,.0018,.18);
  shadow(.065,.875,.675,.875,.013,.013,.145);
  shadow(.038,.943,.038,1.32,.019,.012,.095);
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
  // Bound edges and a cushioned face for the sleeve, separate from the webbing.
  const sleeve=c.createLinearGradient(949,0,1017,0);
  for(const [u,color] of [[0,'#101114'],[.06,'#28292b'],[.12,'#141518'],[.16,'#545455'],
    [.31,'#454547'],[.80,'#404042'],[.88,'#4c4c4d'],[.90,'#1b1c20'],[1,'#121315']]){
    sleeve.addColorStop(u,color);
  }
  fill(sleeve,946,380,76,131);
  for(const x of [954,1011])for(let y=388;y<505;y+=5)fill('#6b6a69',x,y,1,2.7);
  let seed=147;
  const grain=c.getImageData(0,0,1024,512),d=grain.data;
  for(let i=0;i<d.length;i+=4){
    const x=i/4%1024,y=Math.floor(i/4096);
    if((x>829&&(x<947||y<381))||(x<543&&y>312))continue;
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
  function rod(a,b,r,color,segments=12){
    const axis=V(...b).sub(V(...a)),c=V(...a).lerp(V(...b),.5);
    const g=new THREE.CylinderGeometry(r,r,axis.length(),segments);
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
  // The side panel is the common mounting plane for the restraint,
  // accessible bell, intercom and decals. +Z runs right along this wall.
  const panelX=1.139,callY=1.115,port=.161,call=.243;
  // Project the atlas onto cut faces in their local plane. The sockets
  // need actual openings so the view into them changes with the camera.
  function face(g,x,y,z,w,h,tile){
    const {position,uv}=g.attributes;
    for(let i=0;i<position.count;i++)uv.setXY(i,.5+position.getX(i)/w,.5+position.getY(i)/h);
    if(!g.index)g.setIndex(Array.from({length:position.count},(_,i)=>i));
    add(g.rotateY(-Math.PI/2).translate(x,y,z),0xffffff,tile);
  }
  const panel=new THREE.Shape();
  panel.moveTo(-.61,-.43);panel.lineTo(.61,-.43);panel.lineTo(.61,.43);panel.lineTo(-.61,.43);
  panel.closePath();
  const bore=new THREE.Path();
  bore.absarc(port-.137,callY-.854,.023,0,Math.PI*2,true);
  panel.holes.push(bore);
  block(1.178,.853,.137,.046,.878,1.233,0x989c9e,.008);
  const skin=new THREE.ExtrudeGeometry(panel,{depth:.018,bevelEnabled:false,curveSegments:16});
  face(skin,panelX+.018,.854,.137,1.22,.86,[277,458,255,47]);
  block(1.156,1.294,.137,.052,.026,1.236,0xb1b4b4,.008);
  block(1.153,1.307,.137,.042,.009,1.23,0xdadddc,.004);
  for(const y of [.457,1.247])for(const z of [-.442,.713]){
    rod([1.137,y,z],[1.142,y,z],.0045,alloy);
    block(1.1368,y,z,.0005,.001,.005,ink);
  }
  function disc(x,y,z,r,color,tile){
    add(new THREE.CircleGeometry(r,32).rotateY(-Math.PI/2).translate(x,y,z),color,tile);
  }
  // A single bent tube runs from the lower wall socket to the upper clamp.
  // Bake narrow light bands into its vertices to keep the shared bay material.
  const rx=1.047,lo=.949,hi=1.437,left=.049,right=.72;
  // Concentrate sections at the four bends. Long straight runs need only
  // the two end rings, even in the close interior camera.
  const sections=[];
  function section(curve,steps){
    for(let i=0;i<steps;i++)sections.push([curve,i/steps]);
  }
  const p=(z,y,x=rx)=>V(x,y,z);
  const straight=(a,b)=>section(new THREE.LineCurve3(a,b),1);
  const bend=(a,b,c)=>section(new THREE.QuadraticBezierCurve3(a,b,c),12);
  straight(p(.698,lo,panelX),p(.698,lo,rx+.052));
  bend(p(.698,lo,rx+.052),p(.698,lo),p(.646,lo));
  straight(p(.646,lo),p(left+.071,lo));
  bend(p(left+.071,lo),p(left,lo),p(left,lo+.071));
  straight(p(left,lo+.071),p(left,hi-.077));
  bend(p(left,hi-.077),p(left,hi),p(left+.077,hi));
  straight(p(left+.077,hi),p(right-.064,hi));
  bend(p(right-.064,hi),p(right,hi),p(right,hi-.064));
  straight(p(right,hi-.064),p(right,1.309));
  sections.push([sections[sections.length-1][0],1]);
  const steps=sections.length-1;
  const path=new THREE.Curve();
  path.getPointAt=(u,out)=>{
    const [curve,t]=sections[Math.round(u*steps)];
    return curve.getPoint(t,out);
  };
  path.getTangentAt=(u,out)=>{
    const [curve,t]=sections[Math.round(u*steps)];
    return curve.getTangent(t,out);
  };
  const handle=new THREE.TubeGeometry(path,steps,.017,20,false);
  add(handle,alloy);
  const {normal:hn,color:hc}=handle.attributes;
  for(let i=0;i<hn.count;i++){
    const a=hn.getY(i)+hn.getZ(i)*.73;
    const t=.15+.11*a+.80*Math.exp(-((a-.37)**2)*45)+.37*Math.exp(-((a+.69)**2)*36);
    hc.setXYZ(i,t*.99,t,t*1.03);
  }
  for(const [z,y] of [[left,1.104],[.698,lo]]){
    rod([1.133,y,z],[1.15,y,z],.030,0x555758);
    rod([1.124,y,z],[1.137,y,z],.027,0x9fa3a4);
    if(y!==lo)rod([rx,y,z],[1.133,y,z],.016,alloy);
  }
  block(rx,1.324,right,.048,.077,.048,0xa1a5a6,.01);
  rod([rx+.006,1.324,right],[1.082,1.324,.866],.016,alloy);
  for(const dz of [-.011,.011]){
    rod([rx-.026,1.324,right+dz],[rx-.023,1.324,right+dz],.0047,0x515456);
    disc(rx-.0261,1.324,right+dz,.0025,0x9c9e9e);
  }
  // A shallow one-piece bezel wraps into the panel. The lit insert
  // sits behind the wall plane, with two open, metal-lined USB ports.
  const rim=[[.033,-.0006],[.0328,.0009],[.031,.0024],[.027,.0032],
    [.019,.0032],[.0164,.0024],[.0155,.001],[.0155,-.0027]];
  const ring=new THREE.LatheGeometry(rim.map(([r,d])=>new THREE.Vector2(r,d)),36);
  add(ring.rotateZ(Math.PI/2).translate(panelX,callY,port),0x373638);
  const insert=new THREE.Shape();
  insert.absarc(0,0,.0163,0,Math.PI*2,false);
  const socketX=panelX+.002;
  for(const dz of [-.005,.005]){
    const hole=new THREE.Path(),a=dz-.003,b=dz+.003;
    hole.moveTo(a,-.0076);hole.lineTo(a,.0076);hole.lineTo(b,.0076);
    hole.lineTo(b,-.0076);hole.closePath();
    insert.holes.push(hole);
    const z=port+dz;
    block(socketX+.01,callY,z,.001,.016,.0065,0x101426);
    for(const side of [-1,1]){
      block(socketX+.0049,callY,z+side*.0028,.010,.0156,.0005,0x717890);
      block(socketX+.0049,callY+side*.00735,z,.010,.0006,.006,0x848da2);
    }
    block(socketX+.0056,callY,z+.0013,.008,.012,.0017,0x293250);
  }
  face(new THREE.ShapeGeometry(insert,18),socketX,callY,port,.0326,.0326,portTile);
  // Accessible call button and adjacent intercom.
  block(1.135,callY,call,.013,.102,.047,0xffbd15,.006);
  // Sloped yellow ends meet the raised blue switch.
  const body=new THREE.BoxGeometry(.027,.097,.044,1,4,1);
  const pos=body.attributes.position;
  for(let i=0;i<pos.count;i++){
    if(pos.getX(i)<0&&Math.abs(pos.getY(i))>.04)pos.setX(i,.006);
  }
  body.computeVertexNormals();
  add(body.translate(1.121,callY,call),0xffca20);
  for(const s of [-1,1]){
    const cap=new THREE.CylinderGeometry(.0025,.003,.002,10)
      .rotateZ(Math.PI/2-s*.69).translate(1.120,callY+s*.041,call);
    add(cap,0x684a1c);
  }
  block(1.107,callY,call,.006,.039,.036,0x896814,.002);
  block(1.104,callY,call,.006,.036,.033,0x184e94,.002);
  wall(1.1008,callY,call,.032,.034,accessTile);
  const intercom=.344;
  block(1.136,callY,intercom,.010,.142,.116,0x9b9e9e,.004);
  block(1.131,callY,intercom,.009,.127,.101,0xb5b7b7,.004);
  wall(1.1263,callY+.016,intercom,.069,.069,grilleTile);
  for(const dy of [-.054,.054])for(const dz of [-.042,.042]){
    rod([1.125,callY+dy,intercom+dz],[1.128,callY+dy,intercom+dz],.0037,0x525456);
    disc(1.1249,callY+dy,intercom+dz,.0022,0xcdcfcd);
  }
  disc(1.1262,callY-.036,intercom-.021,.0018,0x454342);
  rod([1.124,callY-.036,intercom+.018],[1.128,callY-.036,intercom+.018],.008,alloy);
  rod([1.121,callY-.036,intercom+.018],[1.125,callY-.036,intercom+.018],.006,0xad302a);
  disc(1.1209,callY-.034,intercom+.016,.0018,0xff9483);
  disc(panelX-.0004,.931,.177,.075,0xffffff,pramTile);
  disc(panelX-.0004,.931,.333,.075,0xffffff,chairTile);
  wall(panelX-.0004,.751,.255,.198,.147,signTile);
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

  // The sheathed section lies nearly flat against the panel. Only
  // the webbing holds the hanging buckle, with no lower wall receiver.
  const reel=V(panelX-.012,1.142,.599),buckle=V(reel.x,.934,.466);
  const length=reel.distanceTo(buckle);
  const tilt=Math.atan2(reel.z-buckle.z,reel.y-buckle.y);
  const graphite=0x3d3d40;
  block(1.134,1.156,.657,.018,.128,.112,0x464749,.008);
  block(1.109,1.155,.654,.058,.115,.104,0x333334,.017);
  block(1.094,1.156,.651,.041,.11,.086,graphite,.018);
  block(1.113,1.144,.605,.043,.069,.043,0x303033,.009);
  for(const y of [1.112,1.198]){
    rod([1.123,y,.701],[1.129,y,.701],.005,0x55575a);
  }
  // Work in belt coordinates to keep the fabric centred inside both fittings.
  const first=shapes.length;
  block(-.005,0,0,.030,.033,.077,0x313235,.008);
  block(-.002,-.015,0,.019,.012,.063,0x141519,.005);
  add(new THREE.BoxGeometry(.049,length+.006,.0022).rotateY(-Math.PI/2)
    .translate(0,-length/2,0),0xffffff,webTile);
  const weave=shapes[shapes.length-1].attributes.color;
  for(let i=0;i<weave.count;i++)weave.setXYZ(i,1.6,1.6,1.6);
  // Rounded padded cover. Leave a short run of thin fabric visible at
  // each end, especially where it feeds through the buckle.
  const coverLength=length-.080;
  const cover=new THREE.BoxGeometry(.066,coverLength,.015,8,6,2);
  const {position:cp,normal:cn,uv:cu}=cover.attributes;
  for(let i=0;i<cp.count;i++){
    const u=cp.getX(i),v=cp.getY(i),d=cp.getZ(i);
    const edge=THREE.MathUtils.smoothstep(Math.abs(u),.024,.033);
    const end=THREE.MathUtils.smoothstep(Math.abs(v),coverLength/2-.020,coverLength/2);
    // Keep the stitching on the two broad faces only.
    if(Math.abs(cn.getZ(i))<.5)cu.setXY(i,.038,.5);
    cp.setXYZ(i,u*(1-.067*end*edge),v-Math.sign(v)*end*edge*.003,
      d*(1-.42*edge-.16*end+.18*(1-(u/.033)**2)));
  }
  cover.computeVertexNormals();
  add(cover.rotateY(-Math.PI/2).translate(0,-.032-coverLength/2,0),0xffffff,[949,385,68,120]);
  // The tongue is crimped inside the grip and clears the wall and rail.
  block(-.001,-length,0,.022,.040,.067,0x363739,.010);
  block(-.011,-length-.002,0,.008,.023,.057,0x454548,.0038);
  block(-.010,-length+.012,0,.006,.005,.053,0x191a1c,.002);
  const bladeY=-length-.020;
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
  add(tongue.rotateY(-Math.PI/2).translate(.0015,bladeY,0),steel);
  // Only the cloth pays out. Leave the guides, sleeve, wall reel and
  // red receiver at their real mounts. The metal tongue moves with its grip.
  const moving=shapes.splice(first+2), web=moving.shift(), sleeve=moving.shift();
  for(let i=first;i<shapes.length;i++){
    shapes[i].rotateX(tilt).translate(reel.x,reel.y,reel.z);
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
  const belt=new THREE.Group();
  belt.name='BayBelt';belt.position.copy(reel);belt.rotation.x=tilt;
  const cloth=new THREE.Mesh(web,material);cloth.name='BayCloth';
  const grip=new THREE.Mesh(mergeGeometries(moving),material);grip.name='BayTongue';
  belt.userData={length,tilt};
  belt.add(cloth,new THREE.Mesh(sleeve,material),grip);
  template.add(belt);
  return template.clone();
}

// The source combines the old pad, rail and buckles with the rest of the
// cabin by material. Discard only triangles entirely inside their footprint.
export function installBay(root,deck,drop){
  if(root.getObjectByName('Interior_AccessibleBay'))return;
  root.updateMatrixWorld(true);
  const rear=root.getObjectByName('Section_Rear');
  if(rear)fitBay(rear,deck,REAR_Z-DOOR_Z,drop);
  fitBay(root,deck,0);
  const straps=root.getObjectByName('Straps');
  straps?.userData.spots.forEach((q,i)=>{
    if(q[0]<0||Math.abs(q[2]-.08)>.02)return;
    q[0]=BAY.railX; q[1]-=drop; q[2]=BAY.strapZ;
    const mat=new THREE.Matrix4().makeTranslation(...q);
    for(const m of straps.children){m.setMatrixAt(i,mat);m.instanceMatrix.needsUpdate=true;}
  });
}

// In the bendy bus the third doorway and its floor are in the rotating
// section. Work in the same coordinates as the second doorway throughout.
function fitBay(root,deck,offset,drop){
  const inverse=new THREE.Matrix4().makeTranslation(0,0,-offset)
    .multiply(root.matrixWorld.clone().invert()),mat=new THREE.Matrix4(),p=V();
  root.traverse(o=>{
    if(!o.isMesh||!o.material)return;
    for(let q=o;q&&q!==root;q=q.parent)if(q.name==='Section_Rear')return;
    const m=o.material.name;
    if(/^M_Sign(5|7|8)$/.test(m)){o.visible=false;return;}
    if(offset && m==='M_Vinyl'){
      mat.multiplyMatrices(inverse,o.matrixWorld);
      const box=new THREE.Box3().setFromBufferAttribute(o.geometry.attributes.position).applyMatrix4(mat);
      const slab=(a,b,y0,y1)=>new THREE.BoxGeometry(box.max.x-box.min.x,y1-y0,b-a)
        .translate((box.min.x+box.max.x)/2,(y0+y1)/2,(a+b)/2);
      const {min,max}=box;
      // Keep raised seating and the articulation landing at the old level.
      o.geometry=mergeGeometries([slab(min.z,BAY.rear,min.y,max.y),
        slab(BAY.front,max.z,min.y,max.y),slab(BAY.rear,BAY.front,deck-.03,deck),
        slab(BAY.rear-.02,BAY.rear,deck,max.y),slab(BAY.front,BAY.front+.02,deck,max.y)])
        .applyMatrix4(mat.clone().invert());
      return;
    }
    if(!/^M_(Pole|Trim|StopBtn|SeatFabric|Steel|USB)$/.test(m))return;
    mat.multiplyMatrices(inverse,o.matrixWorld);
    let g=o.geometry,a=g.attributes.position;
    // Clear both intermediate posts across the mid-door path. Keep the two end posts.
    if(o.name.startsWith('SM_Pole')){
      const mid=new THREE.Box3().setFromBufferAttribute(a).applyMatrix4(mat).getCenter(p);
      if(Math.abs(mid.z+.36)<.01)o.visible=false;
      return;
    }
    if(offset && m==='M_Pole'){
      const geom=g.clone(),v=geom.attributes.position,back=mat.clone().invert();
      for(let i=0;i<v.count;i++){
        p.fromBufferAttribute(v,i).applyMatrix4(mat);
        if(p.x>-.74||Math.abs(p.z-DOOR_Z)>.66||Math.abs(p.y-deck-drop)>.009)continue;
        p.y-=drop;p.applyMatrix4(back);v.setXYZ(i,p.x,p.y,p.z);
      }
      geom.computeBoundingBox();geom.computeBoundingSphere();o.geometry=g=geom;a=g.attributes.position;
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
  const bay=fixture(deck);
  bay.position.z=offset;
  root.add(bay);
}
