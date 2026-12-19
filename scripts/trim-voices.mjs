// node scripts/trim-voices.mjs [--write] from repo root
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voice-'));
const files = fs.readdirSync('assets/voice',{withFileTypes:true})
  .filter(d => d.isDirectory()).flatMap(d =>
    'select attack1 attack2 damage1 damage2 heal special faint victory'.split(' ')
      .map(c => 'assets/voice/'+d.name+'/'+c+'.mp3').filter(f => fs.existsSync(f)));

async function measure(skip = files.map(()=>0)) {
  const web = fs.mkdtempSync(path.join(dir,'web'));
  files.forEach((f,i) => fs.copyFileSync(f,path.join(web,i+'.mp3')));
  fs.writeFileSync(path.join(web,'index.html'), `<body><script>
    window.result = (async () => {
      const ctx = new OfflineAudioContext(2,1,44100), rows = [];
      for(let n=0;n<${files.length};n++){
        const a = await ctx.decodeAudioData(await (await fetch(n+'.mp3')).arrayBuffer());
        const db = [];
        for(let i=-${JSON.stringify(skip)}[n];i<a.length;i+=441){
          let power=0;
          for(let ch=0;ch<a.numberOfChannels;ch++){
            const v=a.getChannelData(ch);
            let sum=0;
            for(let j=Math.max(0,i);j<Math.min(i+441,a.length);j++) sum+=v[j]*v[j];
            power=Math.max(power,sum/Math.min(441,a.length-i));
          }
          db.push(10*Math.log10(power+1e-15));
        }
        rows.push([a.length,db,${JSON.stringify(skip)}[n]]);
      }
      return rows;
    })();
  </script>`);
  const server = spawn('python',['-u','-m','http.server','0','--bind','127.0.0.1'],{cwd:web,stdio:['ignore','pipe','ignore']});
  let chrome;
  try {
    const port = await new Promise((resolve,reject)=>{
      server.once('error',reject);
      server.once('exit',()=>reject(Error('server stopped')));
      server.stdout.once('data',s=>resolve(String(s).match(/port (\d+)/)[1]));
    });
    const profile = fs.mkdtempSync(path.join(dir,'profile'));
    const url = 'http://127.0.0.1:'+port+'/';
    chrome = spawn('C:/Program Files/Google/Chrome/Application/chrome.exe',
      ['--headless','--disable-gpu','--in-process-gpu','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--no-first-run','--disable-background-networking','--user-data-dir='+profile,'--remote-debugging-port=0',url],{stdio:'ignore'});
    await sleep(1500);
    const active = path.join(profile,'DevToolsActivePort');
    for(let t=0;t<300;t++){
      await sleep(100);
      if(!fs.existsSync(active)) continue;
      const base='http://127.0.0.1:'+parseInt(fs.readFileSync(active,'utf8'));
      const page=(await (await fetch(base+'/json')).json()).find(p=>p.url===url);
      if(!page) continue;
      const ws=new WebSocket(page.webSocketDebuggerUrl);
      try {
        const rows=await new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>reject(Error('decode timeout')),120000);
          ws.onclose=()=>{clearTimeout(timer); reject(Error('closed'));};
          ws.onerror=()=>reject(Error('Chrome connection'));
          ws.onopen=()=>ws.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{
            expression:'window.result',awaitPromise:true,returnByValue:true}}));
          ws.onmessage=e=>{
            if(JSON.parse(e.data).id!==1) return;
            const r=JSON.parse(e.data).result;
            if(r?.exceptionDetails) reject(Error(r.result.description));
            else resolve(r?.result.value);
          };
        });
        if(rows){
          ws.send(JSON.stringify({id:2,method:'Browser.close'}));
          for(let i=0;i<50 && chrome.exitCode===null;i++) await sleep(100);
          return rows;
        }
      } finally {ws.close();}
    }
    throw Error('Chrome startup timeout');
  } finally {
    server.kill();
    if(chrome?.pid && chrome.exitCode===null)
      chrome.kill();
  }
}

const threshold = -52;
function bounds([samples,db,offset=0]) {
  const start = db.findIndex(v=>v>threshold)*441;
  const end = Math.min(samples+offset,(db.findLastIndex(v=>v>threshold)+1)*441);
  if(start<0) throw Error('Silent input');
  return [start,end];
}

function trim(file,row) {
  const data=fs.readFileSync(file);
  const tag=10+data.subarray(6,10).reduce((s,b)=>s*128+b,0);
  const info=tag+((data[tag+3]>>6)===3?21:36);
  if(data.toString('ascii',0,3)!=='ID3' || data.toString('ascii',info,info+4)!=='Info'
    || data.readUInt32BE(info+4)!==15) throw Error(file);
  // These voices are MPEG-1 Layer III, 128 kbps at 44100 Hz.
  const offsets=[];
  let pos=tag;
  while(pos<data.length){
    if(data.readUInt16BE(pos)!==0xfffb || (data[pos+2]&0xfd)!==0x90) throw Error(file+' at '+pos);
    offsets.push(pos);
    pos+=417+((data[pos+2]>>1)&1);
  }
  offsets.shift(); // Info
  const count=offsets.length;
  if(pos!==data.length || data.readUInt32BE(info+8)!==count) throw Error(file);
  offsets.push(pos);
  const [start,end]=bounds(row);
  const first=Math.max(0,Math.floor((start-2646)/1152)-1); // 60 ms + reservoir
  // Preserve gapless padding by removing only full frames of decoded silence.
  const last=count-Math.max(0,Math.floor((row[0]-end-6615)/1152));
  const out=Buffer.concat([data.subarray(0,offsets[0]),data.subarray(offsets[first],offsets[last])]);
  out.writeUInt32BE(last-first,info+8);
  out.writeUInt32BE(out.length-tag,info+12);
  for(let i=0;i<100;i++) out[info+16+i]=Math.floor(i*256/100);
  return {out,first,last,count};
}
async function run() {
  const before=await measure();
  const plans=files.map((f,i)=>trim(f,before[i]));
  if(!process.argv.includes('--write')) {
    console.table(files.map((file,i)=>({file, cutFrames:plans[i].first+plans[i].count-plans[i].last})));
    return;
  }
  const originals=files.map(f=>fs.readFileSync(f));
  try {
    files.forEach((f,i)=>fs.writeFileSync(f,plans[i].out));
    // Align 10 ms windows to the original timeline, including partial first windows.
    const skip=plans.map(p=>p.first*1152%441);
    const after=await measure(skip);
    after.forEach((row,i)=>{
      const [s,e]=bounds(row), [a,b]=bounds(before[i]);
      const {first,last,count}=plans[i];
      const shift=first*1152-skip[i];
      if(s+shift!==a || Math.min(row[0]+first*1152,e+shift)!==b ||
        row[0]!==before[i][0]-(first+count-last)*1152)
        throw Error('Speech or duration changed unexpectedly: '+files[i]);
    });
    console.log('Verified',after.length,'files');
  } catch(error){
    files.forEach((f,i)=>fs.writeFileSync(f,originals[i]));
    throw error;
  }
}
try {
  await run();
} finally {
  fs.rmSync(dir,{recursive:true,force:true,maxRetries:3});
}
