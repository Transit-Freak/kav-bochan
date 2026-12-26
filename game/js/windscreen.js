import * as T from 'three';

// One transparent batch anchored to the glass, behind the 3D wiper blades.
// The same pivot, sweep and blade length drive both the model and its clean arc.
export const pivots=[.42,-.38],bladeLength=.78;
export function wiped(x,y,previous,current){
  const h=y-1.29;
  if(h<=0)return false;
  for(const pivot of pivots){
    const dx=x-pivot,r=Math.hypot(dx,h),a=Math.atan2(dx,h);
    if(r<=bladeLength&&a>=Math.min(previous,current)-.025&&a<=Math.max(previous,current)+.025)return true;
  }
  return false;
}

export function droplets(){
  const c=document.createElement('canvas');c.width=c.height=32;
  const ctx=c.getContext('2d'),g=ctx.createRadialGradient(13,11,1,16,16,15);
  for(const [at,color] of [[0,'#ffffffdd'],[.19,'#b3d8eb50'],[.6,'#8293b03a'],[.8,'#e2faffac'],[1,'#ffffff00']])g.addColorStop(at,color);
  ctx.fillStyle=g;ctx.fillRect(0,0,32,32);
  const tex=new T.CanvasTexture(c),geo=new T.BufferGeometry(),points=new T.Points(geo,
    new T.PointsMaterial({map:tex,size:.025,opacity:.61,transparent:true,depthWrite:false,toneMapped:false}));
  points.name='ScreenRain';points.frustumCulled=false;points.renderOrder=5;
  const p=new T.BufferAttribute(new Float32Array(3*260),3).setUsage(T.DynamicDrawUsage);
  geo.setAttribute('position',p);
  const drops=Array.from({length:p.count},(_,i)=>({
    x:(i*1.337%2.27)-1.135,y:1.32+i*.391%1.36,until:0
  }));
  let last=null,t=0,drawAt=0;
  return (root,angle,dt,economy)=>{
    if(!root){points.removeFromParent();last=null;return;}
    if(root!==points.parent){root.add(points);last=null;}
    t+=dt;
    if(t<drawAt&&last!==null)return;
    drawAt=t+(economy?1/16:1/30);
    const count=economy?110:drops.length;
    let n=0;
    for(let i=0;i<count;i++){
      const d=drops[i];
      if(last!==null&&last!==angle&&wiped(d.x,d.y,last,angle))d.until=t+.8+(i%13)*.16;
      if(d.until>t)continue;
      const y=d.y-.056*((t*.35+i*.81)%1)**3;
      p.setXYZ(n++,d.x,y,6.083-(y-1.29)*.08);
    }
    geo.setDrawRange(0,n);p.needsUpdate=true;last=angle;
  };
}
