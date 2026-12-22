import * as THREE from 'three';
import {makeEyes} from './facialMesh.js';

// Shared low-resolution socket surfaces for rigid poses. Each pose transforms
// them once. The shader animates individual people without extra scene nodes.
const shapes=new WeakMap();
export function poseEyes(mesh,origin){
  const base=mesh.geometry,fit=base.userData.portrait;
  if(!fit?.globe || !fit.lidTint || !fit.sockets?.every(Boolean) || !mesh.skeleton)return null;
  const joint=base.attributes.skinIndex.getX(fit.sockets[0].anchor);
  const bone=mesh.skeleton.bones[joint];
  if(!bone || fit.sockets.some(s=>base.attributes.skinIndex.getX(s.anchor)!==joint))return null;
  if(!shapes.has(base))shapes.set(base,makeEyes(base,true));
  const shape=shapes.get(base);
  const transform=new THREE.Matrix4().makeTranslation(-origin.x,-origin.y,-origin.z)
    .multiply(mesh.matrixWorld).multiply(mesh.bindMatrixInverse)
    .multiply(bone.matrixWorld).multiply(mesh.skeleton.boneInverses[joint]).multiply(mesh.bindMatrix);
  const rot=new THREE.Matrix3().setFromMatrix4(transform);
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',shape.attributes.position.clone().applyMatrix4(transform));
  g.setAttribute('normal',shape.attributes.normal.clone().applyNormalMatrix(new THREE.Matrix3().getNormalMatrix(transform)));
  for(const key of ['uv','vest'])g.setAttribute(key,shape.attributes[key]);
  g.setAttribute('lidShift',shape.morphAttributes.position[0].clone().applyMatrix3(rot));
  g.setAttribute('eyeShift',shape.morphAttributes.position[1].clone().applyMatrix3(rot));
  g.setIndex(shape.index);
  return g;
}

export function eyeAnimation(shader,clock){
  shader.uniforms.passengerSeconds=clock;
  shader.vertexShader=`
#ifdef USE_INSTANCING
  attribute vec3 lidShift;
  attribute vec3 eyeShift;
  uniform float passengerSeconds;
#endif
`+shader.vertexShader.replace('#include <begin_vertex>',`
#include <begin_vertex>
#ifdef USE_INSTANCING
  vec4 baseEye=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
  if(dot(baseEye.xyz,baseEye.xyz)<100.){
    // A stable offset is encoded in the green instance channel by tint().
    float delay=0.;
    #ifdef USE_INSTANCING_COLOR
      delay=clamp(instanceColor.g-1.,0.,1.);
    #endif
    float phase=mod(passengerSeconds+delay*5.,3.2+delay*2.);
    float shut=smoothstep(0.,.09,phase)-smoothstep(.09,.22,phase);
    float t=mod(passengerSeconds*(.91+delay*.15)+delay*13.,4.3);
    float glance=(smoothstep(.10,.23,t)-smoothstep(.91,1.04,t))*(delay>.5 ? .56 : -.56);
    transformed+=lidShift*shut+eyeShift*(glance*(1.-shut));
  }
#endif
`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
// The instance color carries a blink offset. The iris and eyelid set their own colors.
`);
}
