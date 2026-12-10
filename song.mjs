let loading;
export async function scanVideo(video,crop){
 if(!video.videoWidth)throw Error('Kein Bild verfügbar');
 if(!loading)loading=(async()=>{
  if(!globalThis.Tesseract)await new Promise((ok,fail)=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/tesseract.min.js';s.onload=ok;s.onerror=()=>fail(Error('OCR nicht verfügbar'));document.head.append(s);});
  return globalThis.Tesseract.createWorker('eng',1,{workerPath:'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js',corePath:'https://cdn.jsdelivr.net/npm/tesseract.js-core@6.0.0',langPath:'https://tessdata.projectnaptha.com/4.0.0_best_int'});
 })().catch(e=>{loading=null;throw e;});
 const worker=await loading,c=document.createElement('canvas'),x=Math.floor(video.videoWidth*crop.x),y=Math.floor(video.videoHeight*crop.y),w=Math.floor(video.videoWidth*crop.w),h=Math.floor(video.videoHeight*crop.h);
 if(w<1||h<1)throw Error('Ungültiger Ausschnitt');c.width=w*2;c.height=h*2;const g=c.getContext('2d');g.filter='grayscale(1) contrast(1.5)';g.drawImage(video,x,y,w,h,0,0,c.width,c.height);
 const {data}=await worker.recognize(c);const lines=data.text.split(/\r?\n/).map(x=>x.trim()).filter(x=>x.length>1&&/[\p{L}\p{N}]/u.test(x)&&!/^\d+:\d+$/.test(x));return {title:lines[0]||'',artist:lines[1]||'',confidence:data.confidence,raw:data.text};
}
export function songKey(t,a){return [t,a].map(x=>x.trim().toLowerCase().replace(/\s+/g,' ')).join('|');}
