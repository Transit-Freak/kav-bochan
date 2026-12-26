// Local car routes use three- and four-arm junctions. Signals require two crossing roads.
// Private vehicles are local scenery. Only the clock-based lights affect buses.
import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Polyline, offsetRight, speedProfile } from './graph.js';

const phase = (t,j,axis) => {
  const sec=(t+j.offset+axis*25)%50;
  return sec<19 ? 2 : sec<22 ? 1 : 0;
};
const sq=(x,y)=>x*x+y*y;
function junctions(g) {
  const list=[];
  for(const degree of [4,3])for(let i=0;i<g.N;i++){
    if(g.out[i].length!==degree) continue;
    const [x,y]=g.xy(i);
    if(g.inRing(x,y,10)||list.some(j=>sq(x-j.x,y-j.y)<75**2)) continue;
    const arms=[];
    for(const [other,len,e] of g.out[i]){
      if(len<8||!g.out[other].some(a=>a[0]===i)||g.lane[e]<1.2) break;
      const [X,Y]=g.xy(other),u=(X-x)/len,v=(Y-y)/len;
      arms.push({other,u,v,a:Math.atan2(v,u)});
    }
    arms.sort((a,b)=>a.a-b.a);
    if(arms.length!==g.out[i].length)continue;
    for(const a of arms) {
      a.opposite=arms.findIndex(b=>a.u*b.u+a.v*b.v<-.9);
    }
    const main=arms.find(a=>a.opposite!==-1);
    if(!main)continue;
    for(const a of arms) a.axis=Math.abs(a.u*main.u+a.v*main.v)>.88?0:1;
    if(arms.filter(a=>a.axis===0).length!==2||
       arms.some(a=>a.axis===1&&Math.abs(a.u*main.u+a.v*main.v)>.44)||
       (arms.length===4&&arms.some(a=>a.opposite===-1)))continue;
    if(arms.length===3&&arms.some(a=>g.len(i,a.other)<15))continue;
    // Traffic sources may include T junctions. Only a full intersection
    // with a continuous major road can request a signal.
    const net=g.walkNet();
    for(const a of arms){
      const X=x+a.u*6,Y=y+a.v*6;
      a.width=net.half(X,Y,a.u,a.v);
      a.kind=net.kind(X,Y,a.u,a.v);
      a.post=null;
      for(let s=7;s<=13&&!a.post;s+=.5){
        if(s>g.len(i,a.other)-.4)break;
        const d=a.width+.52,X=x+a.u*s-a.v*d,Y=y+a.v*s+a.u*d;
        if(!net.road(X,Y,.18))a.post=[X,Y];
      }
    }
    const signal=arms.length===4&&net.nb[i].length===4&&
      arms.every(a=>a.kind>0&&a.width>=2.7&&a.post&&a.opposite>=0)&&
      arms.some(a=>a.kind>=2&&arms[a.opposite].kind>=2)&&
      !list.some(j=>j.signal&&sq(j.x-x,j.y-y)<130**2);
    list.push({x,y,arms,id:i,offset:i%50,signal});
  }
  return list;
}

// Follow the straightest legal continuation on both sides of a crossing.
function path(g,j,k) {
  function trace(a,reverse){
    const pts=[g.xy(a.other)],visited=new Set([j.id,a.other]);
    let cur=a.other,u=a.u,v=a.v;
    for(let n=0;n<65;n++){
      const [x,y]=g.xy(cur);
      if(sq(x-j.x,y-j.y)>335**2)break;
      let best=-.16,next;
      for(const [to,len,e] of g.out[cur]){
        if(visited.has(to)||len<.1||g.lane[e]<1.2)continue;
        if(reverse&&!g.out[to].some(b=>b[0]===cur&&g.lane[b[2]]>=1.2))continue;
        const [X,Y]=g.xy(to),dx=(X-x)/len,dy=(Y-y)/len,score=u*dx+v*dy;
        if(score>best){
          const net=g.walkNet();
          if(net.kind((x+X)/2,(y+Y)/2,dx,dy)<1)continue;
          if(!net.road((x+X)/2,(y+Y)/2,-2.45))continue;
          best=score;next={to,dx,dy};
        }
      }
      if(!next)break;
      cur=next.to;visited.add(cur);u=next.dx;v=next.dy;pts.push(g.xy(cur));
    }
    pts.nodes=[...visited];
    return pts;
  }
  const arm=j.arms[k];
  if(arm.opposite<0)return null;
  const a=trace(arm,true).reverse(),b=trace(j.arms[arm.opposite],false);
  const p=new Polyline(offsetRight([...a,[j.x,j.y],...b],1.68));
  const stop=p.project(j.x,j.y)-9;
  if(stop<42||p.length-stop<50)return null;
  const net=g.walkNet();
  for(let s=0;s<p.length;s+=2)if(!net.road(...p.at(s),-.89))return null;
  const nodes=[...a.nodes.slice(1).reverse(),...b.nodes];
  const edge=(u,v)=>g.out[u].find(q=>q[0]===v)?.[2];
  return {p,stop,j,from:edge(nodes[0],nodes[1]),to:edge(nodes.at(-2),nodes.at(-1)),axis:arm.axis,speed:speedProfile(p,[],10.5,2,2.6)};
}

// Metres. X points forward, Z is the axle. Build once per silhouette.
// Painted panels, fixed trim and the stop lamps have independent instance
// colours, so a change of paint or brake state never rebuilds geometry.
function carGeometry(estate) {
  const paint = [], trim = [], lamps = [], farTrim = [];
  const rubber = 0x171b20, chrome = 0xb2bcc5, glass = 0x334e60;
  function part(g, color, dest = color == null ? paint : trim) {
    const geo = g.index ? g.toNonIndexed() : g;
    if (color != null) {
      const c = new T.Color(color), a = new Float32Array(geo.attributes.position.count * 3);
      const sky = color === glass ? new T.Color(0x93adb9) : null;
      const low = new T.Color(0x162736), mix = new T.Color();
      for (let i = 0; i < a.length; i += 3) {
        if (sky) {
          const t = T.MathUtils.smoothstep(geo.attributes.position.getY(i/3), belt-.04, roof);
          mix.lerpColors(low, sky, .04+.56*t).toArray(a, i);
        } else c.toArray(a, i);
      }
      geo.setAttribute('color', new T.BufferAttribute(a, 3));
    }
    geo.deleteAttribute('uv');
    dest.push(geo);
  }
  const box = (x,y,z,l,h,w,col,tilt=0) =>
    part(new T.BoxGeometry(l,h,w).rotateZ(tilt).translate(x,y,z),col);
  // A section has a tucked sill, shoulder and gently crowned top.
  function loft(sections, color) {
    const positions = [], index = [];
    for (const [x,base,top,w,t] of sections) {
      const i = positions.length/3;
      for (const [y,z] of [[base,.95*w],[base+.06,w],[top-.06,t+.044],[top,t],[top+.016,0],
        [top,-t],[top-.06,-t-.044],[base+.06,-w],[base,-.95*w]]) positions.push(x,y,z);
      if (i) for (let j=0; j<9; j++) {
        const a=i+j, b=i+(j+1)%9;
        index.push(a-9,a,b, a-9,b,b-9);
      }
    }
    const end=positions.length/3-9;
    for (let j=1;j<8;j++) index.push(0,j,j+1,end,end+j+1,end+j);
    const g = new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    g.setIndex(index);
    g.computeVertexNormals();
    part(g,color);
  }
  const belt=estate ? .997 : .918, roof=estate ? 1.565 : 1.397;
  const back=estate ? -1.91 : -1.54, pillar=estate ? -1.48 : -.92;
  loft([[-2.11,.356,belt-.09,.737,.684],[-1.92,.242,belt-.01,.892,.79],
    [-1.26,.219,belt+.022,.895,.822],[.96,.219,belt,.897,.814],
    [1.76,.236,belt-.063,.889,.786],[2.11,.31,belt-.165,.736,.69]]);
  loft([[back,.81,belt+.02,.815,.765],[pillar,.82,roof-.021,.816,.642],
    [-.34,.82,roof,.821,.669],[.405,.82,roof-.023,.815,.652],
    [1.152,.82,belt-.025,.785,.736]],glass);
  // Reuse the glazing, body and active brake lights at long range.
  const windows=trim.shift();
  farTrim.push(windows);
  // Cab silhouettes are part of the near trim batch. The far version
  // keeps the old opaque glazing and no occupants.
  const seat=0x29313a,cloth=estate?0x576777:0x4b6276;
  const headY=roof-.193;
  for(const side of [-1,1]){
    box(-.145,belt+.033,side*.355,.1,.444,.417,seat,.11);
    box(-.181,headY,side*.355,.125,.157,.228,seat);
  }
  const oval=(x,y,z,a,b,c,color)=>part(new T.SphereGeometry(1,9,6).scale(a,b,c).translate(x,y,z),color);
  const skin=estate?0xab7558:0xd3a387;
  oval(.047,headY-.243,-.356,.147,.192,.212,cloth);
  oval(.10,headY,-.356,.103,.131,.091,skin);
  oval(.078,headY+.05,-.356,.109,.095,.097,0x322822);
  box(.515,belt-.008,0,.18,.17,1.28,seat);
  part(new T.TorusGeometry(.151,.017,5,14).rotateY(1.2).translate(.421,belt+.04,-.356),rubber);
  for(const side of [-1,1]){
    box(.256,belt+.026,-.356+side*.155,.29,.083,.079,cloth,-.07);
    oval(.407,belt+.048,-.356+side*.143,.05,.047,.042,skin);
  }
  loft([[pillar-.068,roof-.121,roof-.007,.651,.601],
    [-.39,roof-.107,roof+.029,.69,.631],[.43,roof-.127,roof-.01,.654,.604]]);
  // A pillar traces the glass edge in all three dimensions.
  function post(a,b,l,w,col) {
    const from=new T.Vector3(...a), to=new T.Vector3(...b);
    const axis=to.clone().sub(from);
    const g=new T.BoxGeometry(l,axis.length(),w);
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize()));
    part(g.translate(...from.lerp(to,.5).toArray()),col);
  }
  // Continuous ribbons follow the nose and the quarter panels. Each
  // section supplies the two ends of a shared seam, including at the bend.
  function lens(side,front) {
    const sign=front?1:-1;
    const line=front
      ? [[2.116,.354,0,.058],[2.119,.63,.009,.072],[2.116,.729,.016,.063],
         [2.091,.751,.02,.056],[1.966,.802,.047,.046],[1.858,.848,.07,.014]]
      : [[2.118,.355,0,.068],[2.118,.664,.001,.078],[2.116,.73,.005,.072],
         [2.096,.761,.006,.068],[1.992,.849,.016,.063],[1.906,.898,.021,.041]];
    const y=belt-(front ? .289 : .214);
    const band=(lo,hi,off,color,brake=false)=>{
      const pos=[],idx=[];
      for(let i=0;i<line.length;i++){
        const [x,z,dy,h]=line[i], t=Math.min(1,Math.max(0,(i-1)*.38));
        for(const f of [lo,hi])pos.push(sign*(x+off*(1-t)),y+dy+f*h,side*(z+off*t));
        const j=i*2;
        if(i)idx.push(j-2,j-1,j,j,j-1,j+1);
      }
      if(side*sign<0)idx.reverse();
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
      g.setIndex(idx);
      g.computeVertexNormals();
      part(g,color,brake?lamps:trim);
    };
    band(-1,1,0,front?0x222932:0x550d17);
    if(front) {
      band(-.73,.78,.003,0x70869a);
      band(-.22,.64,.005,0xf9f4e5);
      farTrim.push(trim.at(-1));
      band(-.67,-.42,.007,0xc0eaff);
    } else {
      farTrim.push(trim.at(-1));
      band(-.07,.71,.004,null,true);
      band(-.67,-.38,.005,0xf5ae5d);
    }
  }
  // Simple seven-segment glyphs for the nearest plates, batched with the
  // other fixed details. Both ends of a vehicle use the same number.
  function plate(sign,h) {
    box(2.14*sign,h,0,.033,.137,.52,0x191d21);
    box(2.158*sign,h,0,.009,.119,.497,0xffbd24);
    const dash=(u,v,w,H,col)=>part(new T.PlaneGeometry(w,H)
      .rotateY(sign*Math.PI/2).translate(2.164*sign,h+v,-sign*u),col);
    dash(-.225,0,.04,.11,0x2054aa);
    const digits=estate?'5372846':'2736485';
    for(let k=0;k<7;k++){
      const mask=[63,6,91,79,102,109,125,7,127,111][digits[k]];
      const x=(k-3)*.055+.02+(k<2?-.015:k>4?.015:0);
      for(let i=0;i<7;i++)if(mask&(1<<i)){
        const a=[0,1,1,0,-1,-1,0][i],b=[2,1,-1,-2,-1,1,0][i];
        dash(x+a*.014,b*.018,a ? .008 : .033,a ? .035 : .008,0x26221e);
      }
    }
    for(const x of [-.07,.11])dash(x,0,.013,.007,0x26221e);
  }
  for (const side of [-1,1]) {
    const bar=(x1,y1,z1,x2,y2,z2,l,w,col) => post([x1,y1,z1*side],[x2,y2,z2*side],l,w,col);
    bar(1.14,belt-.037,.789,.408,roof-.052,.675,.073,.068);
    bar(back+.02,belt-.043,.779,pillar+.02,roof-.064,.658,.161,.091);
    bar(-.252,belt-.023,.823,-.283,roof-.045,.703,.097,.043,rubber);
    if (estate) {
      bar(-1.111,belt,.799,-1.105,roof-.061,.69,.061,.042,rubber);
      box(-.526,roof+.057,.52*side,1.588,.04,.052,0x404752);
      for (const x of [-1.249,.182]) box(x,roof+.009,.52*side,.194,.086,.049,rubber);
    }
    bar(back+.025,belt,.82,1.066,belt-.021,.824,.019,.024,chrome);
    bar(pillar,roof-.052,.67,.397,roof-.054,.68,.06,.042);
    // Recessed door seams and wraparound lamp lenses.
    for (const x of [-.252,.856]) bar(x,.28,.901,x,belt-.061,.868,.009,.019,0x303b49);
    lens(side,true);
    lens(side,false);
    box(1.007,belt-.166,.891*side,.09,.027,.021,0xffb337);
    for (const x of [-.999,-.108]) box(x,belt-.123,.895*side,.169,.035,.026,chrome);
    bar(.823,belt-.014,.795,.755,belt+.066,.967,.072,.046,rubber);
    part(new T.SphereGeometry(1,8,5).scale(.093,.063,.105).translate(.757,belt+.082,.983*side));
    box(.713,belt+.075,.983*side,.032,.093,.162,rubber);
    box(.69,belt+.077,.983*side,.017,.07,.136,0x94abba);
    box(0,.251,.887*side,2.001,.078,.036,estate?rubber:0x525863);
    for (const x of [-1.318,1.307]) {
      part(new T.RingGeometry(.32,.346,16,1,0,Math.PI)
        .rotateY(side>0?0:Math.PI).translate(x,.32,.904*side),0x272e34);
      part(new T.CylinderGeometry(.32,.32,.245,16).rotateX(Math.PI/2).translate(x,.32,.804*side),rubber);
      part(new T.CylinderGeometry(.32,.32,.245,8).rotateX(Math.PI/2).translate(x,.32,.804*side),rubber,farTrim);
      const rim=(g,z,col)=>part(g.rotateY(side>0?0:Math.PI).translate(x,.32,z*side),col);
      rim(new T.CircleGeometry(.211,16),.931,chrome);
      rim(new T.CircleGeometry(.171,12),.935,0x394250);
      for (let i=0;i<5;i++) rim(new T.PlaneGeometry(.033,.182).translate(.009,.096,0)
        .rotateZ(i*Math.PI*.4),.938,chrome);
      rim(new T.CircleGeometry(.059,8),.941,0x768291);
    }
    box(2.12,.418,.546*side,.026,.078,.212,rubber);
    box(2.135,.418,.54*side,.01,.024,.145,0xc0ccd2);
    // A painted shoulder and a narrow sill highlight.
    bar(-1.69,belt-.068,.873,1.48,belt-.102,.873,.012,.014,0x74808a);
  }
  box(2.117,belt-.299,0,.019,.137,.73,rubber);
  for(const offset of [-.035,0,.035])box(2.129,belt-.299+offset,0,.009,.011,.706,0x52616b);
  box(2.128,belt-.23,0,.012,.012,.726,chrome);
  box(2.119,.428,0,.026,.17,.812,0x222a30);
  box(-2.117,.407,0,.026,.084,1.338,0x272e34);
  box(-2.115,belt-.146,0,.013,.017,.71,chrome);
  plate(1,.446);
  plate(-1,.567);
  return [...[paint,trim,lamps,farTrim].map(parts=>mergeGeometries(parts)),windows];
}

// Activity is local scenery. Changing time of day never edits bus paths.
export function peakTraffic(seconds){
  const hour=(seconds/3600)%24;
  const wave=(centre,width)=>Math.max(0,1-Math.abs(hour-centre)/width);
  return Math.max(wave(8,1.75),wave(17,2.25));
}

export class Traffic {
  constructor(scene,graph,touch=false) {
    this.enabled=true;
    this.graph=graph;
    this.nodes=junctions(graph);
    this.grid=new Map();
    for(const j of this.nodes){
      if(!j.signal)continue;
      const k=Math.floor(j.x/80)+','+Math.floor(j.y/80);
      if(!this.grid.has(k)) this.grid.set(k,[]);
      this.grid.get(k).push(j);
    }
    this.cache=new WeakMap();
    this.max=touch?5:9;this.touch=touch;this.acc=0;
    this.active=[];
    this.group=new T.Group(); this.group.name='street-traffic'; scene.add(this.group);
    const batch=(geometry,n,unlit=false)=>{
      const m=new T.InstancedMesh(geometry,unlit?new T.MeshBasicMaterial():new T.MeshLambertMaterial(),n);
      m.frustumCulled=false;m.count=0;m.instanceMatrix.setUsage(T.DynamicDrawUsage);
      m.setColorAt(0,new T.Color());m.instanceColor.setUsage(T.DynamicDrawUsage);
      this.group.add(m);return m;
    };
    this.capacity=touch?3:4;
    const n=this.max*4*this.capacity;
    this.models=[false,true].map(estate=>{
      const [panels,trim,lamps,farTrim,windows]=carGeometry(estate);
      const fixed=batch(trim,n), distant=batch(farTrim,n);
      fixed.material.vertexColors=distant.material.vertexColors=true;
      const glass=batch(windows,n);
      Object.assign(glass.material,{vertexColors:true,transparent:true,opacity:.55,depthWrite:false});
      return [batch(panels,n),fixed,batch(lamps,n,true),distant,glass];
    });
    this.carBatches=this.models.flat();
    this.signals=this.nodes.filter(j=>j.signal);
    const count=Math.max(1,this.signals.length)*12;
    this.bulbs=batch(new T.SphereGeometry(1,8,5),count);
    this.posts=batch(new T.BoxGeometry(),count);
    this.colors=new Map();
    this.timer=1;this.last=undefined;
    this.markers=batch(new T.BoxGeometry(),this.max*4*18,true);
    // A physical closure stays visible with ambient traffic disabled.
    scene.add(this.markers);
    this.beacons=batch(new T.BoxGeometry(),n*3,true);
    this.placeSignals();
  }
  // Find all approaches once per polyline (including repeat visits on loop lines).
  gates(poly) {
    if(this.cache.has(poly))return this.cache.get(poly);
    const gates=[];
    for(let i=1;i<poly.pts.length;i++){
        const [x,y]=poly.pts[i-1],[X,Y]=poly.pts[i],len=poly.cum[i]-poly.cum[i-1];
        if(len<.05)continue;
        for(let ix=Math.floor((Math.min(x,X)-4)/80);ix<=Math.floor((Math.max(x,X)+4)/80);ix++)
        for(let iy=Math.floor((Math.min(y,Y)-4)/80);iy<=Math.floor((Math.max(y,Y)+4)/80);iy++)
        for(const j of this.grid.get(ix+','+iy)||[]){
        if(j.x<Math.min(x,X)-4||j.x>Math.max(x,X)+4||j.y<Math.min(y,Y)-4||j.y>Math.max(y,Y)+4)continue;
        const u=(X-x)/len,v=(Y-y)/len,proj=(j.x-x)*u+(j.y-y)*v;
        if(proj< -3||proj>len+3||Math.abs((j.x-x)*v-(j.y-y)*u)>3.9)continue;
        const s=poly.cum[i-1]+proj-9;
        if(s<1||gates.some(g=>g.j===j&&Math.abs(s-g.s)<20))continue;
        const [ax,ay]=poly.at(s);
        let axis=0,best=-Infinity;
        j.arms.forEach((a,k)=>{const d=a.u*(ax-j.x)+a.v*(ay-j.y);if(d>best){best=d;axis=a.axis;}});
        gates.push({s,j,axis});
      }
    }
    gates.sort((a,b)=>a.s-b.s);this.cache.set(poly,gates);return gates;
  }
  gap(poly,s,time){
    if(!this.enabled)return Infinity;
    for(const g of this.gates(poly)){
      if(g.s<s-.01)continue;
      if(g.s>s+70)break;
      if(phase(time,g.j,g.axis)!==2)return Math.max(0,g.s-s);
    }
    return Infinity;
  }
  part(mesh,x,h,y,w,H,d,a,color){
    // Write directly to the instance buffer: all vehicles rotate only about Y.
    const i=mesh.count++,m=mesh.instanceMatrix.array,k=i*16;
    if(a!==this.angle){this.angle=a;this.cos=Math.cos(a);this.sin=Math.sin(a);}
    m[k]=w*this.cos;m[k+2]=-w*this.sin;m[k+5]=H;
    m[k+8]=d*this.sin;m[k+10]=d*this.cos;
    m[k+12]=x;m[k+13]=h;m[k+14]=-y;
    const colors=this.colors;
    if(!colors.has(color))colors.set(color,new T.Color(color));
    mesh.setColorAt(i,colors.get(color));
  }
  select(focus) {
    const distance=j=>sq(j.x-focus.x,j.y+focus.z);
    // Keep the owner of a visible vehicle active when a different
    // junction becomes nearer to the moving camera.
    const keep=new Set(this.active.filter(j=>j.routes?.some(r=>r.cars?.some(c=>sq(c.x-focus.x,c.y+focus.z)<92**2))));
    const list=this.nodes.filter(j=>keep.has(j)||distance(j)<320**2)
      .sort((a,b)=>Number(keep.has(b))-Number(keep.has(a))||distance(a)-distance(b)).slice(0,this.max);
    if(list.length===this.active.length&&list.every((j,i)=>this.active[i]===j)) return false;
    for(const j of this.active)if(!list.includes(j))for(const r of j.routes)r.cars=undefined;
    this.active=list;
    for(const j of list)j.routes??=j.arms.map((a,k)=>path(this.graph,j,k)).filter(Boolean);
    return true;
  }
  // Visual lights and bus stop lines must stay in sync even if all vehicle
  // slots belong to other intersections.
  placeSignals(){
    this.posts.count=0;
    for(const j of this.signals){
      for(const a of j.arms){
        const [x,y]=a.post;
        this.part(this.posts,x,1.96,y,.12,3.92,.12,a.a,0x535963);
        this.part(this.posts,x,3.52,y,.35,1.48,.61,a.a,0x172129);
        this.part(this.posts,x,4.28,y,.62,.075,.68,a.a,0x27333d);
      }
    }
    if(this.posts.count)this.flush(this.posts);
  }
  drawCar(c,brake,far=false){
    const {x,y,u,v}=c, a=Math.atan2(v,u);
    const [body,trim,rear,distant,glass]=this.models[c.style ?? 0];
    if(!far)this.part(glass,x,0,y,1,1,1,a,0xffffff);
    this.part(body,x,0,y,1,1,1,a,c.color);
    this.part(far?distant:trim,x,0,y,1,1,1,a,0xffffff);
    this.part(rear,x,0,y,1,1,1,a,brake?0xff2416:0xa8202d);
  }
  occupiedSite(site){
    return this.active.some(j=>j.routes.some(r=>r.cars?.some(c=>sq(c.x-site.x,c.y-site.y)<15**2)));
  }
  closeRoad(site){
    this.site=site;this.last=undefined;
    const m=this.markers;m.count=0;
    if(!site)return;
    const {x,y,ux,uy,half}=site,a=Math.atan2(uy,ux);
    const part=(s,d,h,w,H,D,color)=>this.part(m,x+ux*s-uy*d,h,y+uy*s+ux*d,w,H,D,a,color);
    const width=Math.min(8,2*half-.6);
    for(const sign of [-1,1]){
      for(const side of [-1,1]){
        const d=side*width*.4;
        part(3*sign,d,.075,.66,.15,.46,0x292c30);
        part(3*sign,d,.55,.1,1,.1,0x717678);
        part(3*sign,d,1.12,.18,.22,.18,0xffbc14);
      }
      for(let i=0;i<11;i++)part(3*sign,width*(i-5)/11,.79,.16,.31,width/11,i%2?0xffffff:0xe4361f);
      for(const d of [-.32,0,.32]){
        part(4.5*sign,d*width,.05,.38,.1,.38,0x353436);
        part(4.5*sign,d*width,.28,.19,.44,.19,0xfb680a);
        part(4.5*sign,d*width,.36,.20,.085,.20,0xffffff);
      }
    }
    this.flush(m);
  }
  // Do not despawn cars already on the approach. Stop them before the
  // barricade. New arrivals can use a legal bypass when the road is empty.
  workRoute(r){
    const site=this.site;
    if(r.site===site&&r.blockAt!=null)return;
    // Let existing cars finish on their current path. Suppress new arrivals
    // until the last car clears it, checking any new barrier in the meantime.
    const clearing=r.normal&&r.cars?.length;
    if(r.normal&&!clearing){
      Object.assign(r,r.normal);r.normal=null;
      r.crossId=null;r.yieldAt=Infinity;
    }
    r.blockAt=Infinity;
    if(!site){if(!clearing)r.site=site;return;}
    const touches=p=>{
      const s=p.project(site.x,site.y),[x,y]=p.at(s);
      return sq(x-site.x,y-site.y)<(site.half+2.6)**2?s:Infinity;
    };
    const s=touches(r.p);
    if(!Number.isFinite(s)){if(!clearing)r.site=site;return;}
    r.blockAt=Math.max(0,s-9);
    if(r.cars?.length)return;
    r.site=site;
    if(r.from==null||r.to==null)return;
    const seg=this.graph.route({e:r.from,t:0},{e:r.to,t:1},site.closed);
    if(!seg)return;
    const p=new Polyline(offsetRight(seg,1.68));
    if(p.length>r.p.length+1300||Number.isFinite(touches(p)))return;
    const net=this.graph.walkNet();
    for(let d=0;d<p.length;d+=3)if(!net.road(...p.at(d),-.89))return;
    r.normal={p:r.p,stop:r.stop,speed:r.speed};
    r.p=p;r.speed=speedProfile(p,[],9,2,2.6);r.stop=Math.min(85,p.length*.45);
    r.crossId=null;r.blockAt=Infinity;
  }
  emergency(c,a,t){
    this.part(this.beacons,c.x,1.59,c.y,.29,.075,1.02,a,0x24374e);
    for(const side of [-1,1]){
      const pulse=(Math.floor(t*4)%2===0)===(side>0);
      this.part(this.beacons,c.x+side*.32*Math.sin(a),1.662,c.y-side*.32*Math.cos(a),
        .242,.091,.37,a,pulse?(side>0?0x629aff:0xff3d3d):0x24374e);
    }
  }
  // Change only visual load, never the clock or bus stopping rules.
  sampleFPS(fps) {
    this.slow=fps<24?(this.slow||0)+1:0;
    this.fast=fps>38?(this.fast||0)+1:0;
    if(this.slow>=3)this.lightweight=true;
    if(this.fast>=8)this.lightweight=false;
  }
  update(sim,camera,target,dt) {
    const crossing=this.crossing;
    if(crossing&&(crossing.w.pid!==crossing.id||crossing.w.mode!=='stroll'||!crossing.walkers.includes(crossing.w)))this.crossing=null;
    this.group.visible=this.enabled;
    if(!this.enabled)return;
    const focus=camera.position.y<25?camera.position:target;
    const t=sim.time;
    this.acc+=dt;
    if(this.touch && this.acc<1/30 && this.last!==undefined && sim.speed>0 && sim.speed<=20)return;
    this.timer+=this.acc;this.acc=0;
    let changed=false;
    if(this.timer>=.4){changed=this.select(focus);this.timer=0;}
    if(!changed&&this.last===t&&this.lastCars===(sim.speed<=20&&camera.position.y<200))return;
    const lightsChanged=changed||Math.floor(this.last)!==Math.floor(t);
    if(lightsChanged)this.bulbs.count=0;
    this.beacons.count=0;
    for(const batch of this.carBatches)batch.count=0;
    // At high fast-forward rates keep the traffic signals, omit scenery cars.
    const cars=this.lastCars=sim.speed<=20 && camera.position.y<200;
    const pressure=peakTraffic(t);
    const obstacles=[];
    if(cars&&this.active.length)for(const line of sim.lines)for(const b of line.buses){
      if(b.state!=='drive'&&b.state!=='dwell')continue;
      for(let d=0;d<=(b.type==='artic'?16:12);d+=4){
        const [x,y]=line.poly.at(b.s-d);obstacles.push({x,y});
      }
    }
    const step=Math.min(.4,Math.max(0,t-(this.last??t)));this.last=t;
    const occupied=(x,y,rad)=>obstacles.some(p=>sq(p.x-x,p.y-y)<rad*rad);
    const nearView=(x,y)=>sq(x-focus.x,y+focus.z)<62**2;
    // Reserve current footprints before updating any approaches, including
    // those shared by neighbouring signal plans.
    if(cars)for(const j of this.active)for(const r of j.routes)for(const c of r.cars||[])
      if(Number.isFinite(c.x))obstacles.push(c);
    if(lightsChanged)for(const j of this.signals)j.arms.forEach(a=>{
        const p=phase(t,j,a.axis);
        for(let n=0;n<3;n++)this.part(this.bulbs,a.post[0]+a.u*.2,4-n*.48,
          a.post[1]+a.v*.2,.1,.183,.183,a.a,n===p?[0xff2812,0xffbf15,0x11ed85][n]:0x343c3e);
      });
    if(cars)for(const j of this.active){
      for(const [i,r] of j.routes.entries()){
        this.workRoute(r);
        if(r.crossId!==this.crossing?.id){
          r.crossId=this.crossing?.id;r.yieldAt=Infinity;
          if(this.crossing){
            const {x,y,h}=this.crossing.a,s=r.p.project(x,y),[X,Y]=r.p.at(s);
            if(sq(x-X,y-Y)<(h+2)**2)r.yieldAt=s-5;
          }
        }
        const cap=Math.min(this.capacity,1+Math.floor(pressure*(j.signal?2.5:1.3)));
        const spawn=(s,v)=>{
          if(Number.isFinite(r.blockAt)||(r.normal&&r.site!==this.site))return;
          const [x,y]=r.p.at(s);
          if(nearView(x,y)||occupied(x,y,7))return;
          const c={s,v,x,y};r.cars.push(c);obstacles.push(c);
        };
        if(!r.cars||t<r.last){
          r.cars=[];r.next=t+4;
          for(let n=0;n<cap;n++){
            const s=r.stop-12-32*n;
            if(s>6)spawn(s,4);
          }
        }
        r.last=t;
        if(t>=r.next&&r.cars.length<cap&&(r.cars.at(-1)?.s??30)>18){
          spawn(2,4);r.next=t+(9+(i+j.id)%9)*(1-.4*pressure);
        }
        let ahead=Infinity;
        for(const c of r.cars){
          const lightGap=this.gap(r.p,c.s,t);
          if(c.pace==null){
            const seed=Math.abs(j.id*23+i*17+Math.floor(c.s*11)+Math.floor(t/5));
            c.pace=.84+(seed%11)*.022;
            c.response=1.48+(seed%8)*.145;
            c.rescue=seed%37===0;
          }
          const crossingGap=(r.yieldAt??Infinity)-c.s;

          const roadGap=c.s>r.blockAt+9?Infinity:r.blockAt-c.s;
          const gap=Math.min(roadGap,ahead-c.s-6.4-(1.06-c.pace)*4,lightGap,crossingGap< -5?Infinity:Math.max(0,crossingGap));
          const desired=Math.min(Math.max(2,r.speed.get(c.s)*c.pace*(1-.23*pressure)),Math.sqrt(5*Math.max(0,gap)));
          let v=Math.max(0,Math.min(desired,c.v+step*c.response));
          const next=Math.min(r.p.length-2.2,c.s+Math.min(v*step,Math.max(0,gap)));
          const [x,y]=r.p.at(next),[X,Y]=r.p.at(next+1.5);
          if(next>=r.p.length-2.21&&!nearView(x,y)){
            c.remove=true;continue;
          }
          const len=Math.hypot(X-x,Y-y)||1,u=(X-x)/len,w=(Y-y)/len;
          if(obstacles.some(p=>{
            if(p===c)return false;
            const dx=p.x-x,dy=p.y-y,d=dx*u+dy*w;
            if(d<0||d>7)return false;
            return Math.abs(dx*w-dy*u)<2.25 && (d<5.8||p.v===undefined);
          })){
            v=0;[c.x,c.y]=r.p.at(c.s);
          } else {c.s=next;c.x=x;c.y=y;}

          c.color??=[0xf6f4ee,0x7a8896,0xa74239,0x2e475f,0xc5c9cc][(j.id+i+Math.floor(c.s))%5];
          c.style??=(j.id+i+Math.floor(c.s))&1;
          const dist=sq(c.x-camera.position.x,c.y+camera.position.z)+camera.position.y**2;
          const far=this.lightweight||dist>(this.touch?42:67)**2;
          if(c.rescue&&!far)this.emergency(c,Math.atan2(w,u),t);
          this.drawCar({x:c.x,y:c.y,u,v:w,color:c.rescue?0xf6f8ff:c.color,style:c.rescue?1:c.style},v<c.v||v<.1,far);
          c.v=next===c.s&&next>=r.p.length-2.21?0:v;ahead=c.s;
        }
        r.cars=r.cars.filter(c=>!c.remove);
      }
    }
    if(this.beacons.count)this.flush(this.beacons);
    for(const batch of this.carBatches)if(batch.count)this.flush(batch);
    if(lightsChanged && this.bulbs.count) this.flush(this.bulbs);
  }
  flush(m){
    for(const attr of [m.instanceMatrix,m.instanceColor]){
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,m.count*attr.itemSize);
      attr.needsUpdate=true;
    }
  }
}
