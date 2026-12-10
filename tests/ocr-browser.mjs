import {chromium} from 'playwright';
import assert from 'node:assert/strict';
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage();
 const external=[],errors=[];
 await page.route('**/*',route=>{const url=new URL(route.request().url());if(url.protocol==='http:'&&url.hostname==='127.0.0.1')return route.continue();external.push(url.href);return route.abort();});
 page.on('pageerror',err=>errors.push(err.message));
 await page.goto('http://127.0.0.1:8123/keyboardhero/');
 const result=await page.evaluate(async()=>{
  const {scanRegions,resetOcr}=await import('./song.mjs');
  const c=document.createElement('canvas');c.width=1280;c.height=720;
  const g=c.getContext('2d');g.fillStyle='black';g.fillRect(0,0,c.width,c.height);g.fillStyle='white';g.font='24px Arial';g.fillText('Whisper Of A Dream',45,670);g.fillText('Holding Absence',45,700);g.fillText('1:24',480,700);g.fillText('4:24',820,700);
  const stream=c.captureStream(10),v=document.createElement('video');v.muted=true;v.srcObject=stream;document.body.append(v);
  try{
   await v.play();
   const regions={song:{x:30/1280,y:640/720,w:300/1280,h:78/720},position:{x:465/1280,y:675/720,w:80/1280,h:42/720},duration:{x:805/1280,y:675/720,w:80/1280,h:42/720}};
   const out=await scanRegions(v,regions,true,42,phase=>console.log(phase));
   return out;
  }finally{resetOcr();stream.getTracks().forEach(t=>t.stop());v.remove();}
 });
 console.log(JSON.stringify(result));
 assert.match(result.title,/Whisper Of A Dream/i);
 assert.match(result.artist,/Holding Absence/i);
 assert.equal(result.seconds,84);
 assert.equal(result.total,264);
 assert.equal(result.stamp,42);
 assert.deepEqual(external,[]);
 assert.deepEqual(errors,[]);
}finally{await browser.close();}
