import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {keep} from './texkeep.js';

// Bay opposite the middle doors in the full-size low-floor templates.
// The rear standing spot and the heels of the next row stay on the plinth.
export const BAY={rear:-.54,front:1.2,railX:.326,strapZ:-.04};
const V=(...a)=>new THREE.Vector3(...a);
const floorTile=[6,6,530,302],signTile=[6,320,496,176],seatTile=[550,6,274,490],bellTile=[847,16,157,157];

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
  for(const [p,color] of [[0,'#101f30'],[.13,'#1c4877'],[.5,'#225285'],[.87,'#1c4877'],[1,'#101f30']])cloth.addColorStop(p,color);
  fill(cloth,545,0,284,508);
  for(let i=0;i<7;i++)for(let j=0;j<19;j++){
    c.save();c.translate(577+i*33+(j%2)*12,17+j*26);c.rotate(-.5);
    fill((j+3*i)%11?'#426990':'#b69c62',0,0,10,3,1);
    fill('#123457',-1,6,16,4,1);c.restore();
  }
  for(const x of [568,804])for(let j=9;j<492;j+=11)fill('#95afbd',x,j,1.7,6);
  fill('#0d4277',842,10,168,169);wheel(926,95,1.33,'white');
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
    const n=r?4:1,g=new THREE.BoxGeometry(w,h,d,n,n,n);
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
  // High-contrast stop request unit with a tactile surround.
  block(1.125,1.04,.365,.046,.19,.147,0x123966,.018);
  rod([1.094,1.04,.365],[1.113,1.04,.365],.063,black);
  rod([1.088,1.04,.365],[1.095,1.04,.365],.058,rail);
  rod([1.081,1.04,.365],[1.09,1.04,.365],.047,0x0d4277);
  wall(1.080,1.04,.365,.064,.064,bellTile);
  for(const y of [.961,1.12])rod([1.101,y,.365],[1.106,y,.365],.004,alloy);
  // Window placard with a solid backing and the same chair symbol.
  block(1.181,1.648,.126,.02,.241,.642,ink,.009);
  wall(1.169,1.648,.126,.624,.221,signTile);
  // Rear-facing support at the front end, outside the doorway.
  const x=.852,z=.866;
  for(const a of [x-.138,x+.138]){
    block(a,deck+.014,z,.103,.028,.157,ink,.01);
    for(const b of [z-.052,z+.052])rod([a,deck+.028,b],[a,deck+.033,b],.011,alloy);
    rod([a,deck+.02,z],[a,1.611,z],.027,alloy);
    rod([a,deck+.03,z],[a,deck+.097,z],.036,black);
  }
  block(x,.707,z,.317,.069,.054,ink,.019);
  block(x,1.169,z,.477,.757,.074,ink,.033);
  block(x,1.169,.807,.447,.723,.096,0xffffff,.045,seatTile);
  block(x,1.648,.847,.345,.191,.09,ink,.038);
  block(x,1.648,.802,.317,.166,.081,0x1c4369,.036);
  // Stowed webbing and release buckle sit against the aisle-side housing.
  block(.607,1.16,.859,.03,.618,.053,0x373d44,.009);
  for(const y of [.869,1.455])block(.592,y,.856,.04,.074,.082,black,.013);
  block(.588,1.024,.859,.044,.11,.071,alloy,.01);
  block(.563,1.025,.859,.012,.075,.052,black,.005);
  block(.555,1.035,.859,.009,.038,.041,0xc93420,.004);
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
