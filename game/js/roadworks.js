import {computeRoute} from './lines.js';
import {speedProfile} from './graph.js';

const duration=30*60;
// One citywide roll per simulated hour, independent of frame rate, number
// of routes or camera. Balance percentages, not observed roadwork data.
const hourly=[2,2,2,1,1,2,3,1,1,6,11,11,8,6,6,5,2,2,3,5,7,7,5,3];
export function workChance(residents,time){
  const size=Math.sqrt(Math.max(1,residents||23000)/23000);
  return Math.min(95,Math.max(.1,Math.round(hourly[Math.floor(time/3600)%24]*size*10)/10));
}
function draw(seed,hour,salt){
  let n=(seed^Math.imul(hour+1,0x9e3779b9)^salt)>>>0;
  n=Math.imul(n^(n>>>16),0x7feb352d);
  n=Math.imul(n^(n>>>15),0x846ca68b);
  return ((n^(n>>>16))>>>0)/4294967296;
}
const near=(a,b,r)=>Math.hypot(a[0]-b[0],a[1]-b[1])<r;
const serving=b=>b.state==='drive'||b.state==='dwell';

// Only close a section between stops. Both directions of the same physical
// street are unavailable. Never cover a stop, roundabout or zebra crossing.
function location(g,edge,city,terminal){
  const [a,b]=g.edge(edge),len=g.len(a,b);
  if(len<(terminal?12:18))return null;
  const [x0,y0]=g.xy(a),[x1,y1]=g.xy(b);
  const f=terminal?Math.min(1-6/len,Math.max(6/len,terminal.t)):.5;
  const x=x0+(x1-x0)*f,y=y0+(y1-y0)*f,ux=(x1-x0)/len,uy=(y1-y0)/len;
  if(g.inRing(x,y,6)||(!terminal&&g.stops.some(s=>Math.hypot(x-s.x,y-s.y)<22))||
     city?.markedCrossings?.some(c=>Math.hypot(x-c.x,y-c.y)<c.h+8))return null;
  const net=g.walkNet(),half=net.half(x,y,ux,uy);
  if(half<2.5||net.kind(x,y,ux,uy)<1)return null;
  const closed=new Set();
  for(const [i,j] of [[a,b],[b,a]])for(const [to,,e] of g.out[i])if(to===j)closed.add(e);
  return {x,y,ux,uy,half,closed,terminal};
}

function crosses(poly,site){
  return near(poly.at(poly.project(site.x,site.y)),[site.x,site.y],site.half+4);
}
function snapshot(L){
  const {poly,stopS,profile,profileFree,legs,stops}=L;
  return {poly,stopS,profile,profileFree,legs,stops};
}
function plan(g,L,site){
  const changed=[];
  L.legs.forEach((leg,i)=>{
    if(leg.edges.some(e=>site.closed.has(e)))changed.push(i);
  });
  if(!changed.length)return null;
  const closedStops=L.stops.filter(s=>site.closed.has(s.e));
  // Only a terminal can move. A shared start/end of a circular line must
  // move together. Keep the stop index and never rewrite the saved stop IDs.
  if(closedStops.length){
    if(!site.terminal||L.stops.slice(1,-1).some(s=>site.closed.has(s.e)))return false;
    const old=closedStops[0];
    const distance=s=>Math.hypot(s.x-old.x,s.y-old.y);
    const nearby=g.stops.filter(s=>!site.closed.has(s.e)&&!L.stops.includes(s)&&distance(s)<400)
      .sort((a,b)=>distance(a)-distance(b));
    // Prefer a verified foot connection. Passengers are set down at the
    // replacement platform, never sent on a straight walk through a road.
    const choices=nearby.slice(0,8);
    let fallback;
    for(const alt of choices){
      const stops=L.stops.map(s=>site.closed.has(s.e)?alt:s);
      const found=reroute(g,L,site,changed,stops,alt);
      if(!found)continue;
      if(closedStops.every(s=>g.walkPath(s,alt,450)?.length>=2))return found;
      fallback??=found;
    }
    return fallback||false;
  }
  return reroute(g,L,site,changed,L.stops,null);
}
function reroute(g,L,site,changed,stops,alt){
  const route=computeRoute(g,stops,L.legs,site.closed);
  if(route.error!=null)return false;
  const {poly,stopS,legs}=route;
  for(const k of changed){
    const d=stopS[k+1]-stopS[k]-(L.stopS[k+1]-L.stopS[k]);
    if((!alt&&d<10)||d>1800||stopS[k+1]-stopS[k]<15)return false;
  }
  // The lane may begin turning before the centreline. Reject a shortcut
  // through the barricade or a change of the actual boarding position.
  if(crosses(poly,site))return false;
  if(stopS.some((s,i)=>stops[i]===L.stops[i]&&!near(poly.at(s),L.poly.at(L.stopS[i]),.25)))return false;
  return {L,changed,alt,base:snapshot(L),diversion:{poly,stopS,legs,stops},extra:poly.length-L.poly.length};
}

// Stop indices, not coordinates, disambiguate repeated visits on a loop.
// Switch only on geometry shared by both journeys. Check the back of an
// articulated bus and the immediate braking horizon as well as the front.
function remap(L,to){
  const moves=[];
  for(const b of L.buses){
    if(!serving(b))continue;
    const k=Math.min(L.stopS.length-1,Math.max(0,b.next));
    const offsets=[k,Math.max(0,k-1)].map(i=>to.stopS[i]-L.stopS[i]);
    const delta=offsets.find(d=>[-19,-13,-7,-2,0,3,9,Math.max(12,b.v*b.v/4+5)].every(m=>
      near(L.poly.at(b.s+m),to.poly.at(b.s+d+m),.01)));
    if(delta==null)return null;
    moves.push([b,b.s+delta]);
  }
  return moves;
}

function apply(track,moves,open){
  const {L,base,diversion}=track,route=open?base:diversion;
  if(!route.profile){
    route.profile=speedProfile(route.poly,route.stopS);
    route.profileFree=speedProfile(route.poly,[]);
  }
  Object.assign(L,route);
  L._cycle=L._times=L._cyc=undefined;
  if(track.alt)L._lay=undefined;
  L.roadwork=open?null:track;
  for(const [b,s] of moves)b.s=s;
}

export class Roadworks{
  constructor(sim,residents,redraw=()=>{}){
    this.sim=sim;this.redraw=redraw;this.active=null;this.turn=0;
    this.residents=residents;this.schedule();
  }
  start(line,atTerminal=false){
    const S=this.sim,g=S.graph;
    if(this.active||!S.lines.includes(line)||line.retired||!line.legs?.length)return false;
    const terminal=atTerminal?line.stops.at(-1):null;
    const edges=terminal?[terminal.e]:[...new Set(line.legs.flatMap(leg=>leg.edges.slice(1,-1)))];
    const step=Math.max(1,Math.floor(edges.length/32));
    const start=(Math.floor(edges.length*.42)+this.turn++*7)%edges.length;
    // Bound searches, including in a city with no alternate streets.
    let attempts=0;
    for(let i=0;i<edges.length&&attempts<18;i++){
      const index=(start+(i%Math.ceil(edges.length/step))*step+Math.floor(i/Math.ceil(edges.length/step)))%edges.length;
      const site=location(g,edges[index],S.city,terminal);
      if(!site||S.traffic?.occupiedSite?.(site))continue;
      attempts++;
      if(S.lines.some(l=>l.buses.some(b=>b.park&&crosses(b.park.poly,site))))continue;
      const tracks=[];
      let ok=true;
      for(const L of S.lines){
        if(!L.legs||L.retired&&!L.buses.length)continue;
        const track=plan(g,L,site);
        if(track===false){ok=false;break;}
        if(track){
          const moves=remap(L,track.diversion);
          if(!moves){ok=false;break;}
          tracks.push({track,moves});
        }
      }
      if(!ok||!tracks.length)continue;
      this.active={...site,until:S.time+duration,tracks:tracks.map(t=>t.track)};
      for(const {track,moves} of tracks)apply(track,moves,false);
      S.traffic?.closeRoad?.(this.active);
      this.notice();
      return true;
    }
    return false;
  }
  // A newly created/edited service must respect an existing closure too.
  include(L){
    if(!this.active||this.active.ending||!L.legs)return;
    const t=plan(this.sim.graph,L,this.active);
    if(t===false){this.finish();return;}
    if(t){this.active.tracks.push(t);apply(t,[],false);}
  }
  notice(){
    const S=this.sim;
    S.net?.invalidate();
    const numbers=this.active?[...new Set(this.active.tracks.map(t=>t.L.def.number))].join(', '):'';
    const message=this.active?(this.active.terminal?'עבודות במסוף · תחנה חלופית בקווים ':'עבודות בכביש · מסלול חלופי בקווים ')+numbers:'העבודות הסתיימו · חזרה למסלול הרגיל';
    S.ops.note('works',null,message);
    this.redraw(message);
  }
  finish(){
    const a=this.active,S=this.sim;
    if(!a)return;
    if(!a.ending){a.ending=true;S.traffic?.closeRoad?.(null);}
    const before=a.tracks.length;
    a.tracks=a.tracks.filter(t=>{
      if(!S.lines.includes(t.L))return false;
      const moves=remap(t.L,t.base);
      if(!moves)return true; // a bus already turned, let it rejoin first
      apply(t,moves,true);
      return false;
    });
    if(!a.tracks.length){
      this.active=null;this.notice();
    }else{
      if(before!==a.tracks.length){S.net?.invalidate();this.redraw();}
      a.retry=S.time+1;
    }
  }
  get closed(){return this.active?.ending?null:this.active?.closed;}
  blocks(poly){return !!this.closed&&crosses(poly,this.active);}
  get chance(){return workChance(this.residents,this.sim.time);}
  schedule(hour=Math.floor(this.sim.time/3600)){
    const at=h=>h*3600+60*(1+Math.floor(draw(this.sim.bank?.resSeed,h,83)*58));
    this.next=at(hour);
    if(this.next<=this.sim.time)this.next=at(hour+1);
  }
  tick(){
    const S=this.sim,a=this.active;
    if(a&&(a.ending?S.time>=a.retry:S.time>=a.until))this.finish();
    if(S.time<this.next)return;
    const hour=Math.floor(S.time/3600),seed=S.bank?.resSeed;
    this.schedule(hour+1);
    if(this.active||!S.ops.incidents||S.ops.inShift||draw(seed,hour,91)*100>=this.chance)return;
    const live=S.lines.filter(l=>!l.retired&&!l.off&&l.buses.some(serving));
    if(!live.length)return;
    const first=Math.floor(draw(seed,hour,57)*live.length);
    if(draw(seed,hour,30)<.22){
      for(let i=0;i<Math.min(6,live.length);i++)if(this.start(live[(first+i)%live.length],true))return;
    }
    for(let i=0;i<Math.min(3,live.length);i++)if(this.start(live[(first+i)%live.length]))return;
  }
  removed(){
    if(!this.active)return;
    this.active.tracks=this.active.tracks.filter(t=>this.sim.lines.includes(t.L));
    if(!this.active.tracks.length)this.finish();
  }
  reset(){
    this.active=null;this.schedule();
    this.sim.traffic?.closeRoad?.(null);
  }
}
