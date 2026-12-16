'use strict';
const fs=require('node:fs/promises');
const path=require('node:path').posix;
const limit=25;
const isCandidate=p=>typeof p==='string'&&p.length<=512&&path.isAbsolute(p)&&path.normalize(p)===p&&!/[\x00-\x1f\x7f]/.test(p);
function normalizeExclusions(input){
 const rows=Array.isArray(input)?input:[];
 const seen=new Set(),valid=[];
 for(const row of rows){
  if(!isCandidate(row?.path)||!['folder','file'].includes(row.kind)||seen.has(row.path))continue;
  seen.add(row.path);valid.push({path:row.path,kind:row.kind});if(valid.length===limit)break;
 }
 return valid;
}
async function safeExclusion(candidate,kind,home,privateDir,io=fs){
 if(!isCandidate(candidate)||!['folder','file'].includes(kind))return null;
 try{
   const [root,real,own,entry]=await Promise.all([io.realpath(home),io.realpath(candidate),io.stat(home),io.lstat(candidate)]);
   const privateRoot=await io.realpath(privateDir).catch(()=>privateDir);
   if(real!==candidate||!candidate.startsWith(root+'/')||
      candidate===privateRoot||candidate.startsWith(privateRoot+'/')||privateRoot.startsWith(candidate+'/')||
      entry.uid!==own.uid||entry.dev!==own.dev||entry.isSymbolicLink())return null;
   if(kind==='folder'?!entry.isDirectory():!entry.isFile())return null;
   return {path:real,kind};
 }catch{return null;}
}
function exclusionArguments(rows){
 const escape=s=>s.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&');
 return normalizeExclusions(rows).map(({path,kind})=>
  '--exclude'+(kind==='folder'?'-dir':'')+'=^'+escape(path)+(kind==='folder'?'(/|$)':'$'));
}
const useExclusions=kind=>['quick','full','folder'].includes(kind);
module.exports={normalizeExclusions,safeExclusion,exclusionArguments,useExclusions,limit};
