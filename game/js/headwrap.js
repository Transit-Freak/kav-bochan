import * as THREE from 'three';
import {fibreField,loadFibres} from './groom.js';

// One indexed mesh in normalized head coordinates. Crossed bands lie over
// the crown. Their ends tuck into a side knot just behind the left temple.
export function scarfGeo(){
  const pos=[],uv=[],col=[],index=[];
  const pi=Math.PI,sin=Math.sin,cos=Math.cos;
  function panel(cols,rows,fn){
    const start=pos.length/3;
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const [x,y,z,u,v,tone]=fn(i/cols,j/rows);
      pos.push(x,y,z);uv.push(u,v);col.push(tone,tone,tone);
      if(i&&j){
        const d=start+j*(cols+1)+i,b=d-cols-1;
        index.push(b-1,b,d-1,d-1,b,d);
      }
    }
  }
  const edge=(x,z)=>-.19+.34*x**6+.59*Math.max(z,0)**1.55+.035*x-.37*Math.max(-z,0);
  // Pleats radiate out from the gathered end instead of concentric rings.
  panel(56,24,(s,t)=>{
    const a=2*pi*s,x=sin(a),z=cos(a);
    const low=Math.asin(edge(x,z)),v=low+(pi/2-low)*t;
    const wave=sin(8*a+4*t)+.65*cos(13*a-6*t);
    const kink=sin(32*t+2.9*x+z+wave*.46);
    const r=cos(v)*(1.02+.091*sin(pi*t)+.013*wave+.019*kink);
    return [r*x,1.04*sin(v),r*z-.092*t,3*s,2+t,.96+.09*kink+.045*wave];
  });
  for(const side of [-1,1])panel(64,12,(s,t)=>{
    const a=2*pi*s,x=sin(a),z=cos(a);
    const low=Math.asin(edge(x,z))-.037+.117*side*x+.041*side*z;
    const width=.305+.056*side*x+.065*z;
    const v=low+width*t,crest=sin(pi*t);
    const fold=sin(3*pi*t+.9*cos(2*a))*crest;
    const r=cos(v)*(1.085+(side===1?.062:0)+.032*fold+.047*crest+.012*cos(6*a+3*t)
      -(t===0?.103:0)-(t===1?.068:0));
    return [r*x,sin(v),r*z-.019*t,4*s,t,1.16+.28*fold+.12*crest-(t===0||t===1?.36:0)];
  });
  // Wide pinched ends, tapered and curled back at the hem.
  for(const side of [-1,1])panel(12,12,(s,t)=>{
    const w=2*s-1,fold=sin(7*w+1.9*t);
    const r=(.091+.092*sin(pi*t)+.022*t)*w;
    const x=-1.01-.134*sin(pi*t)+.12*t*t+.061*fold-.067*side;
    const y=.18-(.91+.125*side)*t+(side*w*.114+.055*w*w)*t*t;
    const z=-.25-.27*t+side*.14*t+r;
    return [x,y,z,t*1.38,s,.94+.19*fold+.13*side];
  });
  // Two overlapping loops and the cinch that holds them together.
  for(const part of [-1,1,0])panel(22,12,(s,t)=>{
    const a=2*pi*s,b=pi*(t-.5),r=cos(b);
    const gather=.051*cos(5*a+3*b);
    const x=-1.024+(.214+gather)*r*sin(a);
    const y=.212+part*.112+sin(b)*(part?.152:.195)+part*.13*r*cos(a);
    const z=-.185+part*.102+r*cos(a)*(part?.303:.135);
    return [x-(part?0:.046),y,z,s,2+t,(part?1.14:1.38)+gather*3];
  });
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new THREE.Float32BufferAttribute(col,3));
  g.setIndex(index);g.computeVertexNormals();g.computeBoundingSphere();
  return g;
}

export function accessoryMaterial(kind){
  const wrap=kind==='scarf';
  const m=new THREE.MeshLambertMaterial({
    color:0xffffff,side:kind==='box'?THREE.FrontSide:THREE.DoubleSide,vertexColors:wrap
  });
  if(!wrap)return m;
  loadFibres();
  m.onBeforeCompile=shader=>{
    shader.uniforms.scarfThread=fibreField;
    shader.vertexShader='varying vec2 wrapUV;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nwrapUV=uv;');
    shader.fragmentShader='uniform sampler2D scarfThread; varying vec2 wrapUV;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 weave=texture2D(scarfThread,wrapUV*vec2(2.5,.68)).rg;
      float fibre=.86+dot(weave,vec2(.19,.09));
      float v=wrapUV.y;
      float aa=clamp(fwidth(v)*.65,.003,.08);
      float line=min(abs(v-.18),abs(v-.253));
      float piping=1.-smoothstep(.007,.012+aa,line);
      float stitch=1.-smoothstep(.003,.01+aa,abs(v-.86));
      float fade=1.-smoothstep(.016,.085,aa);
      diffuseColor.rgb*=fibre*1.26;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.53,.25),fade*(.66*piping+.28*stitch));
    `);
  };
  m.customProgramCacheKey=()=> 'woven-headwrap-1';
  return m;
}
