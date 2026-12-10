import {levels,instruments,estimateTempo,pattern,judge} from './rhythm.mjs';
import {Detector,eligible,predict,silenceState,normalizeChart,parseChart,chartAllowed} from './live.mjs';
import {scanRegions,songKey,preset,rectFromPoints,formatTime,SongClock,resetOcr,cropImage} from './song.mjs';
const $=id=>document.getElementById(id);
const colors=['#f0a75c','#67c2f0','#7dd9ae','#bc9bf4'];
const names=['Bassdrum','Snare','Hi-Hat','Becken'];
const defaults=[['Space','kick'],['KeyF','snare'],['KeyJ','snare'],['KeyD','hat'],['KeyK','hat'],['KeyS','cymbal'],['KeyL','cymbal']];
const label=k=>k==='Space'?'SPACE':k.replace(/^Key/,'').replace(/^Digit/,'');
let mapping=defaults.map(v=>v.slice()),rebind=-1,held=new Set(),flash={},ctx,analyser,source,stream,objectURL,demoBus,demoTimer,demoNext,demoStep,kind='',generation=0;
let bins,wave,previous=null,onsets=[],lastOnset=-Infinity,fluxAvg=0,bandAvg=[0,0,0],tempo=null,lastEstimate=0,anchor=null,lastSignal=0,notes=[],nextNote=null,step=0,score=0,combo=0,earned=0,attempted=0;
let detector=new Detector(),history=[],session='idle',lastAudio=-Infinity,heard=false,pausedAt=0,chart=null,chartStart=0,chartIndex=0,ocrBusy=false,ocrLast=0,ocrCandidate='',ocrCount=0,confirmedKey='',delayNode=null,lastPlan=0,judged=[],observed=0;
let clock=new SongClock(),regions=structuredClone(preset),region='song',drag=null,lastTitleScan=-Infinity,ocrAttempt=0,appliedOrigin=null,lastClockRead=-Infinity,lastClockUI=0;
try{const stored=JSON.parse(localStorage.getItem('kh-regions-v1'));if(stored&&Object.keys(preset).every(k=>{const r=stored[k];return r&&[r.x,r.y,r.w,r.h].every(Number.isFinite)&&r.x>=0&&r.y>=0&&r.w>.005&&r.h>.005&&r.x+r.w<=1.001&&r.y+r.h<=1.001;}))regions=stored;}catch{}
const game=$('game'),spectrum=$('spectrum'),gc=game.getContext('2d'),sc=spectrum.getContext('2d');
const mode=()=>$('mode').value, diff=()=>Number($('difficulty').value), now=()=>ctx?.currentTime||0;
function status(s){$('status').textContent=s;}
function resetAnalysis(){detector.reset();history=[];observed=0;lastPlan=0;previous=null;onsets=[];lastOnset=-Infinity;fluxAvg=0;bandAvg=[0,0,0];tempo=null;anchor=null;lastEstimate=0;lastSignal=now();notes=[];nextNote=null;step=0;$('bpm').textContent='—';$('confidence').textContent='—';$('level').style.width='0%';$('diagnostic').textContent='Warte auf ein Audiosignal …';}
function resetScore(){score=combo=earned=attempted=0;$('timing').textContent='—';$('feedback').textContent='Bereit';updateScore();}
function updateScore(){$('score').textContent=score.toLocaleString('de-DE');$('combo').textContent=combo;$('accuracy').textContent=attempted?Math.round(100*earned/(100*attempted))+' %':'—';}
function cleanup(){
  generation++;ocrAttempt++;resetOcr();clock.reset();appliedOrigin=null;lastClockRead=-Infinity;lastTitleScan=-Infinity;$('trackPosition').textContent='— / —';$('trackProgress').value=0;$('syncState').textContent='Nicht synchronisiert';$('calibration').close();session='idle';heard=false;lastAudio=-Infinity;chart=null;confirmedKey='';ocrCandidate='';ocrCount=0;ocrLast=0;ocrBusy=false;judged=[];$('preview').pause();$('preview').srcObject=null;$('preview').hidden=true;$('autoOcr').checked=false;$('title').value='';$('artist').value='';$('ocrStatus').textContent='OCR aus';$('chartStatus').textContent='Kein Chart';$('sessionState').textContent='Bereit';$('startSession').disabled=true;$('endSession').disabled=true;delayNode?.disconnect();delayNode=null;clearInterval(demoTimer);demoTimer=null;
  if(stream){for(const t of stream.getTracks())t.stop();stream=null;}
  source?.disconnect();source=null;demoBus?.disconnect();demoBus=null;
  const el=$('audio');el.pause();el.removeAttribute('src');el.load();el.hidden=true;if(objectURL){URL.revokeObjectURL(objectURL);objectURL=null;}
  if(ctx){void ctx.close().catch(()=>{});ctx=null;}analyser=null;kind='';held.clear();resetAnalysis();$('held').textContent='—';$('stop').disabled=true;$('capture').disabled=false;$('demo').disabled=false;$('file').disabled=false;status('Bereit');
}
function newContext(){ctx=new AudioContext({latencyHint:'interactive'});analyser=ctx.createAnalyser();analyser.fftSize=2048;analyser.smoothingTimeConstant=.15;bins=new Uint8Array(analyser.frequencyBinCount);wave=new Float32Array(analyser.fftSize);}
async function capture(){
  cleanup();if(!navigator.mediaDevices?.getDisplayMedia){status('Audiofreigabe nicht verfügbar (HTTPS / Browser prüfen)');return;}
  const token=generation;$('capture').disabled=$('demo').disabled=$('file').disabled=true;$('stop').disabled=false;status('Warte auf Freigabe …');
  try{
    // Must run in the click activation. Video frames are read only for opt-in local OCR.
    const s=await navigator.mediaDevices.getDisplayMedia({video:true,audio:{restrictOwnAudio:true},systemAudio:'include',selfBrowserSurface:'exclude'});
    if(token!==generation){s.getTracks().forEach(t=>t.stop());return;}
    if(!s.getAudioTracks().length){s.getTracks().forEach(t=>t.stop());throw Error('Keine Audiospur. Audio im Freigabedialog aktivieren.');}
    stream=s;newContext();await ctx.resume();if(token!==generation)return;
    kind='capture';source=ctx.createMediaStreamSource(stream);source.connect(analyser);$('preview').srcObject=new MediaStream(stream.getVideoTracks());void $('preview').play().catch(()=>{});$('startSession').disabled=false;
    for(const t of stream.getTracks())t.addEventListener('ended',()=>{if(token===generation){cleanup();status('Freigabe beendet');}},{once:true});
    $('sound').checked=false;resetAnalysis();resetScore();status('Audiofreigabe aktiv');$('capture').disabled=$('demo').disabled=$('file').disabled=false;
  }catch(e){if(token===generation){cleanup();status(e.message||'Audiofreigabe abgebrochen');}}
}
async function local(file){
  cleanup();const token=generation;$('stop').disabled=false;
  try{
    newContext();kind='file';objectURL=URL.createObjectURL(file);
    // Each new context gets a new media element; source nodes cannot be rebound.
    const el=new Audio();el.src=objectURL;el.preload='auto';
    // Visible controls use the same element as the graph.
    const old=$('audio');el.id='audio';el.controls=true;old.replaceWith(el);
    source=ctx.createMediaElementSource(el);source.connect(analyser);delayNode=ctx.createDelay(3);delayNode.delayTime.value=1.7;source.connect(delayNode);delayNode.connect(ctx.destination);
    await ctx.resume();if(token!==generation)return;await el.play();if(token!==generation)return;
    el.addEventListener('seeking',()=>{if(token===generation){resetAnalysis();finish('Position geändert · neu starten');}});
    el.addEventListener('ended',()=>{if(token===generation)status('Datei beendet · Audio-Nachlauf');});
    resetAnalysis();resetScore();$('title').value=file.name.replace(/\.[^.]+$/,'');$('startSession').disabled=false;status('Lokal: '+file.name+' · Audio-Vorlauf 1,7 s');
  }catch(e){if(token===generation){cleanup();status(e.message);}}
}
function drum(lane,t,bus){
  if(!ctx||!bus)return;
  const gain=ctx.createGain();gain.connect(bus);
  const dur=lane==='kick'?.17:lane==='cymbal'?.25:lane==='snare'?.13:.055;
  gain.gain.setValueAtTime(lane==='kick'?.5:lane==='snare'?.25:.12,t);gain.gain.exponentialRampToValueAtTime(.001,t+dur);
  if(lane==='kick'){const osc=ctx.createOscillator();osc.frequency.setValueAtTime(130,t);osc.frequency.exponentialRampToValueAtTime(42,t+dur);osc.connect(gain);osc.start(t);osc.stop(t+dur);osc.onended=()=>{osc.disconnect();gain.disconnect();};}
  else{const buffer=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*dur),ctx.sampleRate),data=buffer.getChannelData(0);for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
    const node=ctx.createBufferSource(),filter=ctx.createBiquadFilter();node.buffer=buffer;filter.type='highpass';filter.frequency.value=lane==='snare'?800:lane==='hat'?6500:3500;node.connect(filter);filter.connect(gain);node.start(t);node.onended=()=>{node.disconnect();filter.disconnect();gain.disconnect();};}
}
async function demo(){
  cleanup();const token=generation;$('stop').disabled=false;
  try{newContext();await ctx.resume();if(token!==generation)return;kind='demo';demoBus=ctx.createGain();demoBus.gain.value=.65;demoBus.connect(ctx.destination);demoBus.connect(analyser);resetAnalysis();resetScore();demoNext=now()+1.65;demoStep=0;anchor=demoNext;tempo={bpm:110,confidence:1};nextNote=anchor;step=0;
    const schedule=()=>{while(demoNext<now()+.15){drum('hat',demoNext,demoBus);if(demoStep%2===0)drum(demoStep%4===0?'kick':'snare',demoNext,demoBus);if(demoStep%8===0)drum('cymbal',demoNext,demoBus);demoNext+=60/110/2;demoStep++;}};
    schedule();demoTimer=setInterval(schedule,35);session='playing';$('sessionState').textContent='Testbeat läuft';$('startSession').disabled=$('endSession').disabled=false;status('Testbeat · 110 BPM');
  }catch(e){if(token===generation){cleanup();status(e.message);}}
}
function setMode(){chartIndex=0;notes=[];step=0;nextNote=null;combo=0;updateScore();$('gameHint').textContent=mode()==='free'?'Spiele frei; die Eingaben werden nicht bewertet.':'Triff die Noten auf der weißen Linie. Live-Noten sind rhythmische Schätzungen.';}
function drawSpectrum(){
  sc.clearRect(0,0,spectrum.width,spectrum.height);if(!analyser)return;
  const count=48;for(let i=0;i<count;i++){const j=Math.min(bins.length-1,Math.floor(Math.pow(i/(count-1),2)*bins.length));const h=bins[j]/255*65;sc.fillStyle=colors[i<13?0:i<30?1:2];sc.fillRect(i*spectrum.width/count,70-h,spectrum.width/count-2,h);}
}
function analyze(t){
  if(!analyser)return;analyser.getByteFrequencyData(bins);analyser.getFloatTimeDomainData(wave);
  const rms=Math.sqrt(wave.reduce((s,v)=>s+v*v,0)/wave.length);$('level').style.width=Math.min(100,rms*350)+'%';drawSpectrum();
  if(rms>.004){lastSignal=t;lastAudio=t;if(session==='playing'||session==='paused')heard=true;}
  if(kind!=='demo'&&heard&&(session==='playing'||session==='paused')){
    const state=silenceState(t-lastAudio-(kind==='file'?1.7:0),Number($('silence').value));
    if(state==='ended')finish('Stille · mögliches Songende');
    else if(state==='paused'&&session==='playing'){session='paused';pausedAt=t;notes=[];$('sessionState').textContent='Pause · kein Signal';}
    else if(state==='playing'&&session==='paused'){session='playing';if(kind==='capture'&&clock.moving&&clock.origin!==null)chartStart=clock.origin;else chartStart+=t-pausedAt;chartIndex=0;$('sessionState').textContent='Spielt';}
  }
  if(kind!=='demo'&&t-lastSignal>2){$('diagnostic').textContent='Kein Audiosignal / Pause';return;}
  const energy=[0,0,0];let flux=0;
  for(let i=1;i<bins.length;i++){const f=i*ctx.sampleRate/analyser.fftSize,b=f<180?0:f<2200?1:2;energy[b]+=bins[i]*bins[i];if(previous&&i<500)flux+=Math.max(0,bins[i]-previous[i]);}
  const sizes=[Math.max(1,Math.floor(180*analyser.fftSize/ctx.sampleRate)),Math.max(1,Math.floor(2020*analyser.fftSize/ctx.sampleRate)),Math.max(1,bins.length-Math.floor(2200*analyser.fftSize/ctx.sampleRate))];
  for(let i=0;i<3;i++){energy[i]=Math.sqrt(energy[i]/sizes[i]);const hot=energy[i]>bandAvg[i]*1.18&&energy[i]>18;$(['low','mid','high'][i]).classList.toggle('hot',hot);bandAvg[i]=bandAvg[i]*.95+energy[i]*.05;}
  if(previous&&rms>.006&&flux>Math.max(150,fluxAvg*2.15)&&t-lastOnset>.14){lastOnset=t;onsets.push(t);onsets=onsets.filter(v=>v>t-18);if(kind!=='demo'&&anchor===null)anchor=t;}
  fluxAvg=fluxAvg*.96+flux*.04;previous=new Uint8Array(bins);
  if(kind!=='demo'){const detected=detector.process(bins,ctx.sampleRate,analyser.fftSize,t,rms);for(const n of detected){history.push(n);observed++;$('lastDetected').textContent=names[instruments.indexOf(n.lane)]+' · '+Math.round(n.strength*100)+' %';if(session==='playing'){flash[n.lane]=performance.now()+95;if(kind==='file'&&!chart&&mode()==='challenge'&&eligible(n,diff()))notes.push({...n,time:t+1.7,state:null});}}history=history.filter(n=>n.time>t-20);$('onsetCount').textContent=observed;}
  if(kind!=='demo'&&t-lastEstimate>.8){lastEstimate=t;onsets=onsets.filter(v=>v>t-18);const est=estimateTempo(onsets);if(est&&t-lastOnset<2.5){if(!tempo||Math.abs(tempo.bpm-est.bpm)>9){tempo=est;anchor=lastOnset;}else tempo={bpm:tempo.bpm*.8+est.bpm*.2,confidence:est.confidence};}else if(t-lastOnset>2.5){tempo=null;anchor=null;nextNote=null;}}
  $('bpm').textContent=tempo?Math.round(tempo.bpm)+' BPM':'—';$('confidence').textContent=tempo?Math.round(tempo.confidence*100)+' %':'—';$('diagnostic').textContent=kind==='demo'?'Synthetischer Referenzbeat (Tempo bekannt).':tempo?'Tempo geschätzt · '+onsets.length+' Transienten im Analysefenster':'Sammle rhythmische Transienten … ('+onsets.length+')';
}
function scheduleNotes(t){
  if(session!=='playing'||mode()!=='challenge')return;
  if(kind!=='demo'){
    if(chart){while(chartIndex<chart.length&&chart[chartIndex].time+chartStart<t-.10)chartIndex++;while(chartIndex<chart.length&&chart[chartIndex].time+chartStart<=t+1.7){const i=chartIndex++,n=chart[i];if(chartAllowed(n,diff(),i))notes.push({...n,time:n.time+chartStart,state:null});}return;}
    if(kind==='file'||t-lastPlan<.08)return;lastPlan=t;
    notes=notes.filter(n=>!n.predicted||n.time<t+.45);
    for(const n of predict(history,t,tempo).filter(n=>eligible(n,diff()))){if(!notes.some(x=>x.lane===n.lane&&Math.abs(x.time-n.time)<.10)&&!judged.some(x=>x.lane===n.lane&&Math.abs(x.time-n.time)<.14))notes.push({...n,state:null});}return;
  }
  if(!tempo||anchor===null)return;
  const spacing=60/tempo.bpm/levels[diff()].sub;
  if(nextNote===null){step=Math.max(0,Math.ceil((t+1.25-anchor)/spacing));nextNote=anchor+step*spacing;}
  if(nextNote<t-.3){step+=Math.ceil((t+1.25-nextNote)/spacing);nextNote=anchor+step*spacing;if(nextNote<t+1.25)nextNote=t+1.25;}
  while(nextNote<=t+1.7){for(const lane of pattern(step,diff()))notes.push({lane,time:nextNote,state:null});step++;nextNote+=spacing;}
}
function hit(lane){
  flash[lane]=performance.now()+120;
  if($('sound').checked&&ctx&&kind!=='capture')drum(lane,now()+.005,ctx.destination);
  if(mode()==='free'){$('feedback').textContent=names[instruments.indexOf(lane)];return;}
  if(session!=='playing')return;
  if(kind==='capture'&&!chart&&!notes.some(n=>n.lane===lane&&!n.state&&Math.abs(n.time-now())<.35)){$('feedback').textContent='FREI · keine sichere Vorhersage';return;}
  const result=judge(notes,lane,now()-Number($('offset').value)/1000,levels[diff()].window);
  attempted++;if(result){result.note.state='hit';judged.push({lane,time:result.note.time});score+=result.points;earned+=result.points;combo++;$('feedback').textContent=result.points===100?'PERFECT':result.points===70?'GREAT':'OK';$('timing').textContent=(result.delta>=0?'+':'')+Math.round(result.delta*1000)+' ms';}
  else{combo=0;$('feedback').textContent='MISS';$('timing').textContent='—';}updateScore();
}
function render(t){
  const rect=game.getBoundingClientRect(),dpr=Math.min(2,window.devicePixelRatio||1),w=rect.width,h=rect.height;
  if(game.width!==Math.round(w*dpr)||game.height!==Math.round(h*dpr)){game.width=Math.round(w*dpr);game.height=Math.round(h*dpr);}gc.setTransform(dpr,0,0,dpr,0,0);gc.clearRect(0,0,w,h);
  const laneW=w/4,line=h-30,look=1.7;
  instruments.forEach((lane,i)=>{gc.fillStyle=i%2?'#171f2d':'#131a26';gc.fillRect(i*laneW,0,laneW-1,h);if(flash[lane]>performance.now()){gc.fillStyle=colors[i]+'33';gc.fillRect(i*laneW,line-18,laneW-1,48);}});
  if(tempo&&mode()==='challenge'){const period=60/tempo.bpm;for(let i=0;i<5;i++){const y=line-i*period/look*line;if(y<0)break;gc.fillStyle='#283244';gc.fillRect(0,y,w,1);}}
  gc.fillStyle='#ecf3ff';gc.fillRect(0,line,w,2);
  for(const n of notes){if(n.state)continue;const i=instruments.indexOf(n.lane),y=line-(n.time-t)/look*line;if(y<-12||y>h+12)continue;gc.fillStyle=colors[i];gc.fillRect(i*laneW+laneW*.12,y-5,laneW*.76,10);}
  if(session!=='playing'||mode()==='free'||(!tempo&&!chart&&kind==='demo')){gc.fillStyle='#98a6ba';gc.textAlign='center';gc.font='14px system-ui';gc.fillText(mode()==='free'?'FREESTYLE':session==='ended'?'Session beendet':session==='paused'?'Pause':session==='idle'?'Audio verbinden und Spiel starten':'Rhythmus wird ermittelt …',w/2,h*.45);}
  instruments.forEach(lane=>document.querySelector('[data-lane="'+lane+'"]').classList.toggle('active',flash[lane]>performance.now()));
}
function frame(){const t=now();analyze(t);scheduleNotes(t);judged=judged.filter(n=>n.time>t-3);if($('autoOcr').checked&&kind==='capture'&&!ocrBusy&&!$('calibration').open&&performance.now()-ocrLast>900)void scan(false);if(performance.now()-lastClockUI>150){lastClockUI=performance.now();updateClockUI(t);}const window=levels[diff()].window;
  for(const n of notes){if(!n.state&&n.time<t-window-Math.max(0,Number($('offset').value)/1000)){n.state='miss';judged.push({lane:n.lane,time:n.time});attempted++;combo=0;$('feedback').textContent='MISS';updateScore();}}
  notes=notes.filter(n=>!n.state&&n.time>t-1);render(t);requestAnimationFrame(frame);
}
function rebuild(){
  $('pads').replaceChildren();instruments.forEach((lane,i)=>{const div=document.createElement('div');div.className='pad';div.dataset.lane=lane;div.style.setProperty('--lane',colors[i]);const b=document.createElement('b'),span=document.createElement('span');b.textContent=mapping.filter(x=>x[1]===lane).map(x=>label(x[0])).join(' / ');span.textContent=names[i];div.append(b,span);$('pads').append(div);});
  $('bindings').replaceChildren();mapping.forEach(([key,lane],i)=>{const b=document.createElement('button'),k=document.createElement('b'),s=document.createElement('small');k.textContent=rebind===i?'…':label(key);s.textContent=names[instruments.indexOf(lane)];b.append(k,s);b.onclick=()=>{rebind=i;rebuild();};$('bindings').append(b);});
}
document.addEventListener('keydown',e=>{if(rebind>=0){e.preventDefault();if(e.code==='Escape'){rebind=-1;rebuild();return;}if(!/^(Key[A-Z]|Digit[0-9]|Space|Arrow(Left|Right|Up|Down))$/.test(e.code)||mapping.some((x,i)=>i!==rebind&&x[0]===e.code)){status('Bitte eine freie Buchstaben-, Ziffern-, Pfeil- oder Leertaste wählen');return;}mapping[rebind][0]=e.code;rebind=-1;rebuild();status('Tastenbelegung geändert');return;}
  if(e.target instanceof HTMLElement&&['INPUT','SELECT','TEXTAREA','BUTTON','AUDIO'].includes(e.target.tagName))return;
  if(e.ctrlKey||e.altKey||e.metaKey)return;const m=mapping.find(x=>x[0]===e.code);if(!m)return;e.preventDefault();if(e.repeat||held.has(e.code))return;held.add(e.code);$('held').textContent=[...held].map(label).join(' + ');hit(m[1]);});
document.addEventListener('keyup',e=>{held.delete(e.code);$('held').textContent=[...held].map(label).join(' + ')||'—';});
window.addEventListener('blur',()=>{held.clear();$('held').textContent='—';});
$('capture').onclick=()=>{void capture();$('capture').blur();};$('demo').onclick=()=>{void demo();$('demo').blur();};$('stop').onclick=cleanup;
$('file').onchange=e=>{const f=e.target.files[0];if(f)void local(f);e.target.value='';e.target.blur();};
$('difficulty').onchange=()=>{setMode();$('difficulty').blur();};$('mode').onchange=()=>{setMode();$('mode').blur();};
$('offset').oninput=()=>$('offsetValue').textContent=$('offset').value+' ms';$('reset').onclick=()=>{resetScore();$('reset').blur();};
$('defaults').onclick=()=>{mapping=defaults.map(v=>v.slice());rebind=-1;rebuild();$('defaults').blur();};
function start(){
 if(!ctx)return;notes=[];judged=[];resetScore();session='playing';heard=now()-lastAudio<.5;lastPlan=0;
 const pos=kind==='file'?Math.max(0,$('audio').currentTime-1.7):kind==='capture'&&clock.last&&now()-lastClockRead<6?clock.position(now()):Math.max(0,Number($('position').value)||0);chartStart=now()-pos;appliedOrigin=chartStart;chartIndex=0;nextNote=null;
 $('sessionState').textContent=chart?'Spielt · Chart':kind==='file'?'Spielt · Audio-Vorlauf':kind==='demo'?'Testbeat läuft':'Spielt · Live-Vorhersage';$('endSession').disabled=false;$('startSession').blur();
}
function finish(reason){if(session==='idle'||session==='ended')return;session='ended';notes=[];combo=0;updateScore();$('sessionState').textContent='Beendet · '+reason;$('feedback').textContent='Ergebnis: '+score.toLocaleString('de-DE')+' Punkte';$('endSession').disabled=true;}
function confirmSong(){const title=$('title').value.trim(),artist=$('artist').value.trim();if(!title)return;const key=songKey(title,artist);if(confirmedKey&&key!==confirmedKey){clock.reset();appliedOrigin=null;lastClockRead=-Infinity;finish('Songwechsel');chart=null;history=[];detector.reset();tempo=null;notes=[];$('chartStatus').textContent='Songwechsel · neuen Chart laden';}confirmedKey=key;$('ocrStatus').textContent='Song bestätigt: '+title+' · '+artist;}
function updateClockUI(t){
 const p=clock.position(t),duration=clock.duration;
 $('trackPosition').textContent=formatTime(p)+' / '+formatTime(duration);
 $('trackProgress').value=p!==null&&duration?p/duration:0;
 if(kind==='capture'&&clock.last&&t-lastClockRead>6)$('syncState').textContent='Zeitmessung veraltet';
}
function applyClock(read,t){
 if(read.seconds===null||read.total===null||read.seconds>read.total||read.position.confidence<35||read.duration.confidence<35)return false;
 const s=clock.sample(read.seconds,read.total,read.stamp);if(!s)return false;
 lastClockRead=read.stamp;
 $('syncState').textContent=s.type==='pending'?'Positionssprung wird geprüft':s.type==='hold'&&!clock.moving?'Zeit steht / Pause':'Zeit erkannt · OCR (Sekundenauflösung)';
 if(s.type==='pending')return true;
 if(chart&&kind==='capture'&&session==='playing'&&clock.moving&&t-read.stamp<4){
  const desired=clock.origin;
  if(s.type==='seek'||Math.abs(desired-chartStart)>1.5){chartStart=desired;chartIndex=0;notes=[];judged=[];$('syncState').textContent='Chart neu synchronisiert';}
  else if(Math.abs(desired-chartStart)>.025){const adjustment=Math.max(-.06,Math.min(.06,desired-chartStart));chartStart+=adjustment;for(const n of notes)n.time+=adjustment;}
 }
 updateClockUI(t);return true;
}
async function scan(force=true){
 if(ocrBusy||kind!=='capture')return;
 const token=generation,attempt=++ocrAttempt;ocrBusy=true;ocrLast=performance.now();const includeSong=force||performance.now()-lastTitleScan>5000;
 let timeout,lastPhase='Start';
 try{
  $('ocrStatus').textContent='OCR startet …';
  const task=scanRegions($('preview'),regions,includeSong,now(),phase=>{if(token===generation&&attempt===ocrAttempt){lastPhase=phase;$('ocrStatus').textContent=phase;}});
  const r=await Promise.race([task,new Promise((_,reject)=>{timeout=setTimeout(()=>reject(Error('OCR-Zeitüberschreitung bei: '+lastPhase+' · Bitte erneut versuchen.')),90000);})]);
  if(token!==generation||attempt!==ocrAttempt)return;
  if(includeSong){lastTitleScan=performance.now();if(r.title&&r.artist&&r.song.confidence>=50){const key=songKey(r.title,r.artist);ocrCount=key===ocrCandidate?ocrCount+1:1;ocrCandidate=key;
   if(ocrCount>=2&&key!==confirmedKey){$('title').value=r.title;$('artist').value=r.artist;confirmSong();}
   else if(!confirmedKey&&!$('title').value){$('title').value=r.title;$('artist').value=r.artist;}
  }else{ocrCandidate='';ocrCount=0;}}
  const valid=applyClock(r,now());
  $('ocrRaw').textContent=[r.song?.raw||'',r.position.raw,r.duration.raw].join(' | ');
  $('ocrStatus').textContent=valid?'Zeit erkannt'+(includeSong&&r.title?' · '+r.title:''):'Zeit nicht erkannt · Bereiche prüfen';
 }catch(e){if(token===generation&&attempt===ocrAttempt){$('ocrStatus').textContent=e.message;resetOcr();$('autoOcr').checked=false;}}finally{clearTimeout(timeout);if(token===generation&&attempt===ocrAttempt)ocrBusy=false;}
}
const regionNames={song:'Titel / Interpret',position:'Aktuelle Zeit',duration:'Gesamtdauer'};
function drawRegions(){
 const layer=$('regionLayer');layer.replaceChildren();
 for(const [k,r] of Object.entries(regions)){const el=document.createElement('div');el.className='region '+k+(region===k?' chosen':'');Object.assign(el.style,{left:r.x*100+'%',top:r.y*100+'%',width:r.w*100+'%',height:r.h*100+'%'});el.dataset.name=regionNames[k];layer.append(el);}
 for(const b of document.querySelectorAll('[data-region]'))b.setAttribute('aria-pressed',String(b.dataset.region===region));
 for(const k of Object.keys(regions)){const dest=$('crop-'+k);try{const c=cropImage($('preview'),regions[k],3);dest.width=c.width;dest.height=c.height;dest.getContext('2d').drawImage(c,0,0);}catch{}}
}
function saveRegions(){try{localStorage.setItem('kh-regions-v1',JSON.stringify(regions));}catch{}}
function coords(e){const r=$('regionLayer').getBoundingClientRect();return {x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height};}
$('regionLayer').onpointerdown=e=>{if(e.button!==0)return;drag={start:coords(e),old:{...regions[region]},id:e.pointerId};$('regionLayer').setPointerCapture(e.pointerId);e.preventDefault();};
$('regionLayer').onpointermove=e=>{if(!drag||drag.id!==e.pointerId)return;regions[region]=rectFromPoints(drag.start,coords(e));drawRegions();};
$('regionLayer').onpointerup=e=>{if(!drag||drag.id!==e.pointerId)return;const r=rectFromPoints(drag.start,coords(e));regions[region]=r.w>=.005&&r.h>=.005?r:drag.old;drag=null;saveRegions();drawRegions();};
$('regionLayer').onpointercancel=()=>{if(drag){regions[region]=drag.old;drag=null;drawRegions();}};
for(const b of document.querySelectorAll('[data-region]'))b.onclick=()=>{region=b.dataset.region;drawRegions();};
$('preset').onclick=()=>{regions=structuredClone(preset);saveRegions();drawRegions();};
$('calibrate').onclick=()=>{if(kind!=='capture'){$('ocrStatus').textContent='Zuerst Fenster freigeben';return;}$('preview').hidden=false;$('calibration').showModal();drawRegions();};
$('calibration').addEventListener('close',()=>{$('preview').hidden=true;drag=null;});
$('doneCalibration').onclick=()=>{$('calibration').close();clock.reset();lastClockRead=-Infinity;lastTitleScan=-Infinity;ocrCount=0;ocrCandidate='';$('autoOcr').checked=true;void scan(true);};
$('preview').addEventListener('loadedmetadata',()=>{if($('calibration').open)drawRegions();});
$('startSession').onclick=start;$('endSession').onclick=()=>finish('Manuell');$('confirmSong').onclick=confirmSong;$('scanSong').onclick=()=>{void scan(true);$('scanSong').blur();};
$('autoOcr').onchange=()=>{if($('autoOcr').checked){if(kind!=='capture'){$('autoOcr').checked=false;$('ocrStatus').textContent='Zuerst Fenster freigeben';return;}void scan(true);}else{ocrAttempt++;resetOcr();ocrBusy=false;$('ocrStatus').textContent='OCR aus';}};
$('findChart').onclick=()=>{if(!$('title').value.trim()){$('chartStatus').textContent='Zuerst Titel eingeben';return;}window.open('https://www.enchor.us/?name='+encodeURIComponent($('title').value.trim())+'&artist='+encodeURIComponent($('artist').value.trim()),'_blank','noopener,noreferrer');};
$('chartFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;const token=generation;try{if(f.size>8000000)throw Error('Chart zu groß');const raw=await f.text();const parsed=f.name.toLowerCase().endsWith('.chart')?parseChart(raw):normalizeChart(JSON.parse(raw));if(token!==generation)return;chart=parsed;notes=[];chartIndex=0;finish('Chart geladen · neu starten');$('chartStatus').textContent=f.name+' · '+chart.length+' Noten · OCR-Zeit oder manuelle Position beim Start';}catch(err){$('chartStatus').textContent=err.message;}};
$('clearChart').onclick=()=>{chart=null;notes=[];finish('Chart entfernt · neu starten');$('chartStatus').textContent='Kein Chart';};
$('resync').onclick=()=>{if(!chart||session!=='playing')return;chartStart=now()-(kind==='capture'&&clock.last&&now()-lastClockRead<6?clock.position(now()):Math.max(0,Number($('position').value)||0));chartIndex=0;notes=[];judged=[];$('chartStatus').textContent='Chart neu ausgerichtet';$('resync').blur();};
rebuild();requestAnimationFrame(frame);
