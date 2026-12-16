'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const {randomUUID}=require('node:crypto');
const allowed=new Set(['confirm','directory','files','save']);
const within=(value,root)=>value===root||value.startsWith(root+path.sep);

function createDialogs({send,home,privatePath,additionalRoots=[],timeout=300000}){
  let pending;
  async function roots(){ return (await Promise.all([home,...additionalRoots].map(p=>fs.realpath(p).catch(()=>null)))).filter(Boolean); }
  async function folder(value) {
    if(typeof value!=='string'||!path.isAbsolute(value)||value.length>4096)return null;
    const p=path.normalize(value);
    const options=await roots();
    if(!options.some(root=>within(p,root))||within(p,privatePath())||await fs.realpath(p).catch(()=>null)!==p)return null;
    return (await fs.lstat(p).catch(()=>null))?.isDirectory()?p:null;
  }
  function request(desc){
    if(!allowed.has(desc.kind)||pending)return Promise.resolve(null);
    return new Promise(resolve=>{
      const id=randomUUID(), finish=value=>{
        if(pending?.id!==id)return;
        clearTimeout(pending.timer);pending=null;resolve(value);
      };
      const timer=setTimeout(()=>finish(null),timeout);timer.unref?.();
      pending={id,kind:desc.kind,finish,timer};
      try{send({id,...desc});}catch{finish(null);}
    });
  }
  async function list(id,target){
    if(pending?.id!==id||pending.kind==='confirm')return null;
    try{
      const root=await fs.realpath(home);
      const options=await roots();
      const current=await folder(target??root);
      if(!current)return null;
      const items=[];
      const dir=await fs.opendir(current);
      let more=false;
      for await (const item of dir){
        if(item.name.startsWith('.')||(!item.isFile()&&!item.isDirectory()))continue;
        if(!item.isDirectory()&&pending?.kind!=='files')continue;
        if(items.length>=500){more=true;break;}
        const full=path.join(current,item.name);
        if(!within(full,privatePath()))items.push({name:item.name,path:full,dir:item.isDirectory()});
      }
      if(pending?.id!==id)return null;
      items.sort((a,b)=>Number(b.dir)-Number(a.dir)||a.name.localeCompare(b.name));
      return {current,parent:options.some(root=>path.dirname(current)!==current&&within(path.dirname(current),root))?path.dirname(current):null,items,more,roots:options};
    }catch{return null;}
  }
  async function answer(id,value){
    const entry=pending;
    if(entry?.id!==id||entry.checking)return false;
    if(value===null){entry.finish(null);return true;}
    if(entry.kind==='confirm'){if(value!==true)return false;entry.finish(true);return true;}
    entry.checking=true;
    try {
      const current=await folder(value?.dir);
      if(!current)return false;
      if(entry.kind==='directory'){entry.finish(current);return true;}
      const leaf=s=>typeof s==='string'&&s.length>0&&s.length<=240&&!s.startsWith('.')&&path.basename(s)===s&&!/[\\/\x00-\x1f\x7f]/.test(s);
      if(entry.kind==='save'){
        if(!leaf(value.name)||!value.name.toLowerCase().endsWith('.json'))return false;
        entry.finish(path.join(current,value.name));return true;
      }
      if(!Array.isArray(value.names)||!value.names.length||value.names.length>100||!value.names.every(leaf))return false;
      const files=[...new Set(value.names)].map(n=>path.join(current,n));
      for(const f of files){if(await fs.realpath(f).catch(()=>null)!==f||!(await fs.lstat(f).catch(()=>null))?.isFile())return false;}
      if(pending!==entry)return false;
      entry.finish(files);return true;
    }finally{entry.checking=false;}
  }
  return {request,list,answer,cancel:()=>pending?.finish(null)};
}
module.exports={createDialogs};
