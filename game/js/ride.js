// Session controls. Keep the canvas and Web Audio out of the default frame loop.
export function installRide(panel,sim,cams,world,bank){
  const controls=document.createElement('div');
  controls.innerHTML=`<h4>תנאי נסיעה</h4>
    <label><input type="checkbox" name="wet"> גשם וכביש רטוב</label><br>
    <label><input type="checkbox" name="motion"> תנועה עדינה בתא הנהג</label><br>
    <label><input type="checkbox" name="sound"> מנוע, בלמים ודלתות בתא הנהג</label><br>
    <label><input type="checkbox" name="voice"> הכרזות בעברית לפי תמיכת המכשיר</label>
    <h4>ביקוש לנסיעות מזדמנות לשעה</h4>
    <select aria-label="תרחיש ביקוש"><option value="1">רגיל</option>
    <option value="1.5">יציאה ממשחק כדורגל (+50%)</option>
    <option value="1.3">פסטיבל (+30%)</option><option value=".7">ערב חג (−30%)</option></select>
    <details><summary>מוסך ומצב השכונות</summary><p class="hint">אומדן סוללה ממוצע לצי החשמלי בקו במהלך ההפעלה הנוכחית. טעינה מדומה ללא עלות.</p><div></div></details>`;
  panel.append(controls);
  const [wet,motion,sound,voice]=controls.querySelectorAll('input');
  const event=controls.querySelector('select'),info=controls.querySelector('details'),list=info.querySelector('div');
  const ground=world.getObjectByName('ground')?.material.color, dry=ground?.clone();
  let canvas,ctx,time=0,last=-1,audio,previous,opened,rolling,announced;
  motion.onchange=()=>cams.roadMotion=motion.checked;
  wet.onchange=()=>{
    sim.rain=wet.checked;
    ground?.copy(dry).multiplyScalar(sim.rain ? .74 : 1);
    if(!sim.rain){canvas?.remove();canvas=ctx=null;return;}
    canvas=document.createElement('canvas');
    canvas.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2';
    ctx=canvas.getContext('2d');
    if(ctx) document.body.append(canvas);
  };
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
    for(let i=0;i<data.length;i++) data[i]=(Math.random()-.5)*(1-i/data.length)**2;
    audio={ac,osc,gain,hiss(rate){
      const src=ac.createBufferSource(),volume=ac.createGain();
      src.buffer=buf;src.playbackRate.value=rate;volume.gain.value=.085;
      src.connect(volume).connect(ac.destination);src.start();
    }};
  };
  if(!window.speechSynthesis||!window.SpeechSynthesisUtterance) voice.disabled=true;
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
  function rain(driver){
    if(time-last<1/24)return;
    last=time;
    const w=640,h=Math.max(1,Math.min(1400,Math.round(w*innerHeight/innerWidth)));
    if(canvas.height!==h||canvas.width!==w){canvas.width=w;canvas.height=h;}
    ctx.clearRect(0,0,w,h);ctx.fillStyle='rgba(54,77,99,.12)';ctx.fillRect(0,0,w,h);
    ctx.lineWidth=.85;ctx.strokeStyle='rgba(227,240,255,.52)';ctx.beginPath();
    for(let i=0;i<145;i++){
      const x=(i*241.3+time*73)%w,y=(i*87.23+time*(360+19*(i%11)))%h;
      ctx.moveTo(x,y);ctx.lineTo(x+1.6,y+10);
    }
    ctx.stroke();
    if(driver){
      const a=-1.55+1.04*Math.cos(time*4);
      ctx.strokeStyle='#202328';ctx.lineWidth=3;
      for(const x of [w*.29,w*.71]){
        ctx.beginPath();ctx.moveTo(x,h*.8);ctx.lineTo(x+165*Math.cos(a),h*.8+165*Math.sin(a));ctx.stroke();
      }
    }
  }
  let refresh=0;
  return (dt,b)=>{
    time+=dt;
    if(sim.eventUntil && event.value!=='1' && sim.time>=sim.eventUntil)event.value='1';
    if(info.open && time>=refresh){report();refresh=time+3;}
    if(ctx)rain(b);
    if(!audio&&!voice.checked)return;
    if(!sim.speed)b=null;
    if(previous!==b){
      opened=!!(b?.door>.05);rolling=false;announced=null;previous=b;
    }
    if(audio){
      const {ac,gain,osc}=audio,t=ac.currentTime;
      const electric=b?.type==='elec'||b?.type==='emini';
      const load=b?Math.max(0,b.a||0)+b.pax.length/b.cap:0;
      osc.frequency.setTargetAtTime((electric?120:43)+(b?.v||0)*(electric?8:3)+load*7,t,.1);
      gain.gain.setTargetAtTime(b?(electric ? .008 : .038)*(1+load*.35):0,t,.08);
      if(b && opened!==(b.door>.05)){opened=!opened;audio.hiss(opened?1.2:.85);}
      if(b?.v>3)rolling=true;
      if(b && rolling && b.v<.35){rolling=false;audio.hiss(.62);}
    }
    const stop=b?.line.stops[b.next];
    if(voice.checked && b?.v>1 && stop?.name && announced!==stop && !speechSynthesis.speaking){
      const msg=new SpeechSynthesisUtterance('התחנה הבאה, '+stop.name);
      msg.lang='he-IL';speechSynthesis.speak(msg);announced=stop;
    }
  };
}
