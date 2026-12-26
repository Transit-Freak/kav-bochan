import {MathUtils} from 'three';
const smooth=MathUtils.smoothstep;

// Millimetres in the rig's bind pose. Positive lid offsets open a narrowed
// upper lid. Lip depth is relative to each model's nose and chin in profile.
const rest=[
  {brow:3.3,lid:1.55,depth:1.3,corner:4.65},
  {brow:1.1,lid:-.78,depth:5.4,corner:3.8},
  {brow:1.3,lid:.35,depth:5.5,corner:4.0},
  {brow:1.1,lid:-.5,depth:4.2,corner:1.9},
  {brow:3.7,lid:2.05,depth:.5,corner:3.1},
  {brow:1.4,lid:-.8,depth:1.6,corner:2.9},
  {brow:1.7,lid:-.3,depth:2.1,corner:3.1},
  {brow:1.1,lid:-.87,depth:7.2,corner:4.1},
  {brow:3.1,lid:1.5,depth:1.1,corner:3.5}
];

export function expressionFor(file){
  return rest[Number(/person_([0-8])$/.exec(file||'')?.[1])];
}

// Apply exactly the same deformation to the lip shell and the adjoining skin.
// Do not move the nose, chin tip, eyeball, or vertices behind the face.
export function relaxFace(geo,fit,profile){
  const {eyeY,eyeZ,eyeX,mouthX,mouthY,half}=fit;
  const {brow,lid,depth,corner}=profile;
  const {position:p,normal:n}=geo.attributes;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i)-eyeZ;
    const ax=Math.abs(x),dy=y-eyeY;
    if(ax>.078||dy>.052||dy<-.132||z<-.052)continue;
    const front=smooth(z,-.049,-.011);
    const u=Math.abs(x-mouthX)/half,v=(y-mouthY)/(eyeY-mouthY);
    const area=(1-smooth(u,.18,1.8))*front;
    const contour=area*(1-smooth(Math.abs(v),.108,v>0?.43:.55));
    const upper=area*smooth(v,.015,.12)*(1-smooth(v,.19,.31));
    const corners=Math.exp(-((u-1)**2)*3.2-v*v*15)*front;
    // Ease the inner ridge into the forehead and lift the upper socket.
    const inner=(1-smooth(ax,.011,.046))*front;
    const ridge=inner*smooth(dy,.002,.014)*(1-smooth(dy,.024,.052));
    const lidWeight=(1-smooth(Math.abs(ax-eyeX),.004,.019))*
      smooth(dy,-.003,0)*(1-smooth(dy,.006,.014))*front;
    const lower=(1-smooth(Math.abs(ax-eyeX),.005,.018))*
      smooth(dy,-.015,-.008)*(1-smooth(dy,-.005,-.002))*front;
    const cheek=smooth(ax,.017,.038)*(1-smooth(ax,.044,.064))*
      Math.exp(-(((dy+.035)/.019)**2))*front;
    // The silver-haired rig has its left corner higher than its right.
    // Level the adjoining cheek together with the outer lip loop.
    const balance=profile===rest[3] ? .95*(x-mouthX)/half : 0;
    const lift=(corner+.95+balance)*corners+brow*ridge+lid*lidWeight+.65*lower+1.25*cheek;
    // Soften the baked furrow and the deep shadow under the brow without
    // washing out the rest of the forehead or the age lines at the temples.
    const soften=front*(1-smooth(ax,.011,.049))*smooth(dy,.001,.009)*
      (1-smooth(dy,.021,.044))*(.26+.105*brow);
    if(soften>0){
      const nx=n.getX(i)*(1-soften)+soften*x*5,ny=n.getY(i)*(1-soften)+.08*soften;
      const nz=n.getZ(i)*(1-soften)+soften,len=Math.hypot(nx,ny,nz)||1;
      n.setXYZ(i,nx/len,ny/len,nz/len);
    }
    // Relax the pinched normals around the corners on both adjoining
    // surfaces, keeping the same tangent on either side of the border.
    const rim=area*smooth(u,.26,.76)*(1-smooth(Math.abs(v),.09,.26));
    const roll=area*smooth(-v,.06,.16)*(1-smooth(-v,.16,.29));
    const ease=Math.max(rim,roll)*.8;
    if(ease>0){
      const nx=n.getX(i)*(1-ease)+ease*(x-mouthX)*20;
      const ny=n.getY(i)*(1-ease)+ease*Math.max(-.24,.88*v);
      const nz=n.getZ(i)*(1-ease)+ease*.86,len=Math.hypot(nx,ny,nz)||1;
      n.setXYZ(i,nx/len,ny/len,nz/len);
    }
    p.setXYZ(i,x+Math.sign(x-mouthX)*.0007*corners,
      y+.001*lift,eyeZ+z-.001*(depth*(contour+.19*upper)+.7*brow*ridge+.9*corners-.65*cheek));
  }
  n.needsUpdate=true;
}

// Height at the seam and lower/upper rolls, then depth from the
// corners in mm. Keep each portrait's individual profile in repose.
const lipShape=[
  [-1.1,5,3.8,15.8],[-2.3,4.2,2.7,11.3],[-1.6,6.7,4.7,14.8],
  [-4.45,4.25,2.5,11.9], [.3,4.8,3,13], [-2.5,4.6,3.5,12.8],
  [-2.5,4.7,3.5,14.7], [2,6.3,4.8,9.4],[-2.6,4.9,3.3,16.2]
];

// Find the outer cheek border on the shipped rigs. Weld UV splits for
// this traversal only. The second loop belongs to the inside of the mouth.
function lipRim(geo){
  const p=geo.attributes.position,indices=geo.index.array;
  const vertices=new Map(),edges=new Map();
  const welded=Array.from({length:p.count},(_,i)=>{
    const key=[p.getX(i),p.getY(i),p.getZ(i)].join();
    if(!vertices.has(key))vertices.set(key,i);
    return vertices.get(key);
  });
  for(let i=0;i<indices.length;i+=3)for(let j=0;j<3;j++){
    const a=welded[indices[i+j]],b=welded[indices[i+(j+1)%3]];
    const key=Math.min(a,b)*p.count+Math.max(a,b);
    if(!edges.delete(key))edges.set(key,[a,b]);
  }
  const next=new Map(edges.values());
  if(next.size!==edges.size)return;
  let best=-Infinity,rim;
  while(next.size){
    const loop=[],start=next.keys().next().value;
    let k=start,depth=0;
    do{
      if(!next.has(k))return;
      loop.push(k);depth+=p.getZ(k);
      const following=next.get(k);
      next.delete(k);k=following;
    }while(k!==start);
    if(depth/loop.length>best){best=depth/loop.length;rim=loop;}
  }
  return rim;
}

// Share one seam through every blend shape. Preserve the original borders,
// rig and draw call. Reuse the hidden interior vertices for the new surface.
export function closeLips(geo,fit){
  const {position:p,normal:n,uv,skinWeight,skinIndex}=geo.attributes;
  const id=rest.indexOf(fit.expression),shape=lipShape[id];
  if(!shape||!geo.index||!uv||!skinWeight||!skinIndex)return;
  const loop=lipRim(geo);
  const cols=14;
  if(!loop||loop.length!==[15,15,16,17,15,14,16,15,12][id]||p.count<loop.length+3*(cols-1))return;
  const lo=loop.reduce((a,b)=>p.getX(a)<p.getX(b)?a:b);
  const hi=loop.reduce((a,b)=>p.getX(a)>p.getX(b)?a:b);

  const order=loop.slice(loop.indexOf(lo)).concat(loop.slice(0,loop.indexOf(lo)));
  const bottom=order.slice(0,order.indexOf(hi)+1),top=order.slice(order.indexOf(hi)).concat(lo).reverse();
  const rim=new Set(loop),idx=[];
  // Clip overhanging corners before joining the rows from left to right.
  for(const row of [bottom,top]){
    const sign=row===bottom ? 1 : -1;
    for(let j=1;j<row.length-1;j++){
      const a=row[j-1],b=row[j],c=row[j+1];
      if(p.getX(b)-p.getX(a)>.0001&&p.getX(c)-p.getX(b)>.0001)continue;
      const area=(p.getX(b)-p.getX(a))*(p.getY(c)-p.getY(a))-
        (p.getX(c)-p.getX(a))*(p.getY(b)-p.getY(a));
      if(sign*area<=0)continue;
      if(sign>0)idx.push(a,b,c);else idx.push(c,b,a);
      row.splice(j--,1);
    }
  }
  if(bottom.length<4||top.length<4)return;
  // A few outlines end on the cheek or the lower roll instead of
  // the actual corner. Cap that triangle without moving the skin.
  if(id===0||id===5||id===7){
    idx.push(top[1],bottom[0],bottom[1]);
    top.shift();bottom[0]=top[0];
  }
  if(id===0||id===1||id===5){
    idx.push(bottom.at(-2),bottom.at(-1),top.at(-2));
    top.pop();bottom[bottom.length-1]=top.at(-1);
  }
  if(top.length<3)return;
  const start=top[0],end=top.at(-1);
  const left=p.getX(start),right=p.getX(end);
  if(left>-.02||right<.02)return;
  const [center,lower,upper,projection]=shape;
  let next=0;
  const rows=[bottom];
  for(const band of [-1,0,1]){
    const row=[start];
    for(let i=1;i<cols;i++){
      while(rim.has(next))next++;
      const k=next++,s=i/cols,u=2*s-1,d=1-u*u;
      const x=left+(right-left)*s;
      const baseY=p.getY(start)*(1-s)+p.getY(end)*s;
      const baseZ=p.getZ(start)*(1-s)+p.getZ(end)*s;
      const y=baseY+d*(fit.mouthY-baseY+.001*center+.00042*Math.cos(7*u));
      const z=baseZ+d*.001*projection;
      const height=band<0 ? -.001*lower : band>0 ? .001*upper : 0;
      // Keep a soft lower roll beneath a shallow closed seam.
      const depth=id===3 ? (band<0 ? .00069 : band>0 ? .00115 : 0)
        : (band<0 ? .00025 : band>0 ? .0025 : 0);
      p.setXYZ(k,x,y+height*d,z+depth*d);
      const nx=.59*u;
      const ny=id===3 ? (band===0 ? -.31 : band>0 ? -.145 : .14)*d
        : (band===0 ? -.56 : band>0 ? -.28 : .025)*d;
      n.setXYZ(k,nx,ny,Math.sqrt(1-nx*nx-ny*ny));
      uv.setXY(k,.911-band*.006,.517-.022*u);
      skinWeight.copyAt(k,skinWeight,start);skinIndex.copyAt(k,skinIndex,start);
      row.push(k);
    }
    row.push(end);rows.push(row);
  }
  rows.push(top);
  // Join unequal row lengths in order, with a single vertex at each corner.
  for(let j=1;j<rows.length;j++){
    const a=rows[j-1],b=rows[j];
    let u=1,v=1;
    idx.push(start,a[u],b[v]);
    while(u<a.length-2||v<b.length-2){
      if(v===b.length-2||(u<a.length-2&&p.getX(a[u+1])<p.getX(b[v+1]))){
        idx.push(a[u],a[u+1],b[v]);u++;
      }else{
        idx.push(a[u],b[v+1],b[v]);v++;
      }
    }
    idx.push(a[u],end,b[v]);
  }
  geo.setIndex(idx);
  for(const a of [p,n,uv,skinWeight,skinIndex])a.needsUpdate=true;
}
