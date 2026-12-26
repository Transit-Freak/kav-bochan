// מטיילים במרכזים המסחריים: כמה הולכי רגל שהולכים לאט על המדרכות ובשבילים שליד המרכז, נעצרים ומסתכלים סביב.
// אותו מנגנון של הולכי הרגל בתחנות (CrowdLayer.walk ב-actors.js, מצב 'stroll'). הם לא נוסעים ולא משפיעים על הסימולציה.
// כמות מתונה (עד MAX בכל העיר), ורק במרכז שהמצלמה קרובה אליו — בגלל הביצועים.
import * as THREE from 'three';
const MAX = 12, NEAR = 380, STEP = 14;
const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
export class Strollers {
  constructor(city, people, camera,sim) {
    this.sim=sim;
    this.crossings=(city.markedCrossings||[]).filter(c=>c.h>=2&&c.h<=5.2);
    this.crossAt=0;
    this.people = people; this.camera = camera; this.t = 0; this.n = 0;
    // לכל מרכז מסחרי: הרחובות והשבילים שבתוכו ולידו (לא כבישים ראשיים), שאפשר לטייל לאורכם
    this.places = (city.places || []).filter(p => p.kind === 'mall').map(p => ({ ...p, roads: city.roads.filter(r => r.cls !== 'm' && r.pts.length > 1 && r.pts.some(q => Math.hypot(q[0] - p.x, q[1] - p.y) < p.r + 35)).map(r => {
      const len = [0]; for (let k = 1; k < r.pts.length; k++) len.push(len[k - 1] + Math.hypot(r.pts[k][0] - r.pts[k - 1][0], r.pts[k][1] - r.pts[k - 1][1])); return { pts: r.pts, len, off: r.cls === 'f' ? 0 : r.w / 2 + 1.3 }; }).filter(r => r.len[r.len.length - 1] > 30) })).filter(p => p.roads.length);
    // Local sidewalks, sampled only along continuous straight segments.
    // Keep people on one side and away from the ends of intersections.
    this.blocks=new Map();
    this.stops=city.stops;
    for(const road of city.roads) {
      if(road.cls!=='f' && (road.w<6||road.kind===0)) continue;
      for(let i=1;i<road.pts.length;i++) {
        const [x,y]=road.pts[i-1], [X,Y]=road.pts[i];
        const length=Math.hypot(X-x,Y-y);
        if(length<38) continue;
        const pieces=Math.ceil(length/100);
        for(let j=0;j<pieces;j++){
          const at=f=>[x+(X-x)*f,y+(Y-y)*f];
          const mid=at((j+.5)/pieces);
          const id=Math.floor(mid[0]/120)+','+Math.floor(mid[1]/120);
          if(!this.blocks.has(id)) this.blocks.set(id,[]);
          this.blocks.get(id).push({pts:[at(j/pieces),at((j+1)/pieces)],
            len:[0,length/pieces],off:road.cls==='f'?0:road.w/2+1.22});
        }
      }
    }
  }
  clear(way) {
    const graph=this.people.graph;
    return !graph?.walkSafe || graph.walkSafe(way.map(v=>[v.x,-v.z]),false);
  }
  sidewalk(c) {
    const nearby=[];
    for(let i=Math.floor(c.x/120)-1;i<=Math.floor(c.x/120)+1;i++)
      for(let j=Math.floor(-c.z/120)-1;j<=Math.floor(-c.z/120)+1;j++) {
        const block=this.blocks.get(i+','+j);
        if(block) for(const r of block) {
          const p=this.at(r,r.len[1]/2,1);
          if(Math.hypot(c.x-p.x,c.z-p.z)<125) nearby.push(r);
        }
      }
    if(!nearby.length) return false;
    const id=8000000+this.n++,r=nearby[Math.floor(hash(id)*nearby.length)];
    const sign=hash(id+1.3)<.5?-1:1;
    const pts=[5,r.len[1]/2,r.len[1]-5].map(d=>this.at(r,d,sign));
    // Do not create scenery walkers in the boarding or waiting area.
    const [a,,b]=pts, dx=b.x-a.x, dz=b.z-a.z;
    if(this.stops.some(s=>{
      const t=Math.max(0,Math.min(1,((s.x-a.x)*dx+(-s.y-a.z)*dz)/(dx*dx+dz*dz)));
      return (s.x-a.x-dx*t)**2+(-s.y-a.z-dz*t)**2<36;
    })) return false;
    if(hash(id+.8)<.5) pts.reverse();
    const g=this.people.graph;
    const way=g?.bays?.length||g?.blocks?.length ?
      g.aroundBays(pts.map(p=>[p.x,-p.z])).map(([x,y])=>new THREE.Vector3(x,.14,-y)) : pts;
    if(way.length<2 || !this.clear(way)) return false;
    const w=this.people.walk(id,way,'stroll',null);
    if(w) {
      const vi=this.people.variantOf(id);
      w.speed=((vi===3||vi===4) ? .73 : .86)+hash(id+4.6)*.46; w.pause=0; w.lastSeg=0;
      w.strollRate=w.speed/1.32;
      if(w.mixer) w.mixer.timeScale=w.strollRate;
      // Pair a child with an adult on broad paths, within the same walker budget.
      if(!r.off && vi!==6 && hash(id+16)<.24 && this.count()<MAX-1){
        let child=id+100000;
        while(child<id+100100 && this.people.variantOf(child)!==6) child++;
        if(child<id+100100){
          const dir=way.at(-1).clone().sub(way[0]).normalize();
          const path=way.map(p=>p.clone().add(new THREE.Vector3(-dir.z*.76,0,dir.x*.76)));
          const kid=this.clear(path)&&this.people.walk(child,path,'stroll',null);
          if(kid){
            kid.speed=w.speed; kid.pause=0; kid.lastSeg=0; kid.strollRate=w.strollRate*1.16;
            if(kid.mixer) kid.mixer.timeScale=kid.strollRate;
          }
        }
      }
    }
    return !!w;
  }
  at(r, d, side) {
    const L = r.len, T = L[L.length - 1]; d = Math.max(0, Math.min(T, d)); let k = 1; while (k < L.length - 1 && L[k] < d) k++;
    const a = r.pts[k - 1], b = r.pts[k], sl = L[k] - L[k - 1] || 1, t = (d - L[k - 1]) / sl, nx = -(b[1] - a[1]) / sl, ny = (b[0] - a[0]) / sl;
    return new THREE.Vector3(a[0] + (b[0] - a[0]) * t + nx * r.off * side, 0.14, -(a[1] + (b[1] - a[1]) * t + ny * r.off * side));
  }
  cross(c){
    if(!this.sim||!this.crossings.length||this.sim.speed>4||this.people.economy)return false;
    const traffic=this.sim.traffic;
    if(!traffic||traffic.crossing)return false;
    // Never spawn on a line, a waiting platform or an accessible landing.
    let candidates=0;
    for(let i=0;i<Math.min(48,this.crossings.length)&&candidates<2;i++){
      const a=this.crossings[this.crossAt++%this.crossings.length];
      const d=Math.hypot(a.x-c.x,a.y+c.z);
      if(d>82||d<14||this.stops.some(s=>Math.hypot(a.x-s.x,a.y-s.y)<28))continue;
      candidates++;
      if(this.sim.lines.some(L=>{
        if(!L.poly?.project)return true;
        const [x,y]=L.poly.at(L.poly.project(a.x,a.y));
        return Math.hypot(x-a.x,y-a.y)<a.h+7;
      }))continue;
      if(traffic.active.some(j=>j.routes?.some(r=>r.cars?.some(car=>
        Math.hypot(car.x-a.x,car.y-a.y)<19))))continue;
      const id=8000000+this.n++,sign=hash(id)>.5?1:-1;
      const pts=[-a.h-.95,-a.h-.28,-a.h+.25,a.h-.25,a.h+.28,a.h+.95].map((s,i)=>
        new THREE.Vector3(a.x-sign*s*a.uy,(i===2||i===3) ? .012 : .14,-a.y-sign*s*a.ux));
      const graph=this.people.graph;
      if(graph?.walkSafe && (!graph.walkSafe(pts.map(v=>[v.x,-v.z])) ||
          [pts[0],pts.at(-1)].some(p=>graph.walkNet().road(p.x,-p.z,.28))))continue;
      const w=this.people.walk(id,pts,'stroll',null);
      if(!w)return false;
      w.speed=1.27;w.strollRate=.96;w.pause=0;w.lastSeg=0;
      traffic.crossing={w,id,a,walkers:this.people.walkers};
      return true;
    }
    return false;
  }
  count() { let n = 0; for (const w of this.people.walkers) if (w.mode === 'stroll') n++; return n; }
  update(dt) {
    this.t += dt; if (this.t < 1.2) return; this.t = 0;
    const c = this.camera.getWorldPosition(new THREE.Vector3()), near = this.places.filter(p => Math.hypot(p.x - c.x, -p.y - c.z) < p.r + NEAR && c.y < 500);
    const count=this.count();
    if(count>=(this.people.economy?6:MAX))return;
    if(c.y<46&&this.n%3===0&&this.cross(c))return;
    if(c.y<155 && (!near.length || count>=6 || this.n%3!==2) && this.sidewalk(c)) return;
    if(!near.length || count>=6) return;
    const id = 8000000 + (this.n++), P = near[Math.floor(hash(id) * near.length)], r = P.roads[Math.floor(hash(id + 0.3) * P.roads.length)], T = r.len[r.len.length - 1];
    const dir = hash(id + 0.5) < 0.5 ? 1 : -1, side = hash(id + 0.7) < 0.5 ? 1 : -1, d0 = hash(id + 0.9) * T, pts = [];
    for (let k = 0; k < 5; k++) { const d = d0 + dir * k * STEP; if (d < 0 || d > T) break; const q = this.at(r, d, side); if (Math.hypot(q.x - P.x, q.z + P.y) > P.r + 45) break; pts.push(q); }
    if (pts.length < 3) return;
    // מפרץ חניה או מקום חניה של אוטובוס בדרך (graph.aroundBays) — עוקפים אותו
    const g = this.people.graph, way = g?.bays?.length || g?.blocks?.length ? g.aroundBays(pts.map(q => [q.x, -q.z])).map(([x, y]) => new THREE.Vector3(x, 0.14, -y)) : pts;
    if(!this.clear(way))return;
    const w = this.people.walk(id, way, 'stroll', null); if (w) { w.strollRate = 0.6; w.speed = 0.7; w.pause = 0; w.lastSeg = 0; if (w.mixer) w.mixer.timeScale = 0.6; }
  }
}
