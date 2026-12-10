export const preset={song:{x:.036,y:.954,w:.16,h:.042},position:{x:.340,y:.976,w:.023,h:.023},duration:{x:.632,y:.976,w:.023,h:.023}};
export function parseTime(raw){const s=String(raw).trim().replace(/\s/g,'').replace(/[Oo]/g,'0');const m=s.match(/^(\d{1,3}):(\d{2})$/);return m&&+m[2]<60?+m[1]*60+ +m[2]:null;}
export function formatTime(s){if(!Number.isFinite(s))return '—';s=Math.max(0,Math.floor(s));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');}
export function songKey(t,a){return [t,a].map(x=>x.trim().toLowerCase().replace(/\s+/g,' ')).join('|');}
export function rectFromPoints(a,b){const clamp=x=>Math.max(0,Math.min(1,x));const x=clamp(Math.min(a.x,b.x)),y=clamp(Math.min(a.y,b.y));return {x,y,w:clamp(Math.max(a.x,b.x))-x,h:clamp(Math.max(a.y,b.y))-y};}
// Integer display is a coarse measurement. Capture time, not OCR completion, is the reference.
export class SongClock{
 reset(){this.last=null;this.origin=null;this.duration=null;this.pending=null;this.moving=false;}
 constructor(){this.reset();}
 sample(position,duration,t){
  if(!Number.isFinite(position)||!Number.isFinite(t)||position<0||!Number.isFinite(duration)||duration<1||position>duration)return null;
  if(this.last&&t<=this.last.t)return null;
  if(this.last&&duration!==this.duration){this.reset();}
  const candidate=t-position-.5;
  if(!this.last){this.origin=candidate;this.last={position,t};this.duration=duration;return {type:'initial',origin:this.origin};}
  const elapsed=t-this.last.t,delta=position-this.last.position;
  if(delta===0){if(t-this.last.t>=1.8){this.moving=false;this.origin=t-position-.5;this.pending=null;}return {type:'hold',origin:this.origin,moving:this.moving};}
  const expected=t-this.origin;
  const error=position+.5-expected;
  if(Math.abs(error)>1.5||delta<0||delta>elapsed+2){
   if(this.pending&&Math.abs((position-this.pending.position)-(t-this.pending.t))<=1.5){this.origin=candidate;this.pending=null;this.last={position,t};this.moving=true;return {type:'seek',origin:this.origin};}
   this.pending={position,t};return {type:'pending',origin:this.origin};
  }
  this.pending=null;
  // Bound the offset by the displayed second; refine using observed second boundaries.
  const lo=t-position-1,hi=t-position;
  let next=Math.max(lo,Math.min(hi,this.origin));
  if(delta===1&&elapsed<=1.5)next=(this.last.t+t)/2-position;
  this.origin=next;this.last={position,t};this.moving=true;return {type:'track',origin:this.origin};
 }
 position(t){if(!this.last)return null;return Math.min(this.duration,Math.max(0,this.moving?t-this.origin:this.last.position));}
}
let loading,queue=Promise.resolve(),workerRef=null,epoch=0;
function getWorker(){if(!loading){const token=epoch;loading=(async()=>{
 if(!globalThis.Tesseract)await new Promise((ok,fail)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js';s.onload=ok;s.onerror=()=>{s.remove();fail(Error('OCR-Bibliothek konnte nicht geladen werden'));};document.head.append(s);});
 const w=await globalThis.Tesseract.createWorker('eng',1,{workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js',corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0',langPath:'https://tessdata.projectnaptha.com/4.0.0_best_int'});
 if(token!==epoch){await w.terminate();throw Error('OCR abgebrochen');}workerRef=w;return w;
 })().catch(e=>{if(token===epoch)loading=null;throw e;});}return loading;}
export function resetOcr(){epoch++;const w=workerRef;workerRef=null;loading=null;queue=Promise.resolve();if(w)void w.terminate().catch(()=>{});}
export function cropImage(video,crop,scale=3){
 if(!video.videoWidth)throw Error('Noch kein freigegebenes Bild verfügbar');
 const c=document.createElement('canvas'),x=Math.floor(video.videoWidth*crop.x),y=Math.floor(video.videoHeight*crop.y),w=Math.min(video.videoWidth-x,Math.floor(video.videoWidth*crop.w)),h=Math.min(video.videoHeight-y,Math.floor(video.videoHeight*crop.h));
 if(w<2||h<2)throw Error('Ausschnitt zu klein');c.width=w*scale;c.height=h*scale;const g=c.getContext('2d');g.filter='grayscale(1) contrast(1.7)';g.drawImage(video,x,y,w,h,0,0,c.width,c.height);return c;
}
export function scanRegions(video,regions,includeSong,stamp,onPhase=()=>{}){
 // Freeze all regions from the same frame before asynchronous recognition.
 const crops=Object.fromEntries(Object.entries(regions).filter(([k])=>includeSong||k!=='song').map(([k,r])=>[k,cropImage(video,r,k==='song'?3:5)]));
 const token=epoch;
 const run=async()=>{if(token!==epoch)throw Error('OCR abgebrochen');onPhase('OCR-Modell laden …');const w=await getWorker();const result={stamp};for(const [k,c] of Object.entries(crops)){if(token!==epoch)throw Error('OCR abgebrochen');onPhase('Lese '+({song:'Song',position:'Position',duration:'Laufzeit'}[k])+' …');await w.setParameters({tessedit_pageseg_mode:k==='song'?'6':'7',tessedit_char_whitelist:k==='song'?'':'0123456789:'});const {data}=await w.recognize(c);result[k]={raw:data.text,confidence:data.confidence};}if(result.song){const lines=result.song.raw.split(/\r?\n/).map(x=>x.trim()).filter(x=>x.length>1&&/[\p{L}\p{N}]/u.test(x));result.title=lines[0]||'';result.artist=lines[1]||'';}result.seconds=parseTime(result.position.raw);result.total=parseTime(result.duration.raw);return result;};
 const task=queue.then(run);queue=task.catch(()=>{});return task;
}
