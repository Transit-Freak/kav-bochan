import {conversation} from './dialogue.js';
import {droplets} from './windscreen.js';
import {beltMotion} from './access.js';
// Session controls. Keep the canvas and Web Audio out of the default frame loop.
export function installRide(panel,sim,cams,world,bank,drive){
  const controls=document.createElement('div');
  controls.innerHTML=`<h4>תנאי נסיעה</h4>
    <label><input type="checkbox" name="wet"> גשם וכביש רטוב</label><br>
    <label><input type="checkbox" name="motion"> תנועה עדינה בתא הנהג</label><br>
    <label><input type="checkbox" name="sound"> צלילי נסיעה, עצירה ותיקוף באוטובוס</label><br>
    <label><input type="checkbox" name="voice"> הכרזות בעברית לפי תמיכת המכשיר</label>
    <br><label><input type="checkbox" name="showers"> מזג אוויר משתנה</label>
    <br><label><input type="checkbox" name="chatter"> שיחות נוסעים (נדרש קול בעברית במכשיר)</label>
    <h4>ביקוש לנסיעות מזדמנות לשעה</h4>
    <select aria-label="תרחיש ביקוש"><option value="1">רגיל</option>
    <option value="1.5">יציאה ממשחק כדורגל (+50%)</option>
    <option value="1.3">פסטיבל (+30%)</option><option value=".7">ערב חג (−30%)</option></select>
    <details><summary>מוסך ומצב השכונות</summary><p class="hint">אומדן סוללה ממוצע לצי החשמלי בקו במהלך ההפעלה הנוכחית. טעינה מדומה ללא עלות.</p><div></div></details>`;
  panel.append(controls);
  const [wet,motion,sound,voice,showers,chatter]=controls.querySelectorAll('input');
  const event=controls.querySelector('select'),info=controls.querySelector('details'),list=info.querySelector('div');
  const ground=world.getObjectByName('ground')?.material.color, dry=ground?.clone();
  let canvas,ctx,time=0,last=-1,audio,previous,opened,rolling,announced;
  motion.onchange=()=>cams.roadMotion=motion.checked;
  let glass,requested,locked,weatherSlot;
  wet.onchange=()=>{showers.checked=false;applyRain();};
  function applyRain(){
    if(sim.rain===wet.checked&&(!wet.checked||ctx))return;
    sim.rain=wet.checked;
    ground?.copy(dry).multiplyScalar(sim.rain ? .74 : 1);
    if(!sim.rain){glass?.(null);canvas?.remove();canvas=ctx=null;return;}
    canvas=document.createElement('canvas');
    canvas.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2';
    ctx=canvas.getContext('2d');
    if(ctx)document.body.append(canvas);
    glass ||= droplets();
  }
  showers.onchange=()=>{weatherSlot=undefined;};
  event.onchange=()=>{
    sim.eventFactor=Number(event.value);
    sim.eventUntil=sim.time+3600;
  };
  sound.onchange=()=>{
    if(!sound.checked){audio?.ac.close();audio=null;return;}
    const AC=window.AudioContext||window.webkitAudioContext;
    if(!AC){sound.checked=false;sound.disabled=true;return;}
    const ac=new AC(),osc=ac.createOscillator(),gain=ac.createGain();
    osc.type='triangle'; gain.gain.value=0;
    osc.connect(gain).connect(ac.destination);osc.start();ac.resume();
    const buf=ac.createBuffer(1,Math.round(.44*ac.sampleRate),ac.sampleRate);
    const data=buf.getChannelData(0);
    let seed=761;
    const sample=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)-.5;
    for(let i=0;i<data.length;i++) data[i]=sample()*(1-i/data.length)**2;
    const road=ac.createBufferSource(),rollingGain=ac.createGain(),low=ac.createBiquadFilter();
    const noise=ac.createBuffer(1,ac.sampleRate,ac.sampleRate),raw=noise.getChannelData(0);
    for(let i=0;i<raw.length;i++)raw[i]=sample();
    road.buffer=noise;road.loop=true;low.type='lowpass';low.frequency.value=360;
    rollingGain.gain.value=0;
    road.connect(low).connect(rollingGain).connect(ac.destination);road.start();
    previous=null;
    audio={ac,osc,gain,rollingGain,low,tone(hz,delay,duration,vol){
      const beep=ac.createOscillator(),level=ac.createGain(),t=ac.currentTime+delay;
      beep.frequency.value=hz;beep.connect(level).connect(ac.destination);
      level.gain.setValueAtTime(0,t);level.gain.linearRampToValueAtTime(vol,t+.009);
      level.gain.exponentialRampToValueAtTime(.0001,t+duration);
      beep.start(t);beep.stop(t+duration+.01);
    },hiss(rate){
      const src=ac.createBufferSource(),volume=ac.createGain();
      src.buffer=buf;src.playbackRate.value=rate;volume.gain.value=.085;
      src.connect(volume).connect(ac.destination);src.start();
    }};
  };
  const speech=window.speechSynthesis&&window.SpeechSynthesisUtterance;
  const talk=speech&&conversation(window.speechSynthesis,speech);
  if(!speech)voice.disabled=chatter.disabled=true;
  function report(){
    list.replaceChildren();
    const row=text=>{const p=document.createElement('p');p.textContent=text;list.append(p);return p;};
    const action=(p,title,fn)=>{
      const button=document.createElement('button');button.type='button';button.textContent=title;
      button.onclick=()=>{fn();report();};p.append(' ',button);
    };
    for(const L of sim.lines){
      if(L.retired)continue;
      if(['elec','emini'].includes(L.def.vtype)){
        const p=row('קו '+L.def.number+' · '+Math.round((L.battery??1)*100)+'%');
        if(L.battery<1) action(p,'טעינה',()=>L.battery=1);
      }
      for(const b of L.buses) if(b.broken && !b.towed && b.stall>sim.time+90 && !sim.ops.inShift){
        const p=row('תקלה בקו '+L.def.number);
        if(bank.money>=150)action(p,'תיקון תוך 90 שניות · ₪150',()=>{
          if(!b.broken||b.towed||b.stall<=sim.time+90||bank.money<150||sim.ops.inShift)return;
          bank.spend('km',150,L.id);b.stall=sim.time+90;
        });
      }
    }
    row('שביעות רצון מתוך 100 לפי תחנת מוצא');
    let count=0;
    for(const z of sim.demand?.zones||[]){
      let total=0,n=0;
      for(const i of z.stops){
        const stat=sim.stopStats.get(sim.demand.stops[i].id);
        total+=stat?.satSum||0;n+=stat?.satN||0;
      }
      if(n){count++;row(z.name+' · '+Math.round(total/n)+' ('+n+' נסיעות)');}
    }
    if(!count)row('עדיין אין נסיעות שהסתיימו');
  }
  info.ontoggle=()=>{if(info.open)report();};
  function rain(interior){
    if(canvas.hidden!==interior)canvas.hidden=interior;
    if(interior||time-last<(cams.economy?1/12:1/24))return;
    last=time;
    const w=540,h=Math.max(1,Math.min(1250,Math.round(w*innerHeight/innerWidth)));
    if(canvas.height!==h||canvas.width!==w){canvas.width=w;canvas.height=h;}
    ctx.clearRect(0,0,w,h);ctx.fillStyle='rgba(54,77,99,.12)';ctx.fillRect(0,0,w,h);
    ctx.lineWidth=.85;ctx.strokeStyle='rgba(227,240,255,.52)';ctx.beginPath();
    for(let i=0;i<(cams.economy?66:145);i++){
      const x=(i*241.3+time*73)%w,y=(i*87.23+time*(360+19*(i%11)))%h;
      ctx.moveTo(x,y);ctx.lineTo(x+1.6,y+10);
    }
    ctx.stroke();
  }
  let refresh=0;
  const tick=(dt,b,inspection,scanning)=>{
    const driving=b;
    if(!b&&inspection)b=inspection.bus;
    time+=dt;
    if(sim.eventUntil && event.value!=='1' && sim.time>=sim.eventUntil)event.value='1';
    if(info.open && time>=refresh){report();refresh=time+3;}
    if(showers.checked&&weatherSlot!==Math.floor(sim.time/900)){
      weatherSlot=Math.floor(sim.time/900);
      wet.checked=Math.sin(weatherSlot*.83+1.75)>.48;
      applyRain();
    }
    if(ctx)rain(!!b||document.body.classList.contains('fpview'));
    if(glass&&sim.rain)glass(driving&&!b.access&&!b.walkround?drive?.obj:null,drive?.sweep??1.5,sim.speed?dt:0,cams.economy);
    const stop=b?.line.stops[b.next];
    const priority=voice.checked&&b?.v>1&&stop?.name&&announced!==stop;
    if(talk)talk(b,inspection,dt,chatter.checked&&!priority&&!scanning&&sim.speed===1);
    if(!audio&&!voice.checked)return;
    if(!sim.speed)b=null;
    if(previous!==b){
      opened=!!(b?.door>.05);rolling=false;announced=null;previous=b;requested=false;locked=null;
    }
    if(audio){
      const {ac,gain,osc}=audio,t=ac.currentTime;
      const electric=b?.type==='elec'||b?.type==='emini';
      const load=b?Math.min(2.5,Math.max(0,b.a||0)+b.pax.length/(b.cap||80)):0;
      const request=b?.state==='drive'&&b.pax.some(p=>p.to===b.next);
      if(request&&!requested){audio.tone(784,0,.45,.055);audio.tone(659,.14,.49,.035);}
      requested=request;
      const belt=b?.access?beltMotion(b.access.t,b.access.exit,b.type):null;
      if(belt?.active&&locked!==null&&locked!==(belt.lock>.9))audio.tone(1230,0,.066,.032);
      locked=belt?.active?belt.lock>.9:null;
      const speed=Math.min(1,(b?.v||0)/16);
      audio.low.frequency.setTargetAtTime(195+speed*395,t,.11);
      audio.rollingGain.gain.setTargetAtTime(b?speed*.054+(sim.rain ? .032:0)+Math.min(.015,b.pax.length*.00056):0,t,.13);
      osc.frequency.setTargetAtTime((electric?120:43)+(b?.v||0)*(electric?8:3)+load*7,t,.1);
      gain.gain.setTargetAtTime(b?(electric ? .008 : .038)*(1+load*.35):0,t,.08);
      if(b && opened!==(b.door>.05)){opened=!opened;audio.hiss(opened?1.2:.85);}
      if(b?.v>3)rolling=true;
      if(b && rolling && b.v<.35){rolling=false;audio.hiss(.62);}
    }
    if(b&&priority&&!speechSynthesis.speaking&&!speechSynthesis.pending){
      const msg=new SpeechSynthesisUtterance('התחנה הבאה, '+stop.name);
      msg.lang='he-IL';
      try{speechSynthesis.speak(msg);}catch{/* Audio may be blocked on mobile. */}
      announced=stop;
    }
  };
  tick.events=(b,events)=>{
    if(!audio||!sim.speed)return;
    if(events.some(e=>e.type==='board'&&e.bus===b&&!e.p?.role&&!e.p?.wheelchair)){
      audio.tone(1190,0,.103,.029);audio.tone(1580,.079,.115,.026);
    }
  };
  return tick;
}
