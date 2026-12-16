'use strict';
const fs = require('node:fs/promises');
const {watch} = require('node:fs');
const path=require('node:path');
const {MAX,isDownloadName,same}=require('./protection.cjs');
function monitorDownloads(root,scan,change,{delay=3500,poll=12000}={}){
  let watcher,timer,period,stopped=false,running=false,primed=false;
  let status={state:'watching',queued:0,last:null};
  const seen=new Map(), pending=new Map();
  function update(changes){
    if(stopped)return;
    status={...status,...changes,queued:pending.size};change(status);
  }
  function schedule(){
    if(stopped)return;clearTimeout(timer);timer=setTimeout(tick,delay);timer.unref?.();
  }
  async function tick(){
    if(stopped||running)return;
    running=true;
    try{
      const base=await fs.lstat(root);
      if(!base.isDirectory()||await fs.realpath(root)!==root)throw new Error('monitor root changed');
      const dir=await fs.opendir(root);
      const available=new Set();let capped=false;
      for await (const item of dir){
        if(stopped)return;
        if(available.size>=5000){capped=true;break;}
        if(!item.isFile()||!isDownloadName(item.name))continue;
        const file=path.join(root,item.name),st=await fs.lstat(file).catch(()=>null);
        if(!st?.isFile()||st.size>MAX||st.dev!==base.dev)continue;
        available.add(file);
        const old=seen.get(file);
        if(!old||!same(st,old)){
          seen.set(file,st);
          if(primed)pending.set(file,{st,ready:Date.now()+delay});
        }
      }
      for(const file of seen.keys())if(!available.has(file)){seen.delete(file);pending.delete(file);}
      if(stopped)return;
      const batch=[];
      for(const [file,snapshot] of pending){
        if(snapshot.ready>Date.now())continue;
        const st=await fs.lstat(file).catch(()=>null);
        if(st?.isFile()&&same(st,snapshot.st)&&await fs.realpath(file).catch(()=>null)===file)batch.push(file);
        else pending.delete(file);
        if(batch.length>=24)break;
      }
      primed=true;
      if(!batch.length){update({state:capped?'limited':'watching'});return;}
      if(stopped)return;
      update({state:'scanning'});
      const verdict=await scan(batch);
      if(verdict.outcome!=='busy') for(const file of batch)pending.delete(file);
      update({state:capped?'limited':'watching',last:verdict.outcome==='busy'?status.last:verdict.outcome});
    }catch{update({state:'unavailable'});}
    finally{running=false;if(!stopped&&pending.size)schedule();}
  }
  watcher=watch(root,{persistent:false},schedule);
  watcher.on('error',()=>update({state:'unavailable'}));
  period=setInterval(tick,poll);period.unref?.();
  void tick();
  return {stop(){stopped=true;clearTimeout(timer);clearInterval(period);watcher.close();},status:()=>status};
}
module.exports={monitorDownloads};

