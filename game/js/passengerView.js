// Driver-only visual seating. Simulation seats and the inspector's
// occupancy map remain independent. Avoid the aisle and swivel envelope.
export function driverSeats(bus,obj,layout){
  const seats=layout.slice().sort((a,b)=>Number(Math.abs(a[0])<.7)-Number(Math.abs(b[0])<.7)||b[2]-a[2]);
  const overflow=Array.from({length:12},(_,i)=>[0,bus.type==='coach'?.675:.36,3.42-.68*i])
    .filter(([,y,z])=>Math.abs(z)>.94);
  const waiting=new Map();
  const places=new Map();
  return {bus,obj,seats,driver:true,seatOf:id=>places.get(id)??-1,
    standing(id){return overflow[waiting.get(id)];},
    partner(k){
      const [x,,z]=seats[k];
      for(const [id,j] of places)if(k!==j&&seats[j][2]===z&&seats[j][0]*x>0)return id;
    },
    refresh(){
      if(this.list===bus.pax&&this.n===bus.pax.length&&this.last===bus.pax.at(-1)&&this.roster.every((p,i)=>bus.pax[i]===p))return;
      this.roster=bus.pax.slice();this.list=bus.pax;this.n=bus.pax.length;this.last=bus.pax.at(-1);
      for(const id of places.keys())if(!bus.pax.some(p=>p.id===id))places.delete(id);
      const used=new Set(places.values());
      waiting.clear();
      for(const p of bus.pax){
        if(p.role||p.wheelchair||places.has(p.id))continue;
        if(places.size>=seats.length){waiting.set(p.id,waiting.size);continue;}
        let k=0;while(used.has(k))k++;
        places.set(p.id,k);used.add(k);
      }
    }};
}

// Reserve seats as soon as boarding starts so the walker can follow the
// aisle to the correct row. Render each person only once during that walk.
export function cabinPassengers(bus,walkers){
  const boarding=new Set();
  for(const w of walkers)if(w.bus===bus&&w.mode==='board')boarding.add(w.pid);
  return bus.pax.filter(p=>!p.role&&!p.wheelchair&&!boarding.has(p.id));
}

// Filter acceleration independently of simulation speed and camera rate.
// Never feed secondary motion into a wheelchair rig, walker or card reach.
export function cabinMotion(ob,dt){
  const yaw=ob.obj.rotation.y,v=ob.bus.v||0;
  const turn=yaw-(ob.lastYaw??yaw),dv=v-(ob.lastV??v);
  ob.lastYaw=yaw;ob.lastV=v;
  if(!(dt>0))return;
  const moving=v>.15&&!ob.bus.access&&!ob.bus.walkround&&dt<.5;
  const a=moving?Math.min(1,Math.max(0,-dv/(dt*3))):0;
  const side=moving?Math.max(-1,Math.min(1,v*Math.atan2(Math.sin(turn),Math.cos(turn))/(dt*3))):0;
  const s=-Math.expm1(-dt*5);
  ob.braking=(ob.braking||0)*(1-s)+a*s;
  ob.corner=(ob.corner||0)*(1-s)+side*s;
}

export function glance(ob,p,k,st,hb,time){
  const neighbour=ob.partner?.(k);
  if(neighbour!=null&&neighbour!==p.id){
    // Pairs share a rhythm but look up at different times.
    const phase=(p.id+neighbour)*.63+time*.56;
    const toward=(st[0]>0)===(Math.abs(st[0])<.7)?'winL':'winR';
    if(ob.talk?.speaker===p.id||ob.talk?.listener===p.id)return [toward,.79+.08*Math.sin(time*1.8)];
    const talking=Math.max(0,Math.sin(phase+(p.id<neighbour?0:.67)));
    return [toward,.08+.78*talking*talking];
  }
  if(hb<.42)return ['down',.12+.23*(1+Math.sin(time*.71+p.id))+.42*(ob.braking||0)];
  const left=st[0]>0,turn=(left?1:-1)*(ob.corner||0);
  return [left?'winL':'winR',.46+.31*Math.sin(time*(.31+hb*.21)+p.id*2.4)+.22*turn];
}
