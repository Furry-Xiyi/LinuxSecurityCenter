'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const SCOPES=['startup','programs','downloads'];
const intervals=Object.freeze({off:0,daily:24*60*60e3,weekly:7*24*60*60e3});
function cleanScopes(value){
 if(!Array.isArray(value)||!value.length||value.some(x=>!SCOPES.includes(x)))return null;
 return SCOPES.filter(x=>value.includes(x));
}
function normalize(raw){
 const r=raw&&typeof raw==='object'?raw:{};
 return {enabled:r.enabled===true,folder:typeof r.folder==='string'?r.folder:null,
   scopes:cleanScopes(r.scopes)||[...SCOPES],
   cadence:typeof r.cadence==='string'&&Object.hasOwn(intervals,r.cadence)?r.cadence:'off',
   last:Number.isSafeInteger(r.last)&&r.last>0?r.last:0};
}
function patchScan(prev,input,now=Date.now()){
 if(!input||typeof input!=='object'||!cleanScopes(input.scopes)||typeof input.cadence!=='string'||!Object.hasOwn(intervals,input.cadence))return null;
 const cadence=input.cadence;
 return {...prev,scopes:cleanScopes(input.scopes),cadence,last:cadence===prev.cadence?prev.last:(cadence==='off'?0:now)};
}
const nextScan=p=>intervals[p.cadence]&&p.last?p.last+intervals[p.cadence]:null;
async function ownedWatchDirectory(candidate,home){
 if(!path.isAbsolute(candidate)||path.normalize(candidate)!==candidate)return null;
 try{
  const [realHome,real]=await Promise.all([fs.realpath(home),fs.realpath(candidate)]);
  const [a,b]=await Promise.all([fs.stat(realHome),fs.lstat(real)]);
  if(real!==candidate||!real.startsWith(realHome+path.sep)||!b.isDirectory()||a.dev!==b.dev||a.uid!==b.uid)return null;
  return real;
 }catch{return null;}
}
module.exports={SCOPES,normalize,patchScan,nextScan,ownedWatchDirectory};

