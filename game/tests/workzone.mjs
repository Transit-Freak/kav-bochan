// Run from game/ with Node 22.15+.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {registerHooks} from 'node:module';
const root=pathToFileURL(process.cwd()+'/');
registerHooks({resolve(spec,ctx,next){
  if(spec==='three'||spec.startsWith('three/addons/')){
    const f=spec==='three'?'three/three.module.min.js':spec;
    return {shortCircuit:true,url:new URL('vendor/'+f,root).href};
  }
  return next(spec,ctx);
}});
const req=f=>import(new URL('js/'+f+'.js',root)),T=await import('three');
const {WorkZone}=await req('workzone');
const w=new WorkZone([]),site={x:0,y:0,ux:1,uy:0};
const eye=new T.PerspectiveCamera(),point=new T.Vector3();
for(const half of [2.5,3,3.18,3.5,4.5,6.5]){
  w.place({...site,half});
  const box=new T.Box3().setFromObject(w,true);
  assert(box.min.z>=-half && box.max.z<=half);
  assert(box.min.x>-5 && box.max.x<5);
  assert.equal(!!w.getObjectByName('excavator'),half>=3.18);
  assert.equal(w.poses.length,2);
}
const feet=w.getObjectsByProperty('name','boot'),hands=w.getObjectsByProperty('name','glove');
const rake=w.getObjectByName('rake'),hammer=w.getObjectByName('breaker');
const planted=feet.map(o=>o.getWorldPosition(new T.Vector3()));
assert.equal(planted.length,4);
assert.equal(hands.length,4);
const grips=[[-.224,.893],[.224,.893],[0,1.005],[0,1.285]];
const line=new T.Line3(),head=new T.Vector3();
let minClearance=Infinity,maxReach=0;
for(let i=0;i<720;i++){
  for(const pose of w.poses)maxReach=Math.max(maxReach,pose(i/60));
  w.updateMatrixWorld(true);
  for(let j=0;j<4;j++){
    assert(feet[j].getWorldPosition(point).distanceTo(planted[j])<1e-6);
    assert(Math.abs(point.y-.107)<1e-6);
    const tool=j<2?hammer:rake;
    point.set(...grips[j],0).applyMatrix4(tool.matrixWorld);
    assert(point.distanceTo(hands[j].getWorldPosition(new T.Vector3()))<1e-6);
  }
  line.start.set(0,0,0).applyMatrix4(rake.matrixWorld);
  line.end.set(0,1.56,0).applyMatrix4(rake.matrixWorld);
  rake.parent.getObjectByName('head').getWorldPosition(head);
  minClearance=Math.min(minClearance,line.closestPointToPoint(head,true,point).distanceTo(head));
  assert(line.start.z>.055 && line.start.z<1.22 && line.start.x<-.94 && line.start.x>-2.55);
  point.set(0,-.052,0).applyMatrix4(hammer.matrixWorld);
  assert(point.y<.02 && Math.abs(point.z-.055)<.05);
}
console.log({minClearance,maxReach});
assert(maxReach<1);
assert(minClearance>.2);
w.tick({speed:1},eye,.04);
w.updateMatrixWorld(true);
const frozen=rake.matrixWorld.clone(),time=w.t;
w.tick({speed:0},eye,.06);w.updateMatrixWorld(true);
assert(w.t===time && frozen.equals(rake.matrixWorld));
eye.position.z=180;w.tick({speed:1},eye,.05);assert(!w.team.visible);
eye.position.z=2;w.tick({speed:1},eye,.05);assert(w.team.visible);
w.place(null);assert(!w.visible && w.count===0);
w.place({...site,half:6.5,x:25,y:10,ux:0,uy:1});
assert(w.visible && w.position.x===25 && w.position.z===-10 && w.rotation.y===Math.PI/2);
console.log('Workzone layout, hand grips, foot plants, tool clearance, visibility and pause passed.');
