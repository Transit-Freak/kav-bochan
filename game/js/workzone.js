// Road maintenance scene. Metres in road coordinates: X along traffic,
// Z across the lane. Bake rigid parts together, animate only the joints.
import * as T from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';

const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z), up=V(0,1,0);
const black=0x20252a, rubber=0x303035, steel=0x90999d, white=0xf7f8ef,
  red=0xf33420, orange=0xff5912, yellow=0xffb317, navy=0x273c56, glass=0x234559;
const tau=2*Math.PI, paint=new Map();
const matte=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
const reflect=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
const cube=new T.BoxGeometry(), ball=new T.SphereGeometry(1,12,9), stone=new T.DodecahedronGeometry(1);
function group(parent,x=0,y=0,z=0,angle=0){
  const o=new T.Group();o.position.set(x,y,z);o.rotation.y=angle;parent.add(o);return o;
}
function color(c){
  if(!paint.has(c))paint.set(c,new T.Color(c));
  return paint.get(c);
}
class Batch{
  constructor(){this.xyz=[];this.nor=[];this.rgb=[];this.idx=[];}
  part(g,c,x,y,z,w,h,d,rotation){
    const q=rotation?.isQuaternion?rotation:new T.Quaternion().setFromEuler(new T.Euler(...(rotation||[0,0,0])));
    const m=new T.Matrix4().compose(V(x,y,z),q,V(w,h,d)),nm=new T.Matrix3().getNormalMatrix(m);
    const {position:p,normal:n}=g.attributes,v=V(),k=this.xyz.length/3,t=color(c);
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i).applyMatrix4(m);this.xyz.push(v.x,v.y,v.z);
      v.fromBufferAttribute(n,i).applyNormalMatrix(nm);this.nor.push(v.x,v.y,v.z);
      this.rgb.push(t.r,t.g,t.b);
    }
    if(g.index)for(const j of g.index.array)this.idx.push(k+j);
    else for(let j=0;j<p.count;j++)this.idx.push(k+j);
  }
  box(c,...a){this.part(cube,c,...a);}
  oval(c,...a){this.part(ball,c,...a);}
  cone(c,x,y,z,r,R,h,n=12,angle){this.part(new T.CylinderGeometry(R,r,h,n),c,x,y,z,1,1,1,angle);}
  rod(c,P,Q,r,n=8){
    const a=V(...P),b=V(...Q),d=b.clone().sub(a),m=a.lerp(b,.5);
    this.cone(c,m.x,m.y,m.z,r,r,d.length(),n,new T.Quaternion().setFromUnitVectors(up,d.normalize()));
  }
  // A filled planar face or a stamped plate in the XY plane.
  plate(c,pts,z,depth=0){
    const g=new T.ExtrudeGeometry(new T.Shape(pts.map(p=>new T.Vector2(...p))),{depth,bevelEnabled:false,steps:1});
    this.part(g,c,0,0,z-depth/2,1,1,1);
  }
  tri(c,a,b,d){
    const n=V(...b).sub(V(...a)).cross(V(...d).sub(V(...a))).normalize(),t=color(c);
    const i=this.xyz.length/3;this.idx.push(i,i+1,i+2);
    for(const p of [a,b,d]){this.xyz.push(...p);this.nor.push(n.x,n.y,n.z);this.rgb.push(t.r,t.g,t.b);}
  }
  quad(c,a,b,d,e){this.tri(c,a,b,d);this.tri(c,a,d,e);}
  mesh(parent,mat=matte){
    const g=new T.BufferGeometry();
    for(const [k,v] of [['position',this.xyz],['normal',this.nor],['color',this.rgb]])g.setAttribute(k,new T.Float32BufferAttribute(v,3));
    g.setIndex(this.idx);
    const o=new T.Mesh(g,mat);o.castShadow=o.receiveShadow=mat===matte;parent.add(o);return o;
  }
}

function cone(b,x,z){
  b.box(black,x,.03,z,.37,.06,.37,[0,.09*Math.sin(x*30+z),0]);
  b.cone(rubber,x,.064,z,.163,.151,.032);
  const radius=h=>.146-(h-.075)*.184;
  let y=.075;
  for(const [top,c] of [[.253,orange],[.34,white],[.43,orange],[.51,white],[.633,orange]]){
    b.cone(c,x,(y+top)/2,z,radius(y),radius(top),top-y,14);y=top;
  }
  b.cone(black,x,.634,z,.026,.026,.003);
}

function warning(b,x,z,side){
  // Triangular digging sign on a weighted, folding stand.
  b.box(black,x,.05,z,.54,.1,.44);
  b.rod(steel,[x,.06,z],[x,1.27,z],.031);
  b.rod(steel,[x,.75,z],[x-side*.23,.11,z],.018);
  const p=(h,v,d=0)=>[x+side*(.042+d),1.09+v,z+side*h];
  for(const [w,c,d] of [[.555,steel,0],[.545,red,.004],[.407,0xffe080,.009]]){
    b.tri(c,p(-w,-w*.549,d),p(w,-w*.549,d),p(0,w*1.125,d));
  }
  const ink=pts=>{for(let i=1;i<pts.length-1;i++)b.tri(black,...[0,i,i+1].map(j=>p(...pts[j],.014)))};
  const line=(a,d,r)=>{const l=Math.hypot(d[0]-a[0],d[1]-a[1]),u=r*(d[1]-a[1])/l,v=r*(a[0]-d[0])/l;
    ink([[a[0]+u,a[1]+v],[d[0]+u,d[1]+v],[d[0]-u,d[1]-v],[a[0]-u,a[1]-v]])};
  const hd=p(.033,.209,.016);
  b.oval(black,...hd,.009,.046,.046);
  line([-.009,.146],[-.128,.014],.049);line([-.13,.015],[-.207,-.163],.028);
  line([-.104,.01],[-.025,-.042],.026);line([-.025,-.042],[-.05,-.17],.024);
  line([-.154,.148],[.177,-.115],.011);line([-.018,.146],[.075,.08],.021);
  line([.075,.08],[.073,-.035],.019);line([-.03,.14],[-.122,.118],.018);
  ink([[.075,-.174],[.185,-.073],[.233,-.103],[.286,-.174]]);
}

function gates(b,lamps,h){
  const n=Math.max(2,Math.ceil((2*h-.5)/2.35)),span=(2*h-.5)/n;
  for(const s of [-1,1]){
    const x=3.54*s;
    for(let k=0;k<=n;k++){
      const z=(k-n/2)*span;
      b.box(black,x,.062,z,.61,.124,.231);
      b.box(steel,x,.567,z,.061,1.024,.058);
      b.box(black,x,1.1,z,.092,.072,.088);
      b.rod(black,[x-.054,1.195,z],[x+.054,1.195,z],.103,16);
      lamps.rod(0xffb308,[x-.069,1.195,z],[x+.069,1.195,z],.089,16);
      lamps.rod(0xffdc62,[x-.07,1.195,z],[x+.07,1.195,z],.051,14);
      if(k===n)break;
      const mid=z+span*.5;
      for(const [y,t] of [[.89,.226],[.438,.119]]){
        b.box(white,x,y,mid,.092,t,span-.014);
        const count=Math.round(span/.49),period=(span-.035)/count;
        for(let j=0;j<count;j++){
          const a=z+.016+period*j,u=t*.7,w=period*.49;
          for(const f of [-1,1]){
            const xx=x+f*.0475;
            b.quad(red,[xx,y-t/2,a],[xx,y-t/2,a+w],[xx,y+t/2,a+w+u],[xx,y+t/2,a+u]);
          }
        }
        for(const f of [-1,1])b.rod(steel,[x-.05,y,mid+f*(span/2-.052)],[x+.05,y,mid+f*(span/2-.052)],.014);
      }
    }
    const z=-s*(h-.88);
    warning(b,4.29*s,z,s);
    for(let k=0;k<n+1;k++){
      const d=(k-n*.5)*(2*h-1.08)/n;
      if(Math.abs(z-d)>.69)cone(b,s*(4.29+.45*Math.sin(Math.PI*k/n)),d);
    }
    // Two orange portable railing sections down each side.
    for(const x of [-1.68,1.68]){
      const d=s*(h-.23);
      for(const X of [x-1.58,x+1.58]){
        b.box(rubber,X,.054,d,.18,.108,.407);
        b.box(orange,X,.56,d,.092,1.024,.075);
      }
      for(const y of [.2,.91,1.04])b.box(orange,x,y,d,3.2,.072,.07);
      for(let i=-7;i<=7;i++)b.box(orange,x+.202*i,.55,d,.036,.68,.042);
      for(const sign of [-1,1])b.box(white,x+.65*sign,1.04,d,.49,.075,.074);
    }
  }
}

// Compact crawler parked at the far end, bucket down. No slewing over the crew.
function excavator(root){
  const frame=group(root,1.74,0,-.37,.77),b=new Batch();
  for(const s of [-1,1]){
    const z=.69*s;
    b.box(rubber,0,.275,z,1.64,.47,.345);
    for(const x of [-.81,.81])b.rod(rubber,[x,.277,z-.17],[x,.277,z+.17],.239,20);
    for(let j=-2;j<=2;j++){
      const x=j*.4;
      for(const [r,d,c] of [[.175,.18,black],[.129,.19,0x5f6059],[.064,.20,0x95958a]])
        b.rod(c,[x,.273,z],[x,.273,z+s*d],r,16);
    }
    for(const k of [-1,1]){
      for(let i=-7;i<=7;i++)b.box(black,i*.111,.276+.251*k,z,.088,.048,.374);
      for(let i=-3;i<=3;i++){
        const a=i*.454;
        b.box(black,k*(.817+.25*Math.cos(a)),.277+.25*Math.sin(a),z,.051,.083,.374,[0,0,a*k]);
      }
    }
  }
  b.box(black,0,.46,0,1.54,.25,1.36);
  b.cone(steel,0,.616,0,.635,.635,.122,28);
  b.cone(black,0,.695,0,.675,.675,.1,28);
  b.box(black,.043,.79,0,1.79,.133,1.59);
  b.box(yellow,.1,.955,0,1.898,.263,1.635);
  b.box(yellow,.68,1.24,0,.74,.513,1.59);
  b.box(yellow,-.151,1.29,.58,1,.435,.418);
  b.box(black,.65,1.45,0,.72,.1,1.33);
  b.box(0xe3920a,.667,1.516,0,.671,.05,1.31);
  b.box(black,-.14,1.256,.79,.795,.27,.014);
  for(let i=0;i<9;i++)b.box(0x555b5b,-.447+i*.079,1.256,.805,.025,.237,.019,[0,0,-.3]);
  for(let i=0;i<6;i++)b.box(black,1.056,1.215+i*.042,0,.014,.02,1.19);
  for(const s of [-1,1]){
    b.box(black,.682,1.245,s*.8,.524,.195,.026);
    b.box(red,.908,1.038,s*.82,.181,.052,.018);
    b.box(white,.726,1.038,s*.82,.178,.052,.018);
    for(let i=0;i<3;i++)b.box(yellow,.528+i*.121,1.241,s*.82,.074,.16,.014,[0,0,.39]);
  }
  // Glazed cab, door frame, wiper and mirrors.
  b.box(black,-.276,1.776,-.343,1.161,1.517,.873);
  for(const s of [-1,1]){
    const z=s*.444-.343;
    b.plate(glass,[[-.836,1.568],[-.781,2.432],[.038,2.432],[.038,1.568]],z,.019);
    b.plate(0x456b80,[[-.791,2.031],[-.773,2.423],[.022,2.423],[.022,2.295]],z+s*.011,.006);
    b.box(glass,.169,2.00,z,.165,.86,.016);
    b.box(0x435765,-.378,1.33,z,.801,.357,.02);
    b.box(steel,-.717,1.54,z+s*.03,.164,.026,.023);
  }
  b.box(glass,-.865,1.838,-.34,.022,1.19,.736);
  b.box(0x446574,-.882,2.257,-.34,.012,.32,.729);
  b.box(black,-.888,1.81,-.34,.018,.039,.75);
  b.rod(black,[-.91,1.8,-.61],[-.91,2.269,-.262],.013);
  b.box(yellow,-.278,2.55,-.338,1.277,.086,1.02);
  b.box(black,-.276,2.607,-.34,1.214,.039,.948);
  b.box(black,-.686,2.667,-.34,.122,.111,.343);
  b.box(white,-.75,2.669,-.34,.015,.072,.3);
  b.cone(black,.165,2.662,-.606,.086,.074,.074);
  b.cone(orange,.165,2.757,-.606,.071,.058,.122);
  // Knuckle boom, exposed pivot pins, pressure hoses, piston rods.
  const z=.305;
  b.plate(yellow,[[-.14,.96],[-.487,1.021],[-1.424,2.52],[-2.186,2.265],[-2.267,2.485],[-1.38,2.959],[-1.212,2.888]],z,.293);
  b.plate(0xe8a10c,[[-1.975,2.792],[-2.226,2.711],[-2.641,.514],[-2.429,.467],[-2.102,1.833]],z,.182);
  for(const [x,y] of [[-.32,1.135],[-1.338,2.7],[-2.152,2.399],[-2.083,2.67],[-2.525,.544]]){
    b.rod(black,[x,y,z-.169],[x,y,z+.169],.072,14);
    b.rod(steel,[x,y,z-.181],[x,y,z+.181],.042,14);
  }
  for(const [x,y,X,Y] of [[-.883,1.02,-1.311,2.422],[-1.37,2.926,-2.092,2.691],[-2.308,2.279,-2.783,.702]]){
    const p=[x,y,z],q=[X,Y,z];
    b.rod(0xd6dadd,p,q,.041);
    b.rod(black,p,[x+(X-x)*.59,y+(Y-y)*.59,z],.074);
  }
  for(let i=0;i<2;i++){
    const t=z-.14-i*.036;
    const pipe=[[-.24,1.08],[-.61,1.863],[-1.212,2.986],[-1.404,3.017],[-2.076,2.64],[-2.23,2.369]];
    pipe.slice(1).forEach(([x,y],k)=>b.rod(rubber,[...pipe[k],t],[x,y,t],.017));
  }
  const bucket=[[-2.768,.748],[-2.944,.434],[-2.84,.157],[-2.63,.047],[-2.12,.04],[-2.493,.45],[-2.46,.682]];
  b.plate(0x474642,bucket,z,.569);
  for(const f of [-1,1])b.plate(0x615c51,bucket,z+.29*f,.024);
  for(let j=-2;j<=2;j++)b.box(steel,-2.115,.042,z+j*.132,.197,.059,.059,[0,0,-.101]);
  frame.name='excavator';
  b.mesh(frame);
}
// Stationary power pack and delivery hose routed outside the operator's stance.
function compressor(b){
  const x=-2.78,z=-1.46;
  b.box(black,x,.112,z,.626,.101,.429);
  for(const s of [-1,1]){
    const f=z+s*.232;
    b.rod(rubber,[x-.197,.116,f-.039],[x-.197,.116,f+.039],.115,16);
    b.rod(steel,[x-.197,.116,f],[x-.197,.116,f+s*.042],.048);
    b.box(black,x+.228,.075,z+s*.143,.065,.15,.049);
    const p=[[x-.31,.15,f],[x-.31,.51,f],[x-.255,.565,f],[x+.24,.565,f],[x+.3,.508,f],[x+.3,.15,f]];
    for(let i=1;i<p.length;i++)b.rod(black,p[i-1],p[i],.021);
  }
  b.box(0xd3371b,x,.33,z,.578,.354,.411);
  b.box(black,x,.348,z+.211,.272,.19,.014);
  for(let j=-3;j<=3;j++)b.box(steel,x,.347+.023*j,z+.22,.22,.007,.009);
  b.cone(black,x+.13,.529,z,.05,.05,.044);
  const hose=new T.CatmullRomCurve3([
    V(x+.235,.234,z+.209),V(-2.51,.066,-.998),V(-2.58,.023,-.63),
    V(-2.71,.027,-.248),V(-2.585,.081,-.048),V(-2.376,.127,.019),
    V(-2.224,.436,.078),V(-2.063,.67,.108)
  ]);
  b.part(new T.TubeGeometry(hose,30,.016,7,false),rubber,0,0,0,1,1,1);
}

function cut(b,wide){
  compressor(b);
  let seed=367;
  const rand=()=>((seed=seed*16807%2147483647)/2147483647);
  const x0=-2.55,x1=wide ? .35 : 1.5;
  // Ragged lip, exposed base course and loose aggregate on the cut.
  const d0=.055,d1=1.22;
  b.box(0x403831,(x0+x1)/2,.007,(d0+d1)/2,x1-x0,.014,d1-d0);
  b.box(0x886b4b,(x0+x1)/2,.016,(d0+d1)/2,x1-x0-.18,.013,d1-d0-.163);
  for(let side=0;side<4;side++){
    const across=side>=2,n=across?11:29;
    for(let i=0;i<n;i++){
      const x=across?(side===2?x0:x1):x0+(x1-x0)*i/n,z=across?d0+(d1-d0)*i/n:(side?d1:d0);
      b.part(stone,rand()>.5?0x4a4641:0x544f49,x,.024,z,.125,.02+rand()*.036,.09+rand()*.036,[0,rand()*4,0]);
    }
  }
  for(let i=0;i<125;i++){
    const x=x0+.121+rand()*(x1-x0-.242),z=d0+.102+rand()*(d1-d0-.204);
    if(x>-.89&&Math.abs(z-.62)<.216)continue;
    // The bed under the moving teeth is filled by the tracked aggregate.
    if(Math.abs(x+1.544)<.344 && z>.48 && z<1.162)continue;
    const r=.019+.069*rand();
    b.part(stone,[0xc7a375,0x836744,0xa18363,0x75685e][i%4],x,.028,z,r*1.23,r*.56,r,[0,rand()*4,0]);
  }
  // Fine grit is embedded below the reach of the rake teeth.
  for(let i=0;i<140;i++){
    const x=-1.544+rand()*.70-.35,z=.46+rand()*.70,h=.023;
    const d=.003+rand()*.009;
    b.tri(i%2?0x73583f:0xa48764,[x,h,z],[x+d,h,z+d],[x+d*2,h,z-.004]);
  }
  // Exposed section of pipe on the far end of the trench, away from the rake.
  const end=x1-.092,mid=(end-.892)/2;
  b.box(0x594532,mid,.025,.62,end+.892,.01,.402);
  b.box(0x302d28,mid,.03,.62,end+.892,.007,.254);
  b.rod(0x306582,[-.89,.002,.62],[end,.002,.62],.097,18);
  for(const x of [-.53,-.391]){
    b.rod(steel,[x-.024,.002,.62],[x+.024,.002,.62],.123,18);
    b.box(black,x,.112,.62,.052,.028,.089);
    b.cone(steel,x,.131,.62,.015,.015,.014,6);
  }
  for(const x of [-.88,end])b.part(stone,0x886b4b,x,.047,.62,.13,.084,.225);
  for(let i=0;i<80;i++){
    const k=rand(),r=.012+.036*rand(),side=i%2?1:-1;
    const x=x0+k*(x1-x0),z=side>0?d1+.085+rand()*.173:d0-.089-rand()*.135;
    if(Math.abs(x-(side>0?-1.246:-1.93))<.49)continue;
    b.part(stone,i%3===1?0x414144:0x5c5348,x,r*.41,z,
      r*1.12,r*.55,r,[0,k*6,0]);
  }
  for(const [x,z,s] of [[-2.84,1.42,.423],[-.38,-1.02,.464]]){
    for(let i=0;i<58;i++){
      const d=rand()*.9,a=rand()*tau,r=s*(.115+.277*rand());
      b.part(stone,[0x4b4c4d,0x666364,0x706454,0x847463,0x867865][i%5],x+d*Math.sin(a)*s,.03+.25*(1-d),z+d*Math.cos(a)*s,r,r*.65,r,[rand(),a,rand()]);
    }
  }
  if(wide){
    // Spare underground service pipes, chocked on two sleepers.
    for(const x of [.59,2.56])b.box(0xaa8054,x,.053,-2.29,.128,.106,.87);
    for(const z of [-2.47,-2.17]){
      b.rod(0x1a77aa,[.14,.249,z],[2.94,.249,z],.144,20);
      for(const x of [.136,2.944])b.rod(0x122938,[x-.005,.25,z],[x+.005,.25,z],.123,20);
    }
  }
}

// Bake only the head of the existing passenger asset into the helmet frame.
// The source mesh, materials, idle clip and skeleton stay untouched.
function face(parent,asset){
  if(!asset?.scene)return false;
  const source=clone(asset.scene);
  const head=source.getObjectByName('Head');if(!head)return false;
  const idle=asset.animations?.find(a=>/idle/i.test(a.name));
  if(idle){const mixer=new T.AnimationMixer(source);mixer.clipAction(idle).play();mixer.update(0);}
  source.updateMatrixWorld(true);
  const base=head.getWorldPosition(V()),v=V();
  const scale=1.66/base.y;
  source.traverse(o=>{
    if(!o.isSkinnedMesh||!/body|ears|lips|low-poly|eyebrow/.test(o.material.name))return;
    const g=o.geometry,p=g.attributes.position;
    const xyz=[],idx=[],uv=[],indices=g.index?.array;
    o.skeleton.update();
    const cache=new Map();
    const sample=i=>{
      if(cache.has(i))return cache.get(i);
      o.getVertexPosition(i,v).applyMatrix4(o.matrixWorld).sub(base).multiplyScalar(scale);
      if(v.y<-.097||Math.abs(v.x)>.136){cache.set(i,-1);return -1;}
      // Tuck the cut edge of the donor neck completely inside the collar.
      if(v.y<-.069&&v.z<.057&&Math.abs(v.x)>.048){cache.set(i,-1);return -1;}
      if(v.y<-.056&&v.z<.057){
        const fade=Math.min(1,(-v.y-.056)/.04);
        v.x*=1-fade*.61;v.z+=(.009-v.z)*fade*.84;
      }
      const k=xyz.length/3;xyz.push(v.x,v.y,v.z);
      const t=g.attributes.uv;if(t)uv.push(t.getX(i),t.getY(i));
      cache.set(i,k);return k;
    };
    for(let j=0;j<(indices?.length??p.count);j+=3){
      const a=sample(indices?.[j]??j);if(a<0)continue;
      const b=sample(indices?.[j+1]??j+1),c=sample(indices?.[j+2]??j+2);
      if(b>=0&&c>=0)idx.push(a,b,c);
    }
    if(!idx.length)return;
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
    if(uv.length)geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.setIndex(idx);geo.computeVertexNormals();
    const m=o.material;
    const mat=new T.MeshLambertMaterial({color:m.color,map:m.map,side:T.DoubleSide,alphaTest:.42});
    parent.add(new T.Mesh(geo,mat));
  });
  return !!parent.children.length;
}

// Elliptical rings for garment seams and workwear, measured above the pelvis.
function tailor(b,c,rows){
  const n=20;
  const pt=([y,w,d,z=0],i)=>[w*Math.cos(i*tau/n),y,z+d*Math.sin(i*tau/n)];
  for(let i=0;i<n;i++)for(let j=1;j<rows.length;j++){
    const a=rows[j-1],d=rows[j];
    b.quad(c,pt(a,i),pt(d,i),pt(d,i+1),pt(a,i+1));
  }
}
// Short, helmet-fitting hair replaces the loose hair cards of the passenger.
// Blend the nape into the head; the side hairline follows the ear protectors.
function croppedHair(b,drill){
  const n=92,base=b.xyz.length/3;
  const root=color(drill?0x4f3120:0x34241d),edge=color(drill?0x956043:0x734836);
  const rings=[
    // height fraction, half-width, back, front, fade at the hairline
    [0,59,53,80,1],[.033,68,67,92,.93],[.10,75,76,99,.59],
    [.205,82,85,107,.27],[.36,87,94,114,.04],[.58,89,99,116,0],
    [.78,86,97,111,0],[1,76,86,105,0]
  ];
  const xyz=[],idx=[];
  for(let j=0;j<rings.length;j++){
    const [t,w,back,front,fade]=rings[j];
    for(let i=0;i<n;i++){
      const a=tau*i/n,c=Math.cos(a),s=Math.sin(a);
      const side=Math.max(0,Math.min(1,(.96-c)/.84));
      const temple=Math.max(0,Math.min(1,(-c-.25)/.55));
      const line=(drill?-32:-26)+50*side*side*(3-2*side)+56*temple+
        (drill?1.3:1.1)*Math.sin(4*a+.31)-1.5*Math.cos(5*a)+.62*Math.sin(17*a);
      const x=s*(w-(drill?0:3)),z=-c*(c>0?back:front);
      xyz.push(x*.001,(line+(111-line)*t)*.001,z*.001);
      const shade=root.clone().lerp(edge,fade).multiplyScalar(1+.146*Math.sin(37*a+.9*t)+.095*Math.sin(19*a-1.7*t)+.04*Math.sin(7*a+.1));
      b.rgb.push(shade.r,shade.g,shade.b);
      if(j){const k=j*n+i,q=j*n+(i+1)%n;idx.push(k-n,k,q,q,q-n,k-n);}
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));g.setIndex(idx);g.computeVertexNormals();
  b.xyz.push(...xyz);b.nor.push(...g.attributes.normal.array);
  for(const i of idx)b.idx.push(base+i);
  g.dispose();
}

function outfit(parent,asset,drill){
  const b=new Batch(),vest=drill?0xff6412:0xd2e824;
  const shirt=drill?navy:0x365363;
  b.oval(navy,0,.014,0,.172,.115,.126);
  b.oval(shirt,0,.329,0,.18,.198,.123);
  b.cone(0xb77d5f,0,.581,.022,.072,.063,.151,24,[.19,0,0]);
  // Sew the reflective strips directly into the vest. No offset belt
  // corners, floating zipper or intersecting stripe meshes at the hips.
  const band=0xe8ebde;
  const rows=[
    [-.008,.169,.12],[.004,.193,.147],[.018,.194,.149],
    [.083,.19,.148],[.125,.187,.145],[.194,.185,.142],[.236,.19,.145],
    [.331,.202,.154],[.448,.211,.137],[.503,.175,.103],[.53,.097,.083]
  ];
  const point=([y,w,d],a)=>[w*Math.cos(a),y,d*Math.sin(a)];
  for(let k=1;k<rows.length;k++){
    for(let i=0;i<40;i++){
      const a=i*tau/40,d=(i+1)*tau/40;
      const stripe=k===4||k===6||(k>=7&&[5,6,13,14,25,26,33,34].includes(i));
      const c=stripe?band:k===1?shirt:vest;
      b.quad(c,point(rows[k-1],a),point(rows[k],a),point(rows[k],d),point(rows[k-1],d));
    }
    const zip=([y,w,d],x)=>[x,y,d+.0015];
    b.quad(0x31404c,zip(rows[k-1],-.005),zip(rows[k-1],.005),zip(rows[k],.005),zip(rows[k],-.005));
  }
  tailor(b,shirt,[[.513,.11,.087],[.536,.101,.091,.004],[.554,.086,.079,.009],[.558,.067,.062,.013]]);
  b.mesh(parent);
  const neck=group(parent,0,.634,.04),cap=new Batch();
  if(!face(neck,asset)){
    cap.oval(0xbc8666,0,.01,0,.085,.125,.1);
    cap.oval(0xb07a56,0,.001,.094,.021,.02,.021);
  }
  croppedHair(cap,drill);
  const helmet=drill?yellow:white,shell=new T.SphereGeometry(1,36,18);
  cap.part(shell,helmet,0,.097,-.007,.116,.093,.133);
  cap.part(shell,helmet,0,.067,.015,.127,.014,.162);
  cap.part(shell,helmet,0,.133,-.01,.026,.063,.106);
  shell.dispose();
  cap.oval(black,0,.023,.086,.086,.03,.031);
  cap.oval(0x416173,0,.023,.095,.081,.024,.027);
  for(const s of [-1,1]){
    cap.oval(black,.093*s,.006,0,.029,.058,.039);
    cap.oval(drill?red:yellow,.103*s,.006,0,.024,.049,.033);
    cap.box(black,.093*s,.046,0,.017,.064,.025);
  }
  neck.name='head';
  cap.mesh(neck);
  return {neck,shirt};
}

function limb(root,c,length,r,lower,arm){
  const b=new Batch(),d=r*(lower ? .71:.94);
  const shin=lower&&!arm;
  b.cone(c,0,length*.5,0,r,shin ? .052:d,length,14);
  b.oval(c,0,0,0,r,r*.91,r);
  if(!shin)b.oval(c,0,length,0,d,d*.9,d);
  if(lower){
    const q=r*(arm ? .84:.863);
    b.cone(arm?0xf5a124:0xc3c8cc,0,length*(arm ? .76:.665),0,q,q*.97,.036);
    if(arm)b.cone(black,0,length*.926,0,d*1.12,d*1.12,.05);
  }
  return b.mesh(root);
}
// Outsole, upper and laces share one mesh per foot. Dimensions are in
// millimetres above the pavement; the rig pivots at the ankle, 107 mm up.
function workBoot(b,side,drill){
  const leather=drill?0xb9763c:0x95613f,trim=drill?0x87502d:0x684432;
  const sole=0x28292b,guard=0x393b3d,welt=0xd29952,lace=0xeac47a;
  const pt=(x,y,z)=>[side*x*.001,(y-107)*.001,z*.001];
  const n=28;
  // The toe box is wider than the heel and curves inwards at the tip.
  function ring(y,w,heel,toe,p=.72,foot=false){
    const pow=v=>Math.sign(v)*Math.pow(Math.abs(v),p);
    return Array.from({length:n},(_,i)=>{
      const a=tau*i/n,t=pow(Math.sin(a)),z=heel+(toe-heel)*(1+t)/2;
      const width=foot?w*(.89+.11*Math.tanh((z-58)/48)):w;
      return pt(width*pow(Math.cos(a))-(foot?5*t:0),y,z);
    });
  }
  function join(c,a,d){
    for(let i=0;i<n;i++){
      const j=(i+1)%n;
      if(side>0)b.quad(c,a[i],d[i],d[j],a[j]);
      else b.quad(c,a[j],d[j],d[i],a[i]);
    }
  }
  const tread=(y,w,h,t)=>ring(y,w,h,t,.66,true);
  const bottom=tread(9,70,-94,203),edge=tread(23,72,-96,206);
  join(sole,bottom,edge);
  join(sole,bottom,tread(9,0,40,40));
  join(guard,edge,tread(32,71,-96,205));
  join(welt,tread(32,71,-96,205),tread(36,71,-95,204));
  join(sole,tread(36,71,-95,204),tread(42,69,-93,203));
  for(const [z,width] of [[-74,38],[-49,49],[-23,52],[5,51],[64,59],[91,65],[118,66],[145,64],[171,55],[189,36]]){
    for(const s of [-1,1]){
      const [x,,d]=pt(s*width*.5,0,z);
      b.box(sole,x,-.100,d,width*.001,.014,.016,[0,s*side*.16,0]);
    }
  }
  const slope=side<0?1:.35; // rear ankle is more flexed during a stroke
  const back=-72+13*slope,front=87+23*slope;
  const rows=[
    tread(42,69,-93,203),tread(62,68,-91,201),tread(81,65,-88,193),
    ring(91,63,-87,174),ring(100,66,-84,134),ring(119,67,-80,104+6*slope),
    ring(143,71,back,front),ring(156,73,back-3,front+1),
    ring(172,72,back-1,front+3),ring(178,66,back+5,front-2),
    ring(175,48,back+20,front-21)
  ];
  for(let j=1;j<rows.length;j++){
    const a=rows[j-1],d=rows[j];
    for(let i=0;i<n;i++){
      const k=(i+1)%n,v=Math.sin(tau*(i+.5)/n);
      const c=j>=7?(j===7?guard:sole):j<=3&&v>.51?guard:v<-.54?trim:leather;
      if(side>0)b.quad(c,a[i],d[i],d[k],a[k]);
      else b.quad(c,a[k],d[k],d[i],a[i]);
    }
  }
  // Each crossing follows the slant of the tongue over the instep.
  const eye=(s,i)=>pt(s*33,101+i*13,[126,112+4*slope,100+13*slope,89+21*slope][i]);
  for(const s of [-1,1]){
    for(let i=0;i<4;i++){
      const p=eye(s,i);
      b.part(stone,0x643f2b,...p,.009,.009,.009);
      b.part(stone,0xf2ba68,p[0],p[1]+.003,p[2]+.006,.006,.006,.005);
      if(i<3){
        const q=eye(-s,i+1);
        const mid=pt(0,110+i*13,[142,126+6*slope,110+16*slope][i]+s*2);
        p[2]+=.009;q[2]+=.009;
        b.rod(lace,p,mid,.0034,6);b.rod(lace,mid,q,.0034,6);
      }
    }
  }
  const tongue=[[95,143],[108,128],[121,111+7*slope],[134,98+16*slope],[147,84+24*slope]];
  for(let i=1;i<tongue.length;i++){
    const [a,z]=tongue[i-1],[c,d]=tongue[i];
    b.quad(trim,pt(-26,a,z),pt(26,a,z),pt(26,c,d),pt(-26,c,d));
  }
  for(const s of [-1,1]){
    const seam=[pt(55*s,56,-61),pt(60*s,63,-18),pt(61*s,92,36),pt(49*s,109,73)];
    for(let k=1;k<seam.length;k++)b.rod(0xe3a968,seam[k-1],seam[k],.002,5);
  }
  const [,y,z]=pt(0,175,back);
  b.box(trim,0,y,z,.032,.042,.012,[.19,0,0]);
}

function joint(root,arm,shirt,sign,drill){
  const l=arm ? .314:.439,c=arm?shirt:navy;
  const upper=limb(root,c,l,arm ? .063:.093,false,arm);
  const lower=limb(root,c,l,arm ? .054:.08,true,arm);
  const b=new Batch();
  if(arm){
    b.oval(0x24262a,0,0,0,.059,.057,.065);
    b.oval(0xc78334,0,.025,-.005,.055,.036,.062);
    for(let i=-1;i<=2;i++)b.oval(0x343539,i*.021-.011,-.012,.038,.014,.037,.031);
    b.oval(0xcb9047,-sign*.053,.001,.011,.02,.025,.047);
  }else{
    workBoot(b,sign,drill);
  }
  const end=b.mesh(root);
  if(!arm)end.rotation.y=sign*.111;
  end.name=arm?'glove':'boot';
  // Equal length two-link joint, with the elbow/knee bending towards pole.
  const axis=V(),bend=V(),middle=V(),dir=V(),pole=arm?V(sign*.62,-.3,-1):V(sign*.16,0,1);
  return (from,to)=>{
    axis.subVectors(to,from);
    const d=axis.length();axis.normalize();
    bend.copy(pole).addScaledVector(axis,-pole.dot(axis)).normalize();
    middle.copy(from).lerp(to,.5).addScaledVector(bend,Math.sqrt(Math.max(0,l*l-d*d/4)));
    upper.position.copy(from);lower.position.copy(middle);end.position.copy(to);
    upper.quaternion.setFromUnitVectors(up,dir.subVectors(middle,from).normalize());
    lower.quaternion.setFromUnitVectors(up,dir.subVectors(to,middle).normalize());
    return d/(2*l);
  };
}

// Stone radii in mm, grouped by stroke and tooth, far edge first.
const gravelRows=[
  [17],[17,15],[20],[18,16],[15],
  [18,15],[17],[16,18],[14],[17,15],
  [19],[16,17],[15],[19,16],[16],
  [17,14],[15,17,13],[22,16],[15,18],[19],
  [18,14,15],[19,16],[19],[15,16,13],[17,15],
  [14,16],[17,16],[15,16,14],[17],[15,18]
];
// Position the rake and its load in the same ground frame. The teeth stand
// upright while the shaft pivots. Loose stones stack in contact.
// Solve from absolute time so pausing and skipping frames do not reset gravel.
function rakeMotion(model,tool,chips,chip){
  const yaw=-Math.PI-model.rotation.y,cs=Math.cos(yaw),sn=Math.sin(yaw);
  const bed=group(model,0,0,0,yaw),blade=group(bed),head=new Batch();
  blade.name='tines';
  head.box(steel,0,0,0,.217,.04,.027);
  for(let i=-2;i<=2;i++)head.box(0x697076,.043*i,-.049,0,.019,.069,.024);
  // The braces and pivot are fixed to the head. Only the shaft tilts.
  for(const sign of [-1,1]){
    head.rod(steel,[.084*sign,.012,0],[.024*sign,.054,-.026],.007);
    head.box(0x505b62,.024*sign,.029,-.009,.009,.06,.044,[-.42,0,0]);
  }
  head.rod(0x434a4f,[-.032,.042,-.023],[.032,.042,-.023],.011,10);
  head.mesh(blade);
  bed.add(chips);
  const axis=V(),centre=.298;
  const smooth=u=>u<=0?0:u>=1?1:u*u*(3-2*u);
  // Each strip gets one short pull followed later by a deeper pass.
  // All distances increase away from the worker. No return stroke pushes dirt.
  const passes=[
    // strip, start, finish, pull, recovery
    [0,.975,.803,1.04,.92],[-1,.982,.794,1.13,.98],[1,.979,.808,1.09,1.04],
    [1,1.175,.904,1.36,.99],[0,1.185,.899,1.31,.95],[-1,1.173,.886,1.39,1.22]
  ];
  const strokes=[],stones=[];
  let elapsed=0;
  for(let j=0;j<passes.length;j++){
    const [strip,start,end,pull,rest]=passes[j],cross=centre+strip*.215;
    const pass={cross,start,end,pull,rest,at:elapsed};
    strokes.push(pass);elapsed+=pull+rest;
    for(let line=0;line<5;line++){
      const row=gravelRows[5*j+line];
      let offset=.012;
      const slack=start-(j<3?end+.042:1.004)-.012-2*row.reduce((sum,r)=>sum+r,0)*.001;
      // Tine first contacts the far pebble. The next one joins when
      // their surfaces meet. Store final positions, including across skips.
      for(let k=0;k<row.length;k++){
        const r=row[k]*.001,i=stones.length;
        const x=cross+(line-2)*.043+.004*Math.sin(i*11);
        const gap=.006+(slack-.006)*(.08+.7*(.5+.5*Math.cos((i-k)*3.9))+.10*k);
        const startZ=start-offset-r-gap;
        stones.push({x,r,offset:offset+r,pass,startZ});
        offset+=2*r;
      }
    }
  }
  // Once the gravel is gathered, finish grading the cleared bed. Keep
  // these shorter strokes beyond the pile and pause to inspect the work.
  for(const [strip,start,end,pull,rest] of [
    [-.7,1.158,.963,1.65,1.37],[.19,1.112,.94,1.42,1.17],
    [.83,1.17,.971,1.53,1.39],[.26,1.162,.953,1.72,2.87]
  ]){
    strokes.push({cross:centre+strip*.215,start,end,pull,rest,at:elapsed});
    elapsed+=pull+rest;
  }
  // Do not loop the rake over an empty bed. Rest it on a clear patch
  // while the operator straightens, shifts weight and checks the trench.
  const park={cross:centre-.061,start:.954,end:.954,at:elapsed,pull:1,rest:1};
  strokes.push(park);
  const motion={phase:0,shift:0,inspect:0};
  const marks=new T.InstancedMesh(cube.clone(),new T.MeshLambertMaterial({color:0x795e43}),passes.length*5);
  marks.frustumCulled=false;marks.receiveShadow=true;
  marks.name='rakeTracks';bed.add(marks);
  let settled=false;
  return t=>{
    const time=Math.min(t,elapsed);
    let j=0;
    while(j+1<strokes.length&&time>=strokes[j+1].at)j++;
    const pass=strokes[j],next=strokes[j+1]||park;
    const local=time-pass.at,recovery=(local-pass.pull)/pass.rest;
    const f=smooth((recovery-.26)/.48);
    const lift=.138*smooth((recovery-.04)/.22)*smooth((.96-recovery)/.22);
    const s=pass.start+(pass.end-pass.start)*smooth(local/pass.pull)+(next.start-pass.end)*f;
    const cross=pass.cross+(next.cross-pass.cross)*f;
    const phase=(s-.724)/.461,shift=cross-centre;
    blade.position.set(cross,.106+lift,s);
    tool.position.set(cross*cs+s*sn,blade.position.y,s*cs-cross*sn);
    axis.set(.254+.211*phase,1.24,-.419-.47*phase).normalize();
    axis.x-=(shift>0 ? .64 : .75)*shift*cs;axis.z+=.75*shift*sn;
    const inspect=smooth((t-elapsed)/1.5);
    axis.x-=.057*inspect;axis.z-=.093*inspect;
    tool.quaternion.setFromUnitVectors(up,axis.normalize());
    motion.phase=phase;motion.shift=shift;motion.inspect=inspect;
    const done=j>=passes.length;
    if(done&&settled)return motion;
    settled=done;
    // Marks lengthen behind the tines only while they touch the bed.
    for(let k=0;k<passes.length;k++){
      const p=strokes[k],depth=(p.start-p.end)*smooth((time-p.at)/p.pull);
      for(let n=-2;n<=2;n++){
        const i=k*5+n+2,len=depth*(.93+.07*Math.sin(7*i));
        chip.position.set(p.cross+n*.043,.0226,p.start-depth+len*.5);
        chip.rotation.set(0,0,0);chip.scale.set(.005,.0003,len);
        chip.updateMatrix();marks.setMatrixAt(i,chip.matrix);
      }
    }
    marks.instanceMatrix.needsUpdate=true;
    for(let i=0;i<stones.length;i++){
      const {x,r,offset,pass:p,startZ}=stones[i];
      const stop=t<p.at?p.start:t>=p.at+p.pull?p.end:s;
      const z=Math.min(startZ,stop-offset);
      chip.position.set(x,.0225+r*.87,z);
      chip.rotation.set(i+29*(z-startZ),i*2.4,0);
      chip.scale.set(Math.min(.0195,r*1.17),r*.98,r);chip.updateMatrix();
      chips.setMatrixAt(i,chip.matrix);
    }
    chips.instanceMatrix.needsUpdate=true;
    return motion;
  };
}
// Soft ambient contact under the stationary soles, even in the shade.
// These are baked once for both feet, independent of the animated knees.
function footContact(root,limbs){
  const positions=[],colors=[],indices=[];
  for(const {foot,side} of limbs){
    const a=side*.111,c=Math.cos(a),s=Math.sin(a);
    for(const [r,opacity] of [[.01,.48],[.78,.36],[1,.18],[1.27,.055],[1.5,0]]){
      for(let i=0;i<20;i++){
        const p=i*tau/20,x=.072*r*Math.cos(p),z=.054+.155*r*Math.sin(p);
        const v=positions.length/3,u=i===19?v-19:v+1;
        positions.push(foot.x+c*x+s*z,.0004,foot.z-s*x+c*z);
        colors.push(.018,.013,.01,opacity);
        if(r>.01)indices.push(v-20,u-20,v,v,u-20,u);
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,4));g.setIndex(indices);
  root.add(new T.Mesh(g,new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,side:T.DoubleSide})));
}
function worker(root,asset,drill){
  const model=drill?group(root,-1.93,0,-.433,-.10):group(root,-1.246,0,1.79,-2.71);
  const torso=group(model),{neck,shirt}=outfit(torso,asset,drill);
  const limbs=[-1,1].map(s=>({
    arm:joint(model,true,shirt,s),leg:joint(model,false,shirt,s,drill),
    foot:V(s*.193,.107,s*(drill ? .094:.16)),side:s,
    shoulder:V(),hip:V(),hand:V()
  }));
  footContact(model,limbs);
  const tool=group(model),b=new Batch();
  if(drill){
    b.cone(steel,0,.113,0,.014,.027,.33);
    b.rod(black,[-.168,.61,0],[0,.61,0],.033);
    b.cone(black,0,.277,0,.068,.061,.105);
    b.cone(0x60666b,0,.421,0,.067,.09,.224);
    b.cone(orange,0,.647,0,.108,.117,.298);
    b.box(orange,0,.657,-.05,.18,.248,.199);
    for(let i=0;i<4;i++)b.cone(black,0,.538+i*.03,0,.112,.114,.014);
    b.cone(black,0,.828,0,.117,.092,.093);
    b.rod(black,[-.301,.893,0],[.301,.893,0],.029,12);
    b.box(orange,0,.879,0,.193,.073,.153);
    for(let s of [-1,1])b.rod(steel,[s*.08,.797,0],[s*.156,.89,0],.016);
  }else{
    b.cone(0xc99153,0,.78,0,.021,.021,1.56);
    b.cone(black,0,1.462,0,.025,.025,.202);
    b.cone(0x49545c,0,.052,0,.024,.023,.109);
  }
  tool.name=drill?'breaker':'rake';
  b.mesh(tool);
  // A single instanced batch of chips per tool. The breaker flicks
  // chips during impacts; loose gravel follows the teeth on the pull.
  const chips=new T.InstancedMesh(stone.clone(),new T.MeshLambertMaterial(),drill?15:gravelRows.flat().length);
  const chip=new T.Object3D();
  chips.frustumCulled=false;
  chips.instanceMatrix.setUsage(T.DynamicDrawUsage);
  for(let i=0;i<chips.count;i++)chips.setColorAt(i,color((drill?[0x4e4c4a,0x686968,0x8d8475]:[0xba986d,0x675344,0xdaaf77])[i%3]));
  chips.name=drill?'fragments':'gravel';
  if(drill)model.add(chips);
  const rake=drill?null:rakeMotion(model,tool,chips,chip);
  const pose=t=>{
    const beat=Math.sin(t*3.3+.24*Math.sin(t*1.7));
    const motion=rake?.(t),phase=motion?.phase??0,shift=motion?.shift??0;
    const inspect=motion?.inspect??0;
    const load=drill ? .45+.38*beat:phase-.23*inspect;
    const lean=drill ? .33+load*.126:.375+.266*load-inspect*(.185+.017*Math.sin(1.7*t));
    torso.position.set(drill ? .018*beat:.039*(phase-.5)+.20*shift+.016*inspect*Math.sin(t*.93),.923-.064*load,-.034-.055*load);
    torso.rotation.set(lean,drill ? .04*beat:.142*(phase-.34)+.13*shift,drill ? 0:.065*(1+phase)+.165*Math.max(0,shift),'YXZ');
    neck.rotation.set(.32+.066*Math.sin(t*3)-.11*inspect,.115*Math.sin(t*1.5)-(drill?0:.14)+.82*shift+inspect*(.28*Math.cos(t*.81)-.16),0);
    if(drill){
      // Launch fragments on the downstroke. A short ballistic hop
      // finishes even if the operator releases pressure meanwhile.
      const hz=10,impact=Math.floor(t*hz),active=i=>Math.sin(i*2.16/hz)>-.68;
      tool.position.set(.007*beat,.053+(active(impact) ? -.006*Math.cos(tau*hz*t):.006),.47);
      tool.rotation.x=.069+.069*load;
      for(let i=0;i<chips.count;i++){
        const pulse=impact-((impact+3-i%3)%3),age=t-pulse/hz;
        const duration=.205+.015*(i%5),f=Math.min(1,age/duration);
        const a=i*2.4+pulse*.86,r=.017+f*(.075+.03*(i%5));
        const size=active(pulse)?(.01+.0023*(i%4))*Math.min(1,6*(1-f)):0;
        chip.position.set(.007*beat+r*Math.cos(a),.047+4.905*age*Math.max(0,duration-age),.47+r*Math.sin(a));
        chip.rotation.set(a,7*f,3*f);chip.scale.set(size*1.4,size,size);
        chip.updateMatrix();chips.setMatrixAt(i,chip.matrix);
      }
    }
    if(drill)chips.instanceMatrix.needsUpdate=true;
    let reach=0;
    for(const {arm,leg,foot,side:s,shoulder,hip,hand} of limbs){
      hip.set(s*.098,0,0).add(torso.position);
      shoulder.set(s*.186,.459,0).applyQuaternion(torso.quaternion).add(torso.position);
      if(drill)hand.set(s*.224,.893,0);
      else hand.set(0,s>0?1.285:1.046,0);
      hand.applyQuaternion(tool.quaternion).add(tool.position);
      reach=Math.max(reach,leg(hip,foot),arm(shoulder,hand));
    }
    return reach;
  };
  pose(0);
  return pose;
}

// A single reusable scene per city. Toggling ambient cars never hides roadworks.
export class WorkZone extends T.Group{
  constructor(people){
    super();this.name='roadworks';this.people=people;this.visible=false;this.count=0;this.t=0;this.focus=V();
  }
  place(site){
    if(site!==this.site){
      this.site=site;this.t=0;this.lastPose=undefined;this.lightTime=0;
      if(site&&this.h===Math.min(5.4,site.half))for(const pose of this.poses)pose(0);
    }
    this.visible=!!site;this.count=site?1:0;
    if(!site)return;
    this.position.set(site.x,0,-site.y);
    this.rotation.y=Math.atan2(site.uy,site.ux);
    const h=Math.min(5.4,site.half);
    if(this.h===h)return;
    this.h=h;this.lastPose=undefined;
    if(this.children.length){
      this.traverse(o=>{if(!o.isMesh)return;if(o.isInstancedMesh)o.dispose();o.geometry.dispose();if(o.material!==matte)o.material.dispose();});
      this.clear();
    }
    const wide=h>=3.18,b=new Batch(),lamps=new Batch();
    gates(b,lamps,h);cut(b,wide);
    if(wide)excavator(this);
    b.mesh(this);
    this.lights=lamps.mesh(this,reflect.clone());
    this.team=group(this);
    const pick=n=>this.people?.find(o=>o?.userData?.file==='people/person_'+n);
    this.poses=[worker(this.team,pick(0),true),worker(this.team,pick(2),false)];
  }
  tick(sim,camera,dt){
    if(!this.visible)return;
    const step=sim.speed>0?Math.min(.08,dt):0;
    this.lightTime+=step;
    this.lights.material.color.setScalar(.73+.76*Math.pow(.5+.5*Math.sin(5*this.lightTime),4));
    const distance=camera.position.distanceToSquared(this.position);
    this.team.visible=distance<125*125;
    if(!this.team.visible)return;
    // Preserve work already done when the view changes. Do not spend
    // the initial gathering passes while the crew is off screen.
    if(camera.isPerspectiveCamera){
      const p=this.focus.copy(this.position);p.y+=.95;
      p.applyMatrix4(camera.matrixWorldInverse);
      if(p.z>2.5)return;
      p.applyMatrix4(camera.projectionMatrix);
      const border=1+5/Math.max(1,Math.sqrt(distance));
      if(Math.abs(p.x)>border||Math.abs(p.y)>border)return;
    }
    this.t+=step;
    if(this.lastPose===this.t)return;
    if(distance>32*32&&this.t-this.lastPose<.065)return;
    this.lastPose=this.t;
    for(const pose of this.poses)pose(this.t);
  }
}
