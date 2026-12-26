// Short, optional exchanges between neighbours. No changes to the simulation
// clock, passenger queue, accessibility path or ticket inspection state.
const lines=[
  ['אפשר לפתוח קצת את החלון?', 'כן, בטח.'],
  ['איזה יום יפה היום.', 'ממש נעים בחוץ.'],
  ['איפה התיק שלי?', 'הנה, ליד הרגליים.'],
  ['יש לך אולי מטען?', 'כן, רגע, הוא בתיק.'],
  ['מה השעה?', 'יש שעון על המסך.'],
  ['ניפגש בערב?', 'בטח, בשבע.']
];
export function pairFor(bus,seats){
  let first;
  for(const p of bus.pax){
    if(p.wheelchair||p.role)continue;
    if(seats){
      const i=seats.seatOf(p.id);
      if(i<0)continue;
      const next=seats.partner?.(i);
      if(next!=null&&next!==p.id&&bus.pax.some(q=>q.id===next&&!q.wheelchair&&!q.role))return [p.id,next];
    }else if(first!=null)return [first,p.id];
    else first=p.id;
  }
}
export function conversation(synth,Utterance){
  let last,owner,pair,current,second=false,sequence=0,remaining=9;
  const clear=()=>{
    if(owner)owner.talk=null;
    const active=current;current=null;
    if(active&&synth.speaking&&!synth.pending)synth.cancel();
    owner=pair=null;second=false;
  };
  return (bus,seats,dt,enabled)=>{
    if(!enabled||!bus||bus.state!=='drive'||bus.v<1||bus.access||bus.walkround||last!==bus||
      (pair&&(!pair.every(id=>bus.pax.some(p=>p.id===id))||seats!==owner))){
      clear();last=bus;remaining=9;return;
    }
    if(current||synth.speaking||synth.pending)return;
    remaining-=dt;
    if(remaining>0)return;
    const voices=synth.getVoices().filter(v=>/^(he|iw)(-|$)/i.test(v.lang));
    if(!voices.length){remaining=8;return;}
    if(!second){
      pair=pairFor(bus,seats);
      if(!pair){remaining=4;return;}
      owner=seats;
    }
    const i=second?1:0;
    const message=new Utterance(lines[sequence%lines.length][i]);
    message.voice=voices[i%voices.length];message.lang=message.voice.lang;
    message.volume=.27;message.rate=i ? .98:1.04;message.pitch=i?1.04:.94;
    message.onend=message.onerror=()=>{
      if(current!==message)return;
      current=null;
      if(owner)owner.talk=null;
      second=!second;
      if(second)remaining=.52;
      else {remaining=40+(sequence%4)*7;sequence++;pair=owner=null;}
    };
    if(owner)owner.talk={speaker:pair[i],listener:pair[1-i]};
    current=message;
    // Some devices expose voices but refuse audio until another user gesture.
    try{synth.speak(message);}
    catch{current=null;clear();remaining=15;}
  };
}
