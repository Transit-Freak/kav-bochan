import {arrival, CAB_TIME, CAB_TURN, serviceTime, hasBay} from './access.js';

// A closed-door walk uses only the two aisle sections of the driver rig.
// Never invent a passenger, dispatch a boarding event or touch the plate.
const TURN=1.32;
export function canWalk(b){
  return !!(b?.ctl?.drv&&hasBay(b.type)&&b.state==='dwell'&&b.ph==='xchg'&&b.v===0&&
    !b.noDrv&&!b.swapSt&&!b.walkround&&!b.chair&&!b.access&&!b.walking&&
    !(b.line?.queues?.[b.next]?.some(p=>p.wheelchair))&&!b.pax.some(p=>p.wheelchair)&&
    !b.ctl.gas&&!b.ctl.mid&&!b.ctl.front&&!b.door&&!b.dM&&!b.dF);
}
export function startWalk(b,manual=false){
  if(!canWalk(b))return false;
  b.walkround={t:0,limit:manual?walkStops(b.type).at(-1):CAB_TIME,manual,input:0};
  return true;
}
export function walkStops(type){
  const a=arrival(type), d=a-CAB_TIME;
  return [CAB_TIME,CAB_TIME+d*.5,a,a+TURN,a+TURN+d*.5,a+TURN+d,2*a+TURN+CAB_TURN];
}
export function nextWalk(b,finish=false){
  const w=b.walkround;
  if(!w)return;
  const marks=walkStops(b.type);
  if(finish)w.limit=marks.at(-1);
  else if(w.t===w.limit)w.limit=marks.find(t=>t>w.t)??marks.at(-1);
}
export function advanceWalk(b,h){
  const w=b.walkround,a=arrival(b.type),end=2*a+TURN+CAB_TURN;
  if(!w.returning&&(!b.ctl?.drv||b.line?.queues?.[b.next]?.some(p=>p.wheelchair))){
    w.limit=end;w.returning=true;
  }
  const rate=w.manual&&!w.returning?Math.max(-1,Math.min(1,w.input||0)):1;
  w.t=Math.max(0,Math.min(w.limit,w.t+h*rate));
  if(w.t===0&&rate<0)b.walkround=null;
  if(w.t>=end)b.walkround=null;
}
export function walkSample(b){
  const a=arrival(b.type),t=b.walkround.t;
  if(t<a)return {t};
  if(t>=a+TURN)return {t:serviceTime(false,b.type)-a-CAB_TURN+Math.max(1e-6,t-a-TURN)};
  const u=(t-a)/TURN;
  return {t:a,turn:u*u*(3-2*u)};
}
