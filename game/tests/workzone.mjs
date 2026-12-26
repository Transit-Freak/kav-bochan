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
const grips=[[-.224,.893],[.224,.893],[0,1.046],[0,1.285]];
const line=new T.Line3(),head=new T.Vector3();
let minClearance=Infinity,maxReach=0;
for(let i=0;i<1800;i++){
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

// Validate actual ground contact, not just the fixed ankle pivots.
for(const foot of feet){
  const bounds=new T.Box3().setFromObject(foot,true);
  assert(Math.abs(bounds.min.y)<1e-6 && bounds.max.y>.16);
  assert(bounds.max.z-bounds.min.z>.27);
}
// Check the shaft, teeth and gravel over complete strokes. Positions are
// measured along the rake's ground track, with the road rotation removed.
const teeth=w.getObjectByName('tines'),stones=w.getObjectByName('gravel');
assert(teeth && stones && teeth.parent===stones.parent);
const m=new T.Matrix4(),v=new T.Vector3(),scale=new T.Vector3(),rot=new T.Quaternion();
function frame(t){
  w.poses[1](t);
  w.updateMatrixWorld(true);
  assert(teeth.getWorldPosition(v).distanceTo(rake.getWorldPosition(point))<1e-6);
  const row=[];
  for(let i=0;i<stones.count;i++){
    stones.getMatrixAt(i,m);m.decompose(v,rot,scale);
    const r=scale.z;
    assert(Math.abs(v.x-.298)<.311);
    assert(v.y>r && v.y<.023+r);
    row.push({x:v.x,z:v.z,r});
  }
  return {row,x:teeth.position.x,y:teeth.position.y,z:teeth.position.z};
}
const initial=frame(0),moved=new Set(),passes=new Set();
let last=initial,held=0;
for(let i=1;i<=1800;i++){
  const cur=frame(i/60);
  const raised=cur.y>.10601 || last.y>.10601;
  if(raised)held++;
  cur.row.forEach((p,j)=>{
    const onTooth=Math.abs(p.x-cur.x)<=.102;
    if(onTooth&&cur.y<.148){
      assert(Math.abs(p.z-cur.z)>=p.r+.012-1e-5,'tooth penetrated stone');
    }
    const delta=p.z-last.row[j].z;
    if(Math.abs(delta)<1e-6)return;
    assert(!raised,'gravel moved while the rake was up');
    const ds=cur.z-last.z;
    assert(delta*ds>0 && Math.abs(delta)<=Math.abs(ds)+1e-6);
    assert(delta<0,'a stone was pushed back');
    assert(Math.abs(p.x-cur.x)<.1,'moved a stone in another strip');
    passes.add(Math.round(cur.x*100)+':'+(i<370?'near':'far'));
    moved.add(j);
    // Either a tine touches the stone or its neighbour is pushing it.
    const sign=Math.sign(ds);
    const direct=Math.abs((p.z-cur.z)*sign-p.r-.012)<1e-5;
    const neighbour=cur.row.some(q=>q!==p && Math.abs(p.x-q.x)<.015 &&
      Math.abs((p.z-q.z)*sign-p.r-q.r)<1e-5);
    assert(direct || neighbour,'stone moved without contact');
  });
  last=cur;
}
assert(held>160);
assert.equal(moved.size,stones.count);
assert.equal(passes.size,6);
for(const t of [13.8,14,18,30,40,62,177,1817])assert.deepEqual(frame(t).row,last.row);
assert(last.row.every((p,i)=>p.z<initial.row[i].z-.032));
assert.deepEqual(frame(13).row,frame(1800).row);
assert.deepEqual(frame(28),frame(1800),'rake must park after grading');
const resumed=frame(2.83);frame(1.51);assert.deepEqual(frame(2.83),resumed);
console.log({gravel:stones.count,held});

eye.position.set(0,1,4);eye.updateMatrixWorld();
w.tick({speed:1},eye,.04);assert(w.t>0);
w.updateMatrixWorld(true);
const frozen=rake.matrixWorld.clone(),time=w.t;
w.tick({speed:0},eye,.06);w.updateMatrixWorld(true);
assert(w.t===time && frozen.equals(rake.matrixWorld));
eye.position.z=180;w.tick({speed:1},eye,.05);assert(!w.team.visible);
assert.equal(w.t,time);
eye.position.z=6;eye.lookAt(0,1,9);eye.updateMatrixWorld();
w.tick({speed:1},eye,.05);assert.equal(w.t,time);
eye.lookAt(0,1,0);eye.updateMatrixWorld();
w.tick({speed:1},eye,.05);assert(w.team.visible && w.t>time);
w.place(null);assert(!w.visible && w.count===0);
w.place({...site,half:6.5,x:25,y:10,ux:0,uy:1});
assert.equal(w.t,0);
assert.equal(teeth.position.z,initial.z);
assert(w.visible && w.position.x===25 && w.position.z===-10 && w.rotation.y===Math.PI/2);
console.log('Workzone layout, hand grips, foot plants, tool clearance, visibility and pause passed.');
