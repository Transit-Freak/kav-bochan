import {Raycaster,Vector2,Vector3} from 'three';
import {hasBay} from './access.js';
import {startWalk} from './walkround.js';

export function pullBelt(belt,amount){
  if(!belt)return;
  const u=Math.min(.48,Math.max(0,amount)),{length,tilt}=belt.userData;
  belt.getObjectByName('BayCloth').scale.y=1+u/length;
  belt.getObjectByName('BayTongue').position.y=-u;
  belt.rotation.set(tilt,0,-.85*u);
}
export function serviceControls(drive){
  const {canvas,camera,ui}=drive.g,root=ui.root;
  const tour=document.createElement('button');
  tour.type='button';tour.textContent='הליכה באוטובוס';
  root.querySelector('#dcMenu').append(tour);
  const pad=document.createElement('div');
  pad.className='walk-stick';pad.hidden=true;
  pad.innerHTML='<span>קדימה</span><i></i><span>חזרה</span>';
  root.append(pad);
  let held=null,grab=null,belt=null;
  const input=val=>{
    const w=drive.bus?.walkround;
    if(w?.manual)w.input=val;
    pad.style.setProperty('--dy',(-val*39)+'px');
  };
  function release(){
    held=grab=null;input(0);pullBelt(belt,0);
  }
  tour.onclick=()=>{
    drive.openMenu(false);
    if(!startWalk(drive.bus,true))return drive.g.toast('עצרו בתחנה והמתינו למעבר פנוי ולסגירת הדלתות');
    if(drive.g.speed?.()!==1)drive.g.setSpeed(1);
    drive.g.toast('גררו את הידית לתנועה או השתמשו בחצים. גרירה על המסך מסובבת את המבט');
    refresh();
  };
  function steer(e){
    if(e.pointerId!==held)return;
    const box=pad.getBoundingClientRect();
    const y=(box.top+box.height/2-e.clientY)/43;
    input(Math.abs(y)<.09?0:Math.max(-1,Math.min(1,y)));
  }
  pad.addEventListener('pointerdown',e=>{
    if(grab||held!==null)return;
    held=e.pointerId;pad.setPointerCapture(held);steer(e);
  });
  pad.addEventListener('pointermove',steer);
  for(const n of ['pointerup','pointercancel','lostpointercapture'])pad.addEventListener(n,e=>{if(e.pointerId===held)release();});
  for(const n of ['keydown','keyup'])addEventListener(n,e=>{
    if(!drive.bus?.walkround?.manual||grab||held!==null)return;
    const v=({KeyW:1,KeyS:-1,ArrowUp:1,ArrowDown:-1})[e.code];
    if(!v)return;
    e.preventDefault();e.stopImmediatePropagation();input(n==='keydown'?v:0);
  },true);
  addEventListener('blur',release);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)release();});
  // Direct picking on the metal fitting in the existing bay, in world space.
  const ray=new Raycaster(),pointer=new Vector2();
  canvas.addEventListener('pointerdown',e=>{
    const walk=drive.bus?.walkround;
    if(!belt||!walk?.manual||walk.input||grab||held!==null||!e.isPrimary)return;
    const r=canvas.getBoundingClientRect();
    pointer.set(2*(e.clientX-r.left)/r.width-1,1-2*(e.clientY-r.top)/r.height);
    const p=belt.getObjectByName('BayTongue').getWorldPosition(new Vector3());
    belt.updateWorldMatrix(true,true);ray.setFromCamera(pointer,camera);
    const centre=belt.localToWorld(new Vector3(0,-belt.userData.length-.015,0));
    if(camera.position.distanceTo(p)>1.65||ray.ray.distanceToPoint(centre)>.065)return;
    grab={id:e.pointerId,x:e.clientX,y:e.clientY,scale:Math.min(r.width,r.height)};
    e.stopImmediatePropagation();canvas.setPointerCapture(e.pointerId);
  },true);
  canvas.addEventListener('pointermove',e=>{
    if(grab?.id!==e.pointerId)return;
    e.stopImmediatePropagation();
    pullBelt(belt,Math.hypot(e.clientX-grab.x,e.clientY-grab.y)/Math.max(1,grab.scale));
  },true);
  for(const n of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(n,e=>{
    if(grab?.id===e.pointerId){e.stopImmediatePropagation();release();}
  },true);
  function refresh(){
    const on=!!drive.bus?.walkround?.manual;
    if(!on&&!pad.hidden)release();
    pad.hidden=!on;
    root.classList.toggle('away',on);
  }
  return {refresh,attach(){
    release();belt=drive.obj.getObjectByName('BayBelt');
    tour.hidden=!hasBay(drive.bus.type)||!drive.obj.getObjectByName('DriverSeatPivot');
    refresh();
  }};
}
