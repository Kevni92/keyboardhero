import {levels,instruments,estimateTempo,pattern,judge} from './rhythm.mjs';
const $=id=>document.getElementById(id);
const colors=['#f0a75c','#67c2f0','#7dd9ae','#bc9bf4'];
const names=['Bassdrum','Snare','Hi-Hat','Becken'];
const defaults=[['Space','kick'],['KeyF','snare'],['KeyJ','snare'],['KeyD','hat'],['KeyK','hat'],['KeyS','cymbal'],['KeyL','cymbal']];
const label=k=>k==='Space'?'SPACE':k.replace(/^Key/,'').replace(/^Digit/,'');
let mapping=defaults.map(v=>v.slice()),rebind=-1,held=new Set(),flash={},ctx,analyser,source,stream,objectURL,demoBus,demoTimer,demoNext,demoStep,kind='',generation=0;
let bins,wave,previous=null,onsets=[],lastOnset=-Infinity,fluxAvg=0,bandAvg=[0,0,0],tempo=null,lastEstimate=0,anchor=null,lastSignal=0,notes=[],nextNote=null,step=0,score=0,combo=0,earned=0,attempted=0;
const game=$('game'),spectrum=$('spectrum'),gc=game.getContext('2d'),sc=spectrum.getContext('2d');
const mode=()=>$('mode').value, diff=()=>Number($('difficulty').value), now=()=>ctx?.currentTime||0;
function status(s){$('status').textContent=s;}
function resetAnalysis(){previous=null;onsets=[];lastOnset=-Infinity;fluxAvg=0;bandAvg=[0,0,0];tempo=null;anchor=null;lastEstimate=0;lastSignal=now();notes=[];nextNote=null;step=0;$('bpm').textContent='—';$('confidence').textContent='—';$('level').style.width='0%';$('diagnostic').textContent='Warte auf ein Audiosignal …';}
function resetScore(){score=combo=earned=attempted=0;$('timing').textContent='—';$('feedback').textContent='Bereit';updateScore();}
function updateScore(){$('score').textContent=score.toLocaleString('de-DE');$('combo').textContent=combo;$('accuracy').textContent=attempted?Math.round(100*earned/(100*attempted))+' %':'—';}
function cleanup(){
  generation++;clearInterval(demoTimer);demoTimer=null;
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
    // Must run in the click activation. No video frame is read or stored.
    const s=await navigator.mediaDevices.getDisplayMedia({video:true,audio:{restrictOwnAudio:true},systemAudio:'include',selfBrowserSurface:'exclude'});
    if(token!==generation){s.getTracks().forEach(t=>t.stop());return;}
    if(!s.getAudioTracks().length){s.getTracks().forEach(t=>t.stop());throw Error('Keine Audiospur. Audio im Freigabedialog aktivieren.');}
    stream=s;newContext();await ctx.resume();if(token!==generation)return;
    kind='capture';source=ctx.createMediaStreamSource(stream);source.connect(analyser);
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
    source=ctx.createMediaElementSource(el);source.connect(analyser);source.connect(ctx.destination);
    await ctx.resume();if(token!==generation)return;await el.play();if(token!==generation)return;
    el.addEventListener('seeking',()=>{if(token===generation)resetAnalysis();});
    el.addEventListener('ended',()=>{if(token===generation){resetAnalysis();status('Datei beendet');}});
    resetAnalysis();resetScore();status('Lokal: '+file.name);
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
    schedule();demoTimer=setInterval(schedule,35);status('Testbeat · 110 BPM');
  }catch(e){if(token===generation){cleanup();status(e.message);}}
}
function setMode(){notes=[];step=0;nextNote=null;combo=0;updateScore();$('gameHint').textContent=mode()==='free'?'Spiele frei; die Eingaben werden nicht bewertet.':'Triff die Noten auf der weißen Linie. Live-Noten sind rhythmische Schätzungen.';}
function drawSpectrum(){
  sc.clearRect(0,0,spectrum.width,spectrum.height);if(!analyser)return;
  const count=48;for(let i=0;i<count;i++){const j=Math.min(bins.length-1,Math.floor(Math.pow(i/(count-1),2)*bins.length));const h=bins[j]/255*65;sc.fillStyle=colors[i<13?0:i<30?1:2];sc.fillRect(i*spectrum.width/count,70-h,spectrum.width/count-2,h);}
}
function analyze(t){
  if(!analyser)return;analyser.getByteFrequencyData(bins);analyser.getFloatTimeDomainData(wave);
  const rms=Math.sqrt(wave.reduce((s,v)=>s+v*v,0)/wave.length);$('level').style.width=Math.min(100,rms*350)+'%';drawSpectrum();
  if(rms>.003)lastSignal=t;
  if(kind==='file'&&$('audio').paused){if(notes.length||tempo){resetAnalysis();}return;}
  if(kind!=='demo'&&t-lastSignal>2){if(tempo||notes.length||onsets.length)resetAnalysis();$('diagnostic').textContent='Kein Audiosignal / Pause';return;}
  const energy=[0,0,0];let flux=0;
  for(let i=1;i<bins.length;i++){const f=i*ctx.sampleRate/analyser.fftSize,b=f<180?0:f<2200?1:2;energy[b]+=bins[i]*bins[i];if(previous&&i<500)flux+=Math.max(0,bins[i]-previous[i]);}
  const sizes=[Math.max(1,Math.floor(180*analyser.fftSize/ctx.sampleRate)),Math.max(1,Math.floor(2020*analyser.fftSize/ctx.sampleRate)),Math.max(1,bins.length-Math.floor(2200*analyser.fftSize/ctx.sampleRate))];
  for(let i=0;i<3;i++){energy[i]=Math.sqrt(energy[i]/sizes[i]);const hot=energy[i]>bandAvg[i]*1.18&&energy[i]>18;$(['low','mid','high'][i]).classList.toggle('hot',hot);bandAvg[i]=bandAvg[i]*.95+energy[i]*.05;}
  if(previous&&rms>.006&&flux>Math.max(150,fluxAvg*2.15)&&t-lastOnset>.14){lastOnset=t;onsets.push(t);onsets=onsets.filter(v=>v>t-18);if(kind!=='demo'&&anchor===null)anchor=t;}
  fluxAvg=fluxAvg*.96+flux*.04;previous=new Uint8Array(bins);
  if(kind!=='demo'&&t-lastEstimate>.8){lastEstimate=t;onsets=onsets.filter(v=>v>t-18);const est=estimateTempo(onsets);if(est&&t-lastOnset<2.5){if(!tempo||Math.abs(tempo.bpm-est.bpm)>9){tempo=est;anchor=lastOnset;notes=[];nextNote=null;step=0;}else tempo={bpm:tempo.bpm*.8+est.bpm*.2,confidence:est.confidence};}else if(t-lastOnset>2.5){tempo=null;anchor=null;notes=[];nextNote=null;}}
  $('bpm').textContent=tempo?Math.round(tempo.bpm)+' BPM':'—';$('confidence').textContent=tempo?Math.round(tempo.confidence*100)+' %':'—';$('diagnostic').textContent=kind==='demo'?'Synthetischer Referenzbeat (Tempo bekannt).':tempo?'Tempo geschätzt · '+onsets.length+' Transienten im Analysefenster':'Sammle rhythmische Transienten … ('+onsets.length+')';
}
function scheduleNotes(t){
  if(mode()!=='challenge'||!tempo||anchor===null)return;
  const spacing=60/tempo.bpm/levels[diff()].sub;
  if(nextNote===null){step=Math.max(0,Math.ceil((t+1.25-anchor)/spacing));nextNote=anchor+step*spacing;}
  if(nextNote<t-.3){step+=Math.ceil((t+1.25-nextNote)/spacing);nextNote=anchor+step*spacing;if(nextNote<t+1.25)nextNote=t+1.25;}
  while(nextNote<=t+1.7){for(const lane of pattern(step,diff()))notes.push({lane,time:nextNote,state:null});step++;nextNote+=spacing;}
}
function hit(lane){
  flash[lane]=performance.now()+120;
  if($('sound').checked&&ctx&&kind!=='capture')drum(lane,now()+.005,ctx.destination);
  if(mode()==='free'){$('feedback').textContent=names[instruments.indexOf(lane)];return;}
  if(!tempo)return;
  const result=judge(notes,lane,now()-Number($('offset').value)/1000,levels[diff()].window);
  attempted++;if(result){result.note.state='hit';score+=result.points;earned+=result.points;combo++;$('feedback').textContent=result.points===100?'PERFECT':result.points===70?'GREAT':'OK';$('timing').textContent=(result.delta>=0?'+':'')+Math.round(result.delta*1000)+' ms';}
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
  if(!tempo||mode()==='free'){gc.fillStyle='#98a6ba';gc.textAlign='center';gc.font='14px system-ui';gc.fillText(mode()==='free'?'FREESTYLE':kind?'Rhythmus wird ermittelt …':'Wähle eine Audioquelle',w/2,h*.45);}
  instruments.forEach(lane=>document.querySelector('[data-lane="'+lane+'"]').classList.toggle('active',flash[lane]>performance.now()));
}
function frame(){const t=now();analyze(t);scheduleNotes(t);const window=levels[diff()].window;
  for(const n of notes){if(!n.state&&n.time<t-window-Math.max(0,Number($('offset').value)/1000)){n.state='miss';attempted++;combo=0;$('feedback').textContent='MISS';updateScore();}}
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
rebuild();requestAnimationFrame(frame);
