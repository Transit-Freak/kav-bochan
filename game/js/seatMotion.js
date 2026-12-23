import * as T from 'three';

// A single offset attribute for each batch of seated passengers. The same
// offset is used at the head and for rigid accessories. There is no extra
// draw pass. Wheelchairs, feet, card reaches and standing grips use the
// original meshes and materials.
const copies=new WeakMap();
export function seatMaterial(original){
  if(copies.has(original))return copies.get(original);
  const m=original.clone();
  m.customProgramCacheKey=()=>original.customProgramCacheKey()+'-seated-v1';
  m.onBeforeCompile=(shader,renderer)=>{
    original.onBeforeCompile(shader,renderer);
    shader.vertexShader='attribute vec3 seatOffset;\n'+shader.vertexShader.replace(
      '#include <morphtarget_vertex>',
      `#include <morphtarget_vertex>
       transformed += seatOffset * smoothstep(.705, .994, position.y);`);
  };
  copies.set(original,m);
  return m;
}

export function bodyOffset(out,ob,id,t,presence,quality){
  if(!quality||!presence||ob.bus.access||ob.bus.walkround||ob.bus.chair?.id===id)
    return out.set(0,0,0);
  const seed=(id*.618034)%1;
  const inhaling=Math.sin(t*(1.22+seed*.44)+id*2.33);
  const breath=.0022*inhaling;
  const speaking=ob.talk?.speaker===id;
  const listening=ob.talk?.listener===id;
  const nod=speaking ? .0038*Math.sin(7.2*t+seed):listening ? .0028*Math.sin(3.6*t+seed):0;
  const transfer=.003*Math.sin(.56*t+13*seed);
  const x=transfer-.011*(ob.corner||0);
  const z=.021*(ob.braking||0)+breath+.003+Math.abs(nod);
  return out.set(x,breath+nod,z).multiplyScalar(presence);
}
