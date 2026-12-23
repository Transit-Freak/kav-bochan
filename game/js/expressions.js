import {MathUtils} from 'three';
const smooth=MathUtils.smoothstep;

// Millimetres in the rig's bind pose. Positive lid offsets open a narrowed
// upper lid. Lip depth is relative to each model's nose and chin in profile.
const rest=[
  {brow:3.3,lid:1.55,depth:1.3,corner:4.65},
  {brow:1.1,lid:-.42,depth:2.9,corner:3.15},
  {brow:1.3,lid:.35,depth:5.5,corner:4.0},
  {brow:1.1,lid:-.25,depth:2.1,corner:2.8},
  {brow:3.7,lid:2.05,depth:.5,corner:5.0},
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
    const lift=(corner+.95)*corners+brow*ridge+lid*lidWeight+.65*lower+1.25*cheek;
    // Soften the baked furrow and the deep shadow under the brow without
    // washing out the rest of the forehead or the age lines at the temples.
    const soften=front*(1-smooth(ax,.011,.049))*smooth(dy,.001,.009)*
      (1-smooth(dy,.021,.044))*(.26+.105*brow);
    if(soften>0){
      const nx=n.getX(i)*(1-soften)+soften*x*5,ny=n.getY(i)*(1-soften)+.08*soften;
      const nz=n.getZ(i)*(1-soften)+soften,len=Math.hypot(nx,ny,nz)||1;
      n.setXYZ(i,nx/len,ny/len,nz/len);
    }
    p.setXYZ(i,x+Math.sign(x-mouthX)*.0007*corners,
      y+.001*lift,eyeZ+z-.001*(depth*(contour+.19*upper)+.7*brow*ridge+.9*corners-.65*cheek));
  }
  n.needsUpdate=true;
}
