export class Detector {
 constructor(){this.reset();}
 reset(){this.prev=null;this.avg=[0,0,0];this.dev=[0,0,0];this.last=[-Infinity,-Infinity,-Infinity];this.frames=0;}
 process(bins,rate,size,t,rms){
  const ranges=[[35,180],[180,2400],[5000,11000]],lanes=['kick','snare','hat'];
  const f=ranges.map(([lo,hi])=>{let sum=0,count=0;for(let i=Math.max(1,Math.ceil(lo*size/rate));i<Math.min(bins.length,Math.ceil(hi*size/rate));i++){sum+=Math.max(0,(bins[i]-(this.prev?.[i]??bins[i]))/255);count++;}return sum/Math.max(1,count);});
  this.prev=Uint8Array.from(bins);this.frames++;
  const s=f.map((x,i)=>x/(.012+this.avg[i]+1.5*this.dev[i]));
  for(let i=0;i<3;i++){const m=this.avg[i];this.avg[i]=m*.96+f[i]*.04;this.dev[i]=this.dev[i]*.96+Math.abs(f[i]-m)*.04;}
  if(this.frames<8||rms<.004)return [];
  const notes=[];
  for(let i=0;i<3;i++){if(s[i]<1.7||f[i]<.025||t-this.last[i]<(i===2?.085:.14))continue;if(i===1&&s[i]<.65*s[0])continue;this.last[i]=t;notes.push({lane:i===2&&s[2]>3.5&&s[1]>2?'cymbal':lanes[i],time:t,strength:Math.min(1,s[i]/4)});}
  return notes;
 }
}
export function eligible(n,d){return d===0?['kick','snare'].includes(n.lane)&&n.strength>=.55:d===1?n.lane!=='cymbal'&&n.strength>=.45:d===2?n.strength>=.35:d===3?n.strength>=.25:true;}
export function predict(history,t,tempo){
 const result=[];
 for(const lane of ['kick','snare','hat','cymbal']){
  const h=history.filter(n=>n.lane===lane&&n.time>t-12).slice(-10);if(h.length<3)continue;
  const last=h.at(-1),gaps=h.slice(1).map((n,i)=>n.time-h[i].time),p=(gaps.at(-1)+gaps.at(-2))/2;
  if(p<.085||p>2.5||Math.abs(gaps.at(-1)-gaps.at(-2))>Math.max(.035,p*.16)||t-last.time>p*1.35+.08)continue;
  const beat=tempo?60/tempo.bpm:0;let period=p;
  if(beat){const options=[beat/4,beat/2,beat,beat*2,beat*4];const q=options.reduce((a,b)=>Math.abs(a-p)<Math.abs(b-p)?a:b);if(Math.abs(q-p)<p*.08)period=(p+q)/2;}
  for(let i=1;i<=2;i++){const time=last.time+i*period;if(time>t+.09&&time<=t+1.7)result.push({lane,time,strength:last.strength,predicted:true});}
 }
 return result;
}
export function silenceState(s,end=8){return s>=end?'ended':s>=2?'paused':'playing';}
export function normalizeChart(input){
 if(!Array.isArray(input)||!input.length||input.length>100000)throw Error('Ungültiger Chart');
 return input.map(n=>{if(!n||!Number.isFinite(n.time)||n.time<0||!['kick','snare','hat','cymbal'].includes(n.lane))throw Error('Ungültige Note');return {time:n.time,lane:n.lane,strength:1};}).sort((a,b)=>a.time-b.time);
}
export function parseChart(raw){
 const sections={};let key='';for(const line of raw.split(/\r?\n/)){const s=line.trim(),m=s.match(/^\[([^\]]+)\]$/);if(m){key=m[1];sections[key]=[];}else if(key)sections[key].push(s);}
 const header=sections.Song||[],res=+(header.map(s=>s.match(/^Resolution\s*=\s*(\d+)/)).find(Boolean)?.[1]||192),offset=+(header.map(s=>s.match(/^Offset\s*=\s*(-?[\d.]+)/)).find(Boolean)?.[1]||0);
 if(!res||!Number.isFinite(offset))throw Error('Ungültiger Header');
 const changes=(sections.SyncTrack||[]).map(s=>s.match(/^(\d+)\s*=\s*B\s+(\d+)/)).filter(Boolean).map(m=>({tick:+m[1],bpm:+m[2]/1000})).filter(n=>n.bpm>0).sort((a,b)=>a.tick-b.tick);
 if(!changes.length||changes[0].tick!==0)changes.unshift({tick:0,bpm:120});changes[0].time=offset;
 for(let i=1;i<changes.length;i++){const a=changes[i-1],b=changes[i];b.time=a.time+(b.tick-a.tick)*60/(a.bpm*res);}
 const at=t=>{let a=changes[0];for(const b of changes){if(b.tick>t)break;a=b;}return a.time+(t-a.tick)*60/(a.bpm*res);};
 const track=['ExpertDrums','HardDrums','MediumDrums','EasyDrums'].find(s=>sections[s]);if(!track)throw Error('Keine Schlagzeugspur');
 const map=['kick','snare','hat','cymbal','cymbal','cymbal'];
 return normalizeChart(sections[track].map(s=>s.match(/^(\d+)\s*=\s*N\s+(\d+)\s+\d+/)).filter(Boolean).map(m=>({time:at(+m[1]),lane:map[+m[2]]})).filter(n=>n.lane&&n.time>=0));
}
export function chartAllowed(n,d,i){return d===0?['kick','snare'].includes(n.lane)&&i%2===0:d===1?['kick','snare'].includes(n.lane)||n.lane==='hat'&&i%2===0:d===2?n.lane!=='cymbal'||i%2===0:d===3?n.lane!=='hat'||i%3!==0:true;}
