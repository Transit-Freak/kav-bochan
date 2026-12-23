// Node 22.15+. Run from the game directory with node tests/route-editor.mjs.
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import {matchesStop,segmentAt,legPoints,alongLeg,slotText} from '../js/stopGuide.js';
import {Polyline,RoadGraph} from '../js/graph.js';

const stops=[{x:0,y:0,name:'מסוף'},{x:60,y:0,name:'רש"י / סאן דייגו',code:'14827'},{x:100,y:0,name:'מרכז'}];
assert(matchesStop(stops[1],'רשי  סאן',1));
assert(matchesStop(stops[1],'14827',1));
assert(matchesStop(stops[1],'2',1));
assert(!matchesStop(stops[1],'עירייה',1));
assert(slotText(stops,0).includes(stops[0].name));
assert(slotText(stops,3).includes(stops[2].name));
assert(slotText(stops,1).includes('2.'));
const route={poly:new Polyline([[0,0],[100,0],[100,30],[0,30]]),stopS:[0,60,100,230]};
assert.equal(segmentAt(route,32,1,3).at,1);
assert.equal(segmentAt(route,72,1,3).at,2);
assert.equal(segmentAt(route,72,29,3).at,3);
assert.equal(segmentAt(route,72,15,3),null);
assert.deepEqual(legPoints(route,2),[[60,0],[100,0]]);
const east={x:83,y:2,tx:1,ty:0},west={...east,tx:-1};
assert.deepEqual(alongLeg(legPoints(route,2),[west,east],s=>s),[east]);
registerHooks({resolve(id,ctx,next){
  if(id==='three'||id.startsWith('three/addons/')){
    const path=id==='three'?'three/three.module.min.js':id;
    return {shortCircuit:true,url:new URL('../vendor/'+path,import.meta.url).href};
  }
  return next(id,ctx);
}});
const {parseCity}=await import('../js/world.js');
const {computeRoute}=await import('../js/lines.js');
const {assignRoadWidths,stopFrame}=await import('../js/stops.js');
const read=name=>JSON.parse(readFileSync(new URL('../world/'+name+'.json',import.meta.url)));
const city=parseCity(read('city')),graph=new RoadGraph(city);
assignRoadWidths(city,graph);
const lookup=new Map(city.stops.map(s=>[s.id,s]));
const order=Object.values(read('real_lines').cities)[0].lines[0].stops.map(id=>lookup.get(id)).filter(Boolean);
const r=computeRoute(graph,order);
assert(!r.error&&order.length>=5);
let count=0,suggested=0;
for(let i=1;i<order.length-1;i++){
  const trial=order.slice(),[missing]=trial.splice(i,1);
  const leg=computeRoute(graph,trial);
  if(leg.error!==undefined)continue;
  const at=(leg.stopS[i-1]+leg.stopS[i])/2;
  const hit=segmentAt(leg,...leg.poly.at(at),1);
  if(hit?.at!==i)continue;
  if(alongLeg(legPoints(leg,i),[missing],s=>stopFrame(s,graph)).length)suggested++;
  trial.splice(hit.at,0,missing);
  assert.deepEqual(trial,order);
  assert.deepEqual(computeRoute(graph,trial).stopS,r.stopS);
  count++;
}
assert(count>0&&suggested>0);
console.log('Reinserted',count,'intermediate stops,',suggested,'on-path suggestions');
