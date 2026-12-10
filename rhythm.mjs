// Pure rhythm/scoring functions. Times are seconds, on the AudioContext clock.
export const levels=[{window:.15,sub:1},{window:.12,sub:1},{window:.09,sub:2},{window:.06,sub:2},{window:.035,sub:4}];
export const instruments=['kick','snare','hat','cymbal'];
export function estimateTempo(onsets){
  const times=onsets.slice(-36);
  if(times.length<6)return null;
  let best={bpm:0,confidence:0};
  for(let bpm=70;bpm<=180;bpm++){
    const p=60/bpm;
    let score=0,weight=0;
    for(let i=1;i<times.length;i++){
      const d=times[i]-times[i-1]; if(d<.09||d>2)continue;
      const multiples=[.5,1,1.5,2,3,4];
      const quality=Math.max(...multiples.map(m=>Math.exp(-((d/p-m)**2)/.0225)*(m===1?1:m===.5?.78:.72)));
      score+=quality;weight++;
    }
    const confidence=weight?score/weight:0;
    if(confidence>best.confidence)best={bpm,confidence};
  }
  return best.confidence>=.52?best:null;
}
export function pattern(step,difficulty){
  const sub=levels[difficulty].sub, beat=Math.floor(step/sub)%4, part=step%sub;
  if(part!==0){
    if(difficulty===2&&beat%2===0)return [];
    return difficulty>=4&&part===3?['hat','snare']:['hat'];
  }
  if(difficulty===0)return [beat%2===0?'kick':'snare'];
  const notes=[beat%2===0?'kick':'snare'];
  if(difficulty>=2||beat%2===0)notes.push('hat');
  if(difficulty>=3&&beat===0)notes.push('cymbal');
  if(difficulty===4&&beat===2)notes.push('cymbal');
  return notes;
}
export function judge(notes,lane,time,window){
  let best=null,delta=Infinity;
  for(const n of notes){if(n.state||n.lane!==lane)continue;const d=Math.abs(time-n.time);if(d<=window&&d<delta){best=n;delta=d;}}
  if(!best)return null;
  return {note:best,delta:time-best.time,points:delta<=window*.33?100:delta<=window*.67?70:40};
}
