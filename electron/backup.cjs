'use strict';
const fs=require('node:fs/promises');
const {constants}=require('node:fs');
const path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
const MAX=64*1024*1024,TOTAL=256*1024*1024,LIMIT=100;
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const validName=n=>typeof n==='string'&&n!=='.'&&n!=='..'&&n.length>0&&Buffer.byteLength(n)<=255&&path.basename(n)===n&&!/[\x00-\x1f\x7f/\\]/.test(n);
const bad=new Set(['/','/dev','/proc','/sys','/run']);
function safePath(p){
 if(!path.isAbsolute(p)||path.normalize(p)!==p||bad.has(p))return false;
 return ![...bad].filter(x=>x!=='/').some(root=>p.startsWith(root+'/'));
}
async function directory(dir){
 if(!safePath(dir)||await fs.realpath(dir)!==dir||!(await fs.lstat(dir)).isDirectory())throw new Error('directory');
 return dir;
}
async function readSmall(file,limit){
 if(!safePath(file)||await fs.realpath(file)!==file)throw new Error('file');
 const fd=await fs.open(file,constants.O_RDONLY|constants.O_NONBLOCK|constants.O_NOFOLLOW);
 try{
   const before=await fd.stat();
   if(!before.isFile()||before.size>limit)throw new Error('size');
   const buf=Buffer.alloc(before.size);let done=0;
   while(done<buf.length){
     const {bytesRead}=await fd.read(buf,done,buf.length-done,done);
     if(!bytesRead)throw new Error('changed');
     done+=bytesRead;
   }
   const after=await fd.stat();
   if(after.size!==before.size||after.mtimeMs!==before.mtimeMs||after.ctimeMs!==before.ctimeMs)throw new Error('changed');
   return buf;
 }finally{await fd.close();}
}
async function publish(dest,prefix,write){
  await directory(dest);
  const tmp=await fs.mkdtemp(path.join(dest,'.lsc-'));
  const display=prefix+'-'+new Date().toISOString().slice(0,10)+'-'+randomUUID().slice(0,12);
  let published=false;
  try{
    const count=await write(tmp);
    const output=path.join(dest,display);
    // Reserve the final name without overwriting another entry.
    await fs.mkdir(output,{mode:0o700});
    try{await fs.rename(tmp,output);}
    catch(e){await fs.rmdir(output).catch(()=>{});throw e;}
    published=true;
    return {outcome:'ok',destination:output,count};
  }catch{return {outcome:'failed'};}
  finally{if(!published)await fs.rm(tmp,{recursive:true,force:true}).catch(()=>{});}
}
function parseManifest(v){
 if(v?.kind!=='linux-security-center-backup'||v.version!==1||!Array.isArray(v.files)||!v.files.length||v.files.length>LIMIT)return null;
 const names=new Set();let total=0;
 for(const row of v.files){
  if(!validName(row?.name)||names.has(row.name)||!Number.isSafeInteger(row.size)||row.size<0||row.size>MAX||typeof row.sha256!=='string'||!/^[a-f0-9]{64}$/.test(row.sha256))return null;
  total+=row.size;if(total>TOTAL)return null;names.add(row.name);
 }
 return v.files;
}
async function backupFiles(files,dest){
  if(!Array.isArray(files)||!files.length||files.length>LIMIT)return {outcome:'failed'};
  try{return await publish(dest,'SecurityCenterBackup',async dir=>{
    const content=path.join(dir,'files');await fs.mkdir(content,{mode:0o700});
    const tracked=[],names=new Set();let total=0;
    for(const file of files){
      const name=path.basename(file);
      if(!validName(name)||names.has(name))throw new Error('name');
      names.add(name);
      const bytes=await readSmall(file,Math.min(MAX,TOTAL-total));
      total+=bytes.length;
      await fs.writeFile(path.join(content,name),bytes,{mode:0o600,flag:'wx'});
      tracked.push({name,size:bytes.length,sha256:digest(bytes)});
    }
    await fs.writeFile(path.join(dir,'backup.json'),JSON.stringify({kind:'linux-security-center-backup',version:1,files:tracked},null,2),{mode:0o600,flag:'wx'});
    return tracked.length;
  });}catch{return {outcome:'failed'};}
}
async function restoreFiles(source,dest){
  try{
    await directory(source);await directory(dest);
    if(source===dest||dest.startsWith(source+'/'))return {outcome:'failed'};
    const rows=parseManifest(JSON.parse(await readSmall(path.join(source,'backup.json'),128*1024)));
    if(!rows)return {outcome:'invalid'};
    return await publish(dest,'SecurityCenterRestore',async dir=>{
      const content=await directory(path.join(source,'files'));
      for(const row of rows){
        const bytes=await readSmall(path.join(content,row.name),row.size);
        if(bytes.length!==row.size||digest(bytes)!==row.sha256)throw new Error('integrity');
        await fs.writeFile(path.join(dir,row.name),bytes,{mode:0o600,flag:'wx'});
      }
      return rows.length;
    });
  }catch{return {outcome:'failed'};}
}
module.exports={backupFiles,restoreFiles,parseManifest};

