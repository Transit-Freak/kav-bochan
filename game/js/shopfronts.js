import * as T from 'three';
import {keep} from './texkeep.js';

// One shared sign atlas. Pack all shop signs in a streamed block into one mesh.
const shops=[
  ['לחם השכונה','#743a2e'],['פרחים','#365b4b'],['ספרים','#37506c'],
  ['קפה ברחוב','#44322c'],['ירקות ופירות','#396337'],['המכולת','#185969'],
  ['גלידה','#9b4453'],['אופניים','#253d68']
];
let atlas;
function lettering(){
  if(atlas)return atlas;
  const c=document.createElement('canvas');c.width=512;c.height=1024;
  const x=c.getContext('2d');
  x.direction='rtl';x.textAlign='center';x.textBaseline='middle';
  x.font='bold 71px Heebo, Arial, sans-serif';
  shops.forEach(([name,bg],i)=>{
    const y=128*i;
    x.fillStyle=bg;x.fillRect(0,y,512,128);
    x.fillStyle='#ffdfa3';x.fillRect(19,y+16,474,3);x.fillRect(19,y+109,474,3);
    x.fillStyle='#fff7df';x.fillText(name,256,y+69,430);
  });
  atlas=keep(new T.CanvasTexture(c));atlas.colorSpace=T.SRGBColorSpace;atlas.anisotropy=2;
  return atlas;
}
export function shopfronts(node,list){
  if(!list.length)return;
  const pos=[],uv=[],indices=[];
  for(const [x,y,z,w,a,id] of list){
    const i=pos.length/3;
    for(const v of [-1,1])for(const u of [-1,1]){
      pos.push(x+Math.cos(a)*u*w/2,y+v*.29,z-Math.sin(a)*u*w/2);
      uv.push(.5+u*.487,1-(id+.5-.46*v)/8);
    }
    indices.push(i,i+1,i+2,i+1,i+3,i+2);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geo.setIndex(indices);geo.computeVertexNormals();
  const tex=lettering();
  const signs=new T.Mesh(geo,new T.MeshLambertMaterial({map:tex,emissiveMap:tex,emissive:0xffffff,emissiveIntensity:.26}));
  signs.name='Storefronts';node.add(signs);
}
