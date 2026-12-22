// All coordinates are measured once on the idle rig. The same field follows
// animated sleeves, the seated geometry and the standing instanced meshes.
export const fabricFunctions=`
uniform sampler2D threadField;
float wovenStripe(float t, float duty, float footprint) {
  float d = abs(fract(t + .5 - .5*duty) - .5);
  float aa = clamp(.5 * footprint, .001, .24);
  return mix(1. - smoothstep(.5*duty-aa, .5*duty+aa, d), duty, smoothstep(.25,.88,footprint));
}
`;

export const fabricFinish=`
// Short sleeves use the forearm surface for skin. Keep it clear of weave.
float zone = floor(vVest.x + .01);
bool bare = zone > 2.5 && zone < 3.5 &&
  ((inspF > 2.5 && inspF < 9.5) || (inspF > 9.5 && code.g >= 60.));
float nearCloth = 1. - smoothstep(.002, .016, max(texelSize.x,texelSize.y));
vec2 threadUV = vVest.yz*vec2(5.3,8.1);
vec2 gradX=dFdx(threadUV), gradY=dFdy(threadUV);
if(!bare && nearCloth > .001) {
  vec2 st = vVest.yz;
  vec2 thread = textureGrad(threadField,threadUV,gradX,gradY).rg - .5;
  float shade = .14*thread.g + .055*thread.r;
  if(zone > .5 && zone < 2.5){
    float side = abs(st.x);
    float height = st.y / max(.2, vTop);
    float gathered = (1.-smoothstep(.13,.48,height)) * smoothstep(.0,.1,height);
    float arm = smoothstep(.074,.17,side) * smoothstep(.35,.68,height);
    float fold = st.y + .28*side + .012*sin(19.*st.x - 6.*st.y);
    shade += gathered*(.104*sin(108.*fold) + .052*sin(175.*fold+.46));
    shade += arm*(.082*sin(86.*(st.y-.76*side)) + .043*sin(145.*fold));
    // Two soft creases from the front of the shoulder into the armpit.
    float seam = side + .043*height - .197;
    shade -= .16*arm*(1.-smoothstep(.001,.007,abs(seam)));
    shade += .08*arm*(1.-smoothstep(.001,.004,abs(seam-.006)));
  }
  diffuseColor.rgb *= 1.+nearCloth*shade;
}
`;
