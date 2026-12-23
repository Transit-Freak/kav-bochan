import {Vector3, MathUtils} from 'three';
const {clamp,degToRad,radToDeg}=MathUtils;
const ease=(current,want,rate,dt)=>current+(want-current)*-Math.expm1(-rate*Math.min(dt,.12));
export function lens(camera,inspector=false){
  const vf=2*radToDeg(Math.atan(Math.tan(degToRad(inspector?40:39))/camera.aspect));
  const fov=clamp(vf,inspector?66:69,inspector?93:96);
  if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
}

// Drag to glance. Releasing the windshield returns the view gently to the road.
// While on foot the player can keep looking at a passenger until the next step.
export function cabView(cm){
  const canvas=cm.game.renderer?.domElement;
  let drag,pan=0,tilt=0,yaw=0,pitch=0,onFoot=false,previous;
  const reset=()=>{drag=null;pan=tilt=0;};
  canvas?.addEventListener('pointerdown',e=>{
    if(cm.current!=='driver'||!e.isPrimary||e.button!==0)return;
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,pan:yaw,tilt:pitch};
    canvas.setPointerCapture?.(e.pointerId);
  });
  canvas?.addEventListener('pointermove',e=>{
    if(drag?.id!==e.pointerId)return;
    const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
    if(!drag.moved&&Math.abs(dx)+Math.abs(dy)<6)return;
    drag.moved=true;
    const scale=2.9/Math.min(900,Math.max(340,canvas.clientWidth));
    pan=clamp(drag.pan-dx*scale,-1.55,1.55);
    tilt=clamp(drag.tilt-dy*scale,-.59,.58);
  });
  const release=e=>{if(e.pointerId!==drag?.id)return;drag=null;if(!onFoot)reset();};
  canvas?.addEventListener('lostpointercapture',release);
  canvas?.addEventListener('pointercancel',release);
  canvas?.addEventListener('pointerup',release);
  canvas?.addEventListener('dblclick',reset);
  const dir=new Vector3();
  const focus=new Vector3();
  let following=false;
  return {
    clear(){reset();previous=null;yaw=pitch=0;following=onFoot=false;},
    update(P,T,view,dt){
      onFoot=!!view;
      if(previous!==view?.limit){reset();previous=view?.limit;}
      yaw=ease(yaw,pan,15,dt);pitch=ease(pitch,tilt,15,dt);
      if(view){
        P.copy(view.eye);
        dir.copy(view.forward);
        if(!following)focus.copy(dir);
        focus.lerp(dir,-Math.expm1(-Math.min(dt,.15)*12)).normalize();
        T.copy(P).addScaledVector(focus,3);
      }
      following=onFoot;
      if(Math.abs(yaw)+Math.abs(pitch)<.0001)return;
      dir.subVectors(T,P);
      const length=dir.length();
      const a=Math.atan2(dir.x,dir.z)+yaw;
      const b=clamp(Math.asin(clamp(dir.y/length,-1,1))+pitch,-1.39,1.18);
      dir.set(Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b));
      T.copy(P).addScaledVector(dir,length);
    }
  };
}

// The inspector's eye stays on the collision-tested path. Only the look
// direction and vertical gait change. No drift during a ticket scan.
export function aisleView(fp,c,P,T,dt,blocked){
  lens(c,true);
  const before=fp.eyeTravel??fp.s;
  fp.eyeTravel=fp.s;
  const distance=Math.min(.16,Math.abs(fp.s-before));
  const weight=blocked?0:clamp(distance/Math.max(dt,.001)/1.2,0,1);
  fp.gaitWeight=ease(fp.gaitWeight||0,weight,10,dt);
  fp.gaitPhase=(fp.gaitPhase||0)+distance*10.2;
  const w=blocked?0:fp.gaitWeight;
  const rise=.009*w*Math.sin(fp.gaitPhase);
  P.y+=rise;T.y+=rise;
  if(blocked||!fp.eyeDirection){
    (fp.eyeDirection ||= new Vector3()).subVectors(T,P);
    return;
  }
  const desired=(fp.desired ||= new Vector3()).subVectors(T,P);
  fp.eyeDirection.lerp(desired,-Math.expm1(-Math.min(.15,dt)*19));
  T.copy(P).add(fp.eyeDirection);
}
