'use strict';
const fs=require('node:fs/promises');
const {constants}=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const MAX=100*1024*1024;
const inDir=(p,dir)=>p!==dir&&p.startsWith(dir+path.sep);
const same=(a,b)=>a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeMs===b.mtimeMs;
const part=/\.(?:part|crdownload|download|tmp)$/i;
const isDownloadName=name=>typeof name==='string'&&name!=='.'&&name!=='..'&&path.basename(name)===name&&!part.test(name);
function findCandidates(out,roots){
  const rows=new Map();
  for(const line of out.split(/\r?\n/)){
    if(!line.endsWith(' FOUND'))continue;
    const at=line.lastIndexOf(': ');
    if(at<1)continue;
    const file=line.slice(0,at),signature=line.slice(at+2,-6);
    if(!path.isAbsolute(file)||path.normalize(file)!==file||!signature||!roots.some(root=>root===file||inDir(file,root)))continue;
    if(rows.size<50)rows.set(file,signature.slice(0,160));
  }
  return [...rows].map(([file,signature])=>({file,signature}));
}
async function safeDownloadRoot(home,env=process.env){
  const realHome=await fs.realpath(home);
  const config=path.isAbsolute(env.XDG_CONFIG_HOME||'')?env.XDG_CONFIG_HOME:path.join(realHome,'.config');
  const text=await fs.readFile(path.join(config,'user-dirs.dirs'),'utf8').catch(()=>'');
  const value=text.match(/^\s*XDG_DOWNLOAD_DIR="([^"\\]*)"\s*$/m)?.[1];
  const dir=value===undefined?path.join(realHome,'Downloads'):
    value.startsWith('$HOME/')?path.resolve(realHome,value.slice(6)):path.isAbsolute(value)?path.normalize(value):null;
  if(!dir||!inDir(dir,realHome)||await fs.realpath(dir)!==dir)throw new Error('unsafe-downloads');
  const [a,b]=await Promise.all([fs.stat(realHome),fs.stat(dir)]);
  if(!b.isDirectory()||a.dev!==b.dev||a.uid!==b.uid)throw new Error('unsafe-downloads');
  return dir;
}
function createVault(vault,home,{uid=process.getuid?.()}={}){
  let busy=false;
  const entries=new Map();
  async function base(){
    await fs.mkdir(vault,{recursive:true,mode:0o700});const st=await fs.lstat(vault);
    if(!st.isDirectory()||st.isSymbolicLink()||await fs.realpath(vault)!==vault||(uid!==undefined&&st.uid!==uid)||(st.mode&0o077))throw new Error('unsafe-vault');
    return st;
  }
  async function inspect(file){
    const root=await fs.realpath(home);
    if(!inDir(file,root)||inDir(file,vault)||await fs.realpath(file)!==file)throw new Error('unsafe-file');
    const st=await fs.lstat(file);
    if(!st.isFile()||st.nlink!==1||(uid!==undefined&&st.uid!==uid)||st.size>MAX)throw new Error('unsafe-file');
    return st;
  }
  async function tracked(rows){
    for(const row of rows){
      try{
        const st=await inspect(row.file);
        const old=[...entries.values()].find(x=>x.file===row.file&&same(x.st,st));
        if(old)continue;
        const id=randomUUID();entries.set(id,{id,...row,st,when:Date.now()});
        if(entries.size>50)entries.delete(entries.keys().next().value);
      }catch{}
    }
  }
  async function list(){
    await base();
    const quarantined=[];
    for(const id of (await fs.readdir(vault,{withFileTypes:true})).filter(x=>x.isDirectory()&&/^[a-f0-9-]{36}$/.test(x.name)).map(x=>x.name)){
      const dir=path.join(vault,id);
      try{
        const meta=JSON.parse(await fs.readFile(path.join(dir,'record.json'),'utf8'));
        const saved=await fs.lstat(path.join(dir,'sample'));
        if(saved.isFile()&&meta?.id===id&&typeof meta.file==='string'&&Number.isInteger(meta.mode))
          quarantined.push({id,file:meta.file,signature:meta.signature,when:meta.when,changed:!same(meta.st,saved)});
      }catch{}
    }
    return {pending:[...entries.values()].map(({id,file,signature,when})=>({id,file,signature,when})).reverse(),quarantined:quarantined.sort((a,b)=>b.when-a.when)};
  }
  async function isolate(id,verify){
    if(busy||!entries.has(id))return {outcome:'unavailable'};
    busy=true;const row=entries.get(id);let buffer;
    try{
      const safeVault=await base(), current=await inspect(row.file);
      if(!same(row.st,current)||current.dev!==safeVault.dev)return {outcome:'changed'};
      const dir=path.join(vault,id),saved=path.join(dir,'sample');
      buffer=await fs.mkdtemp(path.join(vault,'verify-'));
      const copy=path.join(buffer,'file');
      // Read a pinned descriptor without following symlinks. The scanner sees a copy
      // in a private directory, never input that the desktop can execute.
      const fd=await fs.open(row.file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
      try{
        if(!same(current,await fd.stat()))return {outcome:'changed'};
        const out=await fs.open(copy,'wx',0o600);
        try{
          const chunk=Buffer.alloc(128*1024);let cursor=0;
          for(let n;(n=(await fd.read(chunk,0,chunk.length,cursor)).bytesRead)>0;){
            cursor+=n;if(cursor>MAX)return {outcome:'changed'};
            await out.writeFile(chunk.subarray(0,n));
          }
        }finally{await out.close();}
        if(!same(current,await fd.stat()))return {outcome:'changed'};
      }finally{await fd.close();}
      if(!await verify(copy))return {outcome:'not-confirmed'};
      if(!same(current,await inspect(row.file)))return {outcome:'changed'};
      await fs.rm(buffer,{recursive:true,force:true});buffer=null;
      await fs.mkdir(dir,{mode:0o700});
      try{
        await fs.writeFile(path.join(dir,'record.json'),JSON.stringify({id,file:row.file,signature:row.signature,when:Date.now(),mode:current.mode&0o777,st:{dev:current.dev,ino:current.ino,size:current.size,mtimeMs:current.mtimeMs}}),{mode:0o600,flag:'wx'});
        await fs.rename(row.file,saved);
      }catch{
        await fs.rm(dir,{recursive:true,force:true}).catch(()=>{});
        return {outcome:'failed'};
      }
      const moved=await fs.lstat(saved);
      if(!same(current,moved)||moved.nlink!==1){
        // If the path changed during the move, restore without overwriting anything.
        // If restore is blocked keep the item in the private vault, never discard it.
        try{await fs.link(saved,row.file);await fs.unlink(saved);await fs.rm(dir,{recursive:true,force:true});}catch{return {outcome:'conflict'};}
        return {outcome:'changed'};
      }
      await fs.chmod(saved,0o600).catch(()=>{});entries.delete(id);return {outcome:'isolated'};
    }catch{return {outcome:'failed'};}
    finally{if(buffer)await fs.rm(buffer,{recursive:true,force:true}).catch(()=>{});busy=false;}
  }
  async function restore(id){
    if(busy||typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))return {outcome:'unavailable'};
    busy=true;
    try{
      await base();
      const dir=path.join(vault,id),saved=path.join(dir,'sample');
      if(await fs.realpath(dir)!==dir)return {outcome:'unavailable'};
      const st=await fs.lstat(saved), meta=JSON.parse(await fs.readFile(path.join(dir,'record.json'),'utf8'));
      const root=await fs.realpath(home),parent=path.dirname(meta.file);
      if(!st.isFile()||st.nlink!==1||!inDir(meta.file,root)||await fs.realpath(parent)!==parent)return {outcome:'unavailable'};
      // Hard-link publication fails if a new file exists there. Restore non-executable.
      await fs.link(saved,meta.file);
      try{await fs.unlink(saved);}catch{return {outcome:'conflict'};}
      await fs.rm(dir,{recursive:true,force:true}).catch(()=>{});
      return {outcome:'restored'};
    }catch(e){return {outcome:e.code==='EEXIST'?'conflict':'failed'};}
    finally{busy=false;}
  }
  return {tracked,list,isolate,restore};
}
module.exports={MAX,findCandidates,isDownloadName,safeDownloadRoot,createVault,same};

