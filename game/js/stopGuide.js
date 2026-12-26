// Keep stop order and route distance separate from names. Outbound and
// inbound platforms often share a name and can be only a few metres apart.
const normal=s=>String(s??'').toLowerCase().replace(/["'״׳]/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export function matchesStop(stop,q,index){
  const key=normal(q);
  if(!key)return true;
  if(index>=0&&key===String(index+1))return true;
  const hay=normal(stop.name+' '+(stop.code||''));
  return key.split(' ').every(word=>hay.includes(word));
}

export function segmentAt(route,x,y,tolerance){
  if(!route?.poly||route.stopS.length<2)return null;
  const s=route.poly.project(x,y),[px,py]=route.poly.at(s);
  const at=route.stopS.findIndex(v=>v>s);
  if(at<1||Math.hypot(px-x,py-y)>tolerance)return null;
  return {at,x:px,y:py};
}

export function legPoints(route,at){
  const {poly,stopS}=route,lo=stopS[at-1],hi=stopS[at];
  if(!(hi>lo))return [];
  return [poly.at(lo),...poly.pts.filter((_,i)=>poly.cum[i]>lo&&poly.cum[i]<hi),poly.at(hi)];
}

export function slotText(stops,i){
  const label=k=>(k+1)+'. '+stops[k].name;
  return !i?'לפני '+label(0):i===stops.length?'אחרי '+label(i-1):
    'בין '+label(i-1)+' לבין '+label(i);
}

// Project against the selected leg only. A circular line may traverse the
// same street again later in the opposite direction.
export function alongLeg(pts,stops,frame,point){
  const found=[];
  for(const s of stops){
    let best=9,at=0,travel=0;
    for(let k=1;k<pts.length;k++){
      const [x,y]=pts[k-1],dx=pts[k][0]-x,dy=pts[k][1]-y,len=Math.hypot(dx,dy);
      if(len<.01)continue;
      const d=((s.x-x)*dx+(s.y-y)*dy)/len;
      if(d>=0&&d<=len){
        const offset=Math.abs((s.x-x)*dy-(s.y-y)*dx)/len;
        if(offset<best){
          const {tx,ty}=frame(s);
          if((tx*dx+ty*dy)/len>.82){at=travel+d;best=offset;}
        }
      }
      travel+=len;
    }
    if(at>8&&at<travel-8)found.push({s,rank:point?Math.hypot(point.x-s.x,point.y-s.y):at});
  }
  return found.sort((a,b)=>a.rank-b.rank).map(item=>item.s);
}

export function stopGuide({getPlan,getStops,locate,choose,add,overview,buildHere}){
  const $=id=>document.getElementById(id);
  const list=$('guideList'),search=$('guideSearch'),guide=$('guide'),toggle=$('guideToggle');
  const compact=matchMedia('(max-width: 660px)');
  function expand(on){
    guide.hidden=!on;
    toggle.setAttribute('aria-expanded',String(on));
    toggle.textContent=on?'סגירת הרשימה':'רשימה וחיפוש';
  }
  toggle.onclick=()=>{expand(guide.hidden);update();};
  $('guideFit').onclick=()=>{if(compact.matches)expand(false);overview();};
  $('guideClear').onclick=()=>choose(null);
  $('guideHere').onclick=buildHere;
  const make=(tag,cls,text)=>{
    const el=document.createElement(tag);el.className=cls;el.textContent=text;return el;
  };
  function render(){
    const plan=getPlan();if(!plan||plan.standalone)return;
    const {stops:P,at,selStop}=plan,q=search.value.trim(),frag=document.createDocumentFragment();
    const known=new Set(P),rows=P.map((s,i)=>[s,i]).filter(([s,i])=>matchesStop(s,q,i));
    const extra=q||!P.length?getStops().filter(s=>!known.has(s)&&matchesStop(s,q,-1)):[];
    const oldScroll=list.scrollTop;
    const row=(s,i)=>{
      const current=i>=0,edge=current&&(at===i||at===i+1);
      const item=make('div','guide-row'+(current?'':' extra')+(s===selStop?' selected':'')+(edge?' edge':''),'');
      const locateBtn=make('button','guide-locate','');
      locateBtn.title='הצגה במפה · '+s.name;
      locateBtn.setAttribute('aria-label',locateBtn.title+(s.code?' '+s.code:''));
      const txt=make('span','guide-name',s.name);
      if(s.code)txt.append(make('small','',String(s.code)));
      locateBtn.append(make('b','guide-number',current?String(i+1):'•'),txt);
      locateBtn.onclick=()=>{if(compact.matches)expand(false);locate(s,i);};
      const plus=make('button','guide-add',current?'＋':'הוספה');
      plus.title=current?'הוספת תחנה '+slotText(P,i+1):'הוספת '+s.name+' לקו';
      plus.setAttribute('aria-label',plus.title);
      plus.onclick=()=>{
        if(compact.matches)expand(false);
        if(current)choose(i+1,true);
        else add(s);
      };
      item.append(locateBtn,plus);frag.append(item);
    };
    const suggestions=!q&&plan.nearby?.length;
    if(suggestions){
      frag.append(make('div','guide-sub','תחנות בקטע הזה בכיוון הנסיעה'));
      for(const s of plan.nearby)row(s,-1);
      frag.append(make('div','guide-sub','תחנות הקו'));
    }
    if(rows.length){
      if(!q){
        const before=make('button','guide-before','＋ הוספה לפני תחנה 1');
        before.onclick=()=>{if(compact.matches)expand(false);choose(0,true);};
        frag.append(before);
      }
      for(const [s,i] of rows)row(s,i);
    }
    if(extra.length){
      frag.append(make('div','guide-sub',P.length?'תחנות נוספות בעיר':'תחנות בעיר'));
      for(const s of extra)row(s,-1);
    }
    if(!extra.length&&!rows.length)frag.append(make('p','hint','לא נמצאה תחנה. נסו חלק משם הרחוב או מספר תחנה.'));
    list.replaceChildren(frag);list.scrollTop=oldScroll;
    if(suggestions)list.scrollTop=0;
    else if(!q){
      const focus=list.querySelector('.selected')||list.querySelector('.edge');
      if(focus&&!guide.hidden)focus.scrollIntoView({block:'nearest'});
    }
  }
  function update(){
    const p=getPlan();if(!p)return;
    $('guideSlot').hidden=p.at==null;
    $('guideHere').hidden=!p.point;
    if(p.point)$('planBuild').textContent='בחירת מיקום אחר';
    $('guideSlotText').textContent=p.at==null?'':slotText(p.stops,p.at);
    $('guideFit').disabled=!p.stops.length;
    $('planUndo').disabled=!p.history?.length;
    $('guideHint').textContent=p.standalone?'':p.at!=null?'בחרו תחנה קיימת במפה או בחיפוש, או הקימו תחנה.':
      p.stops.length>1?'להוספת תחנת ביניים לחצו על הקו במפה או על ＋ ליד תחנה.':'בחרו תחנות במפה או חפשו לפי שם ומספר.';
    if(!guide.hidden)render();
    else if(p.nearby?.length)toggle.textContent='תחנות בקטע ('+p.nearby.length+')';
    else toggle.textContent='רשימה וחיפוש';
  }
  function begin(){
    search.value='';list.scrollTop=0;
    expand(!compact.matches);update();
  }
  search.oninput=()=>{list.scrollTop=0;render();};
  search.onkeydown=e=>{
    if(e.key==='Enter'){e.preventDefault();list.querySelector('.guide-locate')?.click();}
    if(e.key==='Escape'){e.preventDefault();search.value='';render();search.blur();}
  };
  return {begin,update,clearSearch(){search.value='';},collapse(){expand(false);}};
}
