import {continueService,hasBay} from './access.js';
import {nextWalk,startWalk,walkStops} from './walkround.js';

export function serviceControls(drive){
  const root=drive.g.ui.root;
  const menu=root.querySelector('#dcMenu');
  const bar=document.createElement('div');
  bar.className='service-actions';bar.hidden=true;
  bar.setAttribute('role','group');bar.setAttribute('aria-label','פעולות הנהג');
  root.append(bar);
  function button(parent,label,act){
    const el=document.createElement('button');
    el.type='button';el.textContent=label;el.onclick=act;
    parent.append(el);return el;
  }
  function normalSpeed(){
    if(drive.g.speed?.()>1)drive.g.setSpeed(1);
  }
  function showMode(){
    const on=!!drive.bus?.ctl?.guided;
    mode.setAttribute('aria-pressed',String(on));
    mode.textContent=on?'סיוע ידני':'סיוע אוטומטי';
    mode.classList.toggle('on',on);
  }
  const mode=button(menu,'סיוע אוטומטי',()=>{
    const b=drive.bus;
    if(!b?.ctl)return;
    b.ctl.guided=!b.ctl.guided;
    if(b.ctl.guided)normalSpeed();
    showMode();drive.openMenu(false);
    drive.g.toast(b.ctl.guided?'בסיוע הבא בחרו כל פעולה בתחתית המסך':'סיוע אוטומטי פעיל');
  });
  const tour=button(menu,'סיור במעבר',()=>{
    drive.openMenu(false);
    if(!startWalk(drive.bus))return drive.g.toast('לסיור נדרשת עצירה בתחנה עם דלתות סגורות ומעבר פנוי');
    normalSpeed();
  });
  const step=button(bar,'המשך',()=>{
    const b=drive.bus;
    if(!b)return;
    normalSpeed();
    if(b.walkround)nextWalk(b);
    else continueService(b);
    refresh();
  });
  const auto=button(bar,'המשך אוטומטי',()=>{
    const b=drive.bus;
    if(b?.walkround)nextWalk(b,true);
    else if(b?.ctl){b.ctl.guided=false;showMode();}
    refresh();
  });
  function refresh(){
    const b=drive.bus,w=b?.walkround,a=b?.access;
    const engaged=!!(a||w);
    if(engaged!==root.classList.contains('away')){
      root.classList.toggle('away',engaged);
      if(engaged)drive.openMenu(false);
    }
    const hide=!(w||a?.stops&&b.ctl?.guided);
    if(bar.hidden!==hide)bar.hidden=hide;
    if(hide)return;
    const pending=w||a,wait=pending.t===pending.limit;
    let text;
    if(w){
      const i=walkStops(b.type).indexOf(w.limit);
      text=wait?['הליכה במעבר','המשך לדלת','פנייה חזרה','הליכה לתא','המשך לתא','חזרה למושב'][i]:w.returning?'חזרה לתא…':'בדרך…';
    }else text=wait?a.stops[a.step][1]:'בביצוע…';
    if(step.textContent!==text)step.textContent=text;
    if(step.disabled===wait)step.disabled=!wait;
    const label=w?'סיום הסיור':'המשך אוטומטי';
    if(auto.textContent!==label)auto.textContent=label;
  }
  return {refresh,attach(){
    const available=hasBay(drive.bus.type)&&!!drive.obj.getObjectByName('DriverSeatPivot');
    mode.hidden=tour.hidden=!available;
    showMode();refresh();
  }};
}
