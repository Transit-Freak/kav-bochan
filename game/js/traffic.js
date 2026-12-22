// Synthetic signal plans at separated three- and four-arm junctions on the directed graph.
// Private vehicles are local scenery. Only the clock-based lights affect buses.
import * as T from 'three';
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
    list.push({x,y,arms,id:i,offset:i%50});
  }
  return list;
}

// Follow the straightest legal continuation on both sides of a crossing.
function path(g,j,k) {
  function trace(a,reverse){
    const pts=[g.xy(a.other)];
    let prev=j.id,cur=a.other,u=a.u,v=a.v;
    for(let n=0;n<30;n++){
      const [x,y]=g.xy(cur);
      if(sq(x-j.x,y-j.y)>185**2||g.out[cur].length>2) break;
      let best=.67,next;
      for(const [to,len,e] of g.out[cur]){
        if(to===prev||len<.1||g.lane[e]<1.2) continue;
        if(reverse&&!g.out[to].some(b=>b[0]===cur)) continue;
        const [X,Y]=g.xy(to),dx=(X-x)/len,dy=(Y-y)/len,score=u*dx+v*dy;
        if(score>best){best=score;next={to,dx,dy};}
      }
      if(!next)break;
      prev=cur;cur=next.to;u=next.dx;v=next.dy;pts.push(g.xy(cur));
    }
    return pts;
  }
  const arm=j.arms[k];
  if(arm.opposite<0)return null;
  const a=trace(arm,true).reverse(),b=trace(j.arms[arm.opposite],false);
  const p=new Polyline(offsetRight([...a,[j.x,j.y],...b],1.68));
  const stop=p.project(j.x,j.y)-9;
  if(stop<18||p.length-stop<27)return null;
  return {p,stop,j,axis:arm.axis,speed:speedProfile(p,[],10.5,2,2.6)};
}

export class Traffic {
  constructor(scene,graph,touch=false) {
    this.enabled=true;
    this.graph=graph;
    this.nodes=junctions(graph);
    this.grid=new Map();
    for(const j of this.nodes){
      const k=Math.floor(j.x/80)+','+Math.floor(j.y/80);
      if(!this.grid.has(k)) this.grid.set(k,[]);
      this.grid.get(k).push(j);
    }
    this.cache=new WeakMap();
    this.max=touch?3:6;this.touch=touch;this.acc=0;
    this.active=[];
    this.group=new T.Group(); this.group.name='street-traffic'; scene.add(this.group);
    const batch=(geometry,n,unlit=false)=>{
      const m=new T.InstancedMesh(geometry,unlit?new T.MeshBasicMaterial():new T.MeshLambertMaterial(),n);
      m.frustumCulled=false;m.count=0;m.instanceMatrix.setUsage(T.DynamicDrawUsage);
      m.setColorAt(0,new T.Color());m.instanceColor.setUsage(T.DynamicDrawUsage);
      this.group.add(m);return m;
    };
    this.parts=batch(new T.BoxGeometry(),this.max*4*3*20);
    this.bulbs=batch(new T.SphereGeometry(1,8,5),this.max*4*3);
    this.posts=batch(new T.BoxGeometry(),this.max*4*3);
    this.colors=new Map();
    this.timer=1;this.last=undefined;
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
    const list=this.nodes.filter(j=>distance(j)<320**2).sort((a,b)=>distance(a)-distance(b)).slice(0,this.max);
    if(list.length===this.active.length&&list.every((j,i)=>this.active[i]===j)) return false;
    this.active=list;
    this.posts.count=0;
    for(const j of this.active) {
      if(!j.routes) j.routes=j.arms.map((a,k)=>path(this.graph,j,k)).filter(Boolean);
      for(const a of j.arms){
        const x=j.x+a.u*7-a.v*4.7,y=j.y+a.v*7+a.u*4.7;
        this.part(this.posts,x,1.96,y,.12,3.92,.12,a.a,0x535963);
        this.part(this.posts,x,3.52,y,.35,1.48,.61,a.a,0x172129);
        this.part(this.posts,x,4.28,y,.62,.075,.68,a.a,0x27333d);
      }
    }
    this.posts.instanceMatrix.needsUpdate=true;this.posts.instanceColor.needsUpdate=true;return true;
  }
  drawCar(c,brake){
    const {x,y,u,v}=c,a=Math.atan2(v,u),paint=c.color;
    const box=(s,t,h,w,d,H,col)=>this.part(this.parts,x+u*s-v*t,h,y+v*s+u*t,w,H,d,a,col);
    box(0,0,.52,4.22,1.79,.58,paint);
    box(-.15,0,1,2.67,1.65,.5,0x263c4b);
    box(-.21,0,1.29,2.16,1.57,.14,paint);
    box(-.28,0,1.02,.13,1.68,.48,paint);
    for(const sign of [-1,1]){
      for(const end of [-1,1]){
        box(end*1.36,sign*.81,.32,.61,.24,.62,0x20252b);
        box(end*1.36,sign*.94,.32,.34,.04,.35,0x9cabb0);
      }
      box(2.12,sign*.6,.65,.055,.41,.15,0xfff3cd);
      box(-2.12,sign*.6,.64,.055,.41,.19,brake?0xff1608:0x971f1c);
      box(sign*2.12,0,.44,.056,.46,.12,0xf6bd28);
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
    this.group.visible=this.enabled;
    if(!this.enabled)return;
    const focus=camera.position.y<25?camera.position:target;
    const t=sim.time;
    this.acc+=dt;
    if(this.touch && this.acc<1/30 && this.last!==undefined && sim.speed>0 && sim.speed<=20)return;
    this.timer+=this.acc;this.acc=0;
    let changed=false;
    if(this.timer>=.4){changed=this.select(focus);this.timer=0;}
    if(!changed&&this.last===t&&this.lastCars===(!this.lightweight&&sim.speed<=20&&camera.position.y<200))return;
    const lightsChanged=changed||Math.floor(this.last)!==Math.floor(t);
    if(lightsChanged)this.bulbs.count=0;
    this.parts.count=0;
    // At high fast-forward rates keep the traffic signals, omit scenery cars.
    const cars=this.lastCars=!this.lightweight && sim.speed<=20 && camera.position.y<200;
    const obstacles=[];
    if(cars&&this.active.length)for(const line of sim.lines)for(const b of line.buses){
      if(b.state!=='drive'&&b.state!=='dwell')continue;
      for(let d=0;d<=(b.type==='artic'?16:12);d+=4){
        const [x,y]=line.poly.at(b.s-d);obstacles.push({x,y});
      }
    }
    const step=Math.max(0,t-(this.last??t));this.last=t;
    for(const j of this.active){
      if(lightsChanged) j.arms.forEach((a,k)=>{
        const p=phase(t,j,a.axis);
        for(let n=0;n<3;n++)this.part(this.bulbs,j.x+a.u*7.2-a.v*4.7,4-n*.48,
          j.y+a.v*7.2+a.u*4.7,.1,.183,.183,a.a,n===p?[0xff2812,0xffbf15,0x11ed85][n]:0x343c3e);
      });
      if(!cars) continue;
      for(const [i,r] of j.routes.entries()){
        if(!r.cars||t-r.last>2||t<r.last){
          r.cars=[];r.next=t+4;
          for(let n=0;n<2;n++)if(r.stop>9+n*13)r.cars.push({s:r.stop-6-n*13,v:0});
        }
        r.last=t;
        if(t>=r.next&&r.cars.length<3&&(r.cars.at(-1)?.s??30)>16){
          r.cars.push({s:1,v:4});r.next=t+6+(i+j.id)%6;
        }
        let ahead=Infinity;
        for(const c of r.cars){
          const remaining=r.stop-c.s;
          const red=remaining>=0&&phase(t,j,r.axis)!==2;
          const gap=Math.min(ahead-c.s-6.4,red?remaining:Infinity);
          const desired=Math.min(Math.max(2,r.speed.get(c.s)),Math.sqrt(5*Math.max(0,gap)));
          let v=Math.max(0,Math.min(desired,c.v+step*1.9));
          const next=c.s+Math.min(v*Math.min(step,.4),Math.max(0,gap));
          const [x,y]=r.p.at(next),[X,Y]=r.p.at(next+1.5);
          if(next>r.p.length-3||obstacles.some(p=>sq(p.x-x,p.y-y)<11)){
            c.remove=true;continue;
          }
          const len=Math.hypot(X-x,Y-y)||1,u=(X-x)/len,w=(Y-y)/len;
          if(obstacles.some(p=>{const dx=p.x-x,dy=p.y-y,d=dx*u+dy*w;return d>0&&d<6.8&&Math.abs(dx*w-dy*u)<2.2;})){
            v=0;[c.x,c.y]=r.p.at(c.s);
          } else {c.s=next;c.x=x;c.y=y;}

          c.color??=[0xf6f4ee,0x7a8896,0xa74239,0x2e475f,0xc5c9cc][(j.id+i+Math.floor(c.s))%5];
          this.drawCar({x:c.x,y:c.y,u,v:w,color:c.color},v<c.v||v<.1);
          c.v=v;ahead=c.s;obstacles.push(c);
        }
        r.cars=r.cars.filter(c=>!c.remove);
      }
    }
    if(this.parts.count) this.flush(this.parts);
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
