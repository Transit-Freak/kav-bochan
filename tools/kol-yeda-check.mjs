// Offline release smoke test. Run with Node 22+ from a full checkout.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const root = new URL('../bus/', import.meta.url);
const read = name => fs.readFileSync(new URL(name, root), 'utf8');
const bookmark = read('knowledge/bookmarks.js');
function link(hash) {
  const window = {};
  const location = {hash, search:'', replace(url) {window.redirect=url}};
  vm.runInNewContext(bookmark, {window, location});
  return window;
}
assert.equal(link('#30/line/line=14').redirect,'classic.html#30/line/line=14');
assert.equal(link('#2026-12-30/line').knowledgeBookmark.route,'line');
assert.equal(link('#v1/30/line/').redirect,undefined);
const source = read('knowledge/kol-yeda.js').replace('periodInit();start();','periodInit();');
const document = {
  querySelector(){return {addEventListener(){}}},
  querySelectorAll(){return []},addEventListener(){},
  documentElement:{classList:{toggle(){},contains(){return false}}}
};
async function verify(){
  const day='20261231',scope=fullRange();
  assert.equal(scope,'0830-20261231');
  assert.equal(requestedPeriod('2026-12-30'),'30');
  assert.equal(requestedPeriod('2026-08-30~2026-12-30'),'0830-30');
  for(const mode of ['urban','intercity','double','mini','midi','artic','unknown']){
    s={page:'bodies',id:'',body:mode,d:scope,group:'lines'};
    await loadPage(s,ver);
    const html=currentView();
    assert(html.includes('אוטובוס עירוני')&&html.includes('אוטובוס בין־עירוני'));
    const a=rankData(false,'lines'),b=rankData(false,'companies');
    assert.equal(a.flagged,b.flagged);
    assert(a.flagged>0);
    console.log(mode,a.flagged);
  }
  for (const d of ['30',day,'0830-30','24-30','01-30',scope]){
    assert(hasPeriod(d));
    s={page:'line',d,id:''};
    await loadPage(s,ver);
    const measured=Object.values(D.routes).reduce((n,v)=>n+v[2],0);
    assert.equal(measured,WEEK[d].tot.meas);
    assert(!currentView().includes('NaN'));
  }
  for(const [d,page,seg] of [[scope,'home'],['30','home'],[day,'home'],[scope,'national'],[scope,'route','vehicle'],[scope,'route','depart'],[day,'route','stops'],['30','route','stops'],['30','route','vehicle'],[scope,'route','tickets']]){
    s={page,id:page==='route'?'9785':'',d,seg};
    await loadPage(s,ver);
    const html=currentView();
    assert(html.length>50&&!/NaN|undefined|Infinity/.test(html),hash(s));
    if(page==='home')assert(html.includes(N(WEEK[d].tot.meas)));
  }
  let captured;
  render=async x=>{captured=x;s=x};
  location.hash='#v1/0830-30/bodies/?body=intercity';
  await start();
  assert.equal(captured.body,'intercity');
  console.log('Kol Yeda offline release checks passed');
}
await vm.runInNewContext(source+'\n;('+verify.toString()+')()',{
  URLSearchParams,document,window:{},location:{hostname:'localhost',hash:''},
  history:{replaceState(){}},addEventListener(){},
  fetch:async path=>{
    const file=path.replace('https://raw.githubusercontent.com/Transit-Freak/kav-bochan/main/bus/','').split('?')[0];
    if(!file.startsWith('knowledge/'))return new Response(null,{status:404});
    return new Response(fs.readFileSync(new URL(file,root)));
  },
  Blob,Response,DecompressionStream,TextDecoder,console,setTimeout,clearTimeout,AbortSignal,assert
});
