'use strict';
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const run=promisify(execFile);
const validId=id=>typeof id==='string' && id.length<=255 && /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_-]*){2,}$/.test(id);
function network(text){
 const context=String(text).match(/^\[Context\]\s*\r?\n([^[]*)/m)?.[1]||'';
 const values=context.match(/^shared=(.*)$/m)?.[1]?.split(';')||[];
 return values.includes('!network')?'restricted':values.includes('network')?'shared':'unspecified';
}
function createFlatpakControl({exec=run,uid=process.getuid?.(),confirm=async()=>false}={}){
 const call=async args=>(await exec('/usr/bin/flatpak',args,{timeout:8000,maxBuffer:1024*1024})).stdout;
 let busy=false;
 async function inspect(){
  if(!(uid>0))return {supported:false,apps:[]};
  try{
   const ids=[...new Set((await call(['list','--app','--columns=application'])).split(/\s+/).filter(validId))].sort().slice(0,100);
   const apps=[];
   for(let i=0;i<ids.length;i+=6)apps.push(...await Promise.all(ids.slice(i,i+6).map(async id=>{
    let access='unknown';
    try{access=network(await call(['override','--user','--show',id]));}catch{}
    return {id,access};
   })));
   return {supported:true,apps};
  }catch{return {supported:false,apps:[]};}
 }
 async function restrict(id){
  if(!validId(id)||!(uid>0)) return {outcome:'invalid'};
  if(busy)return {outcome:'busy'};
  busy=true;
  try{
   const eligible=state=>state.apps.some(row=>row.id===id&&['shared','unspecified'].includes(row.access));
   if(!eligible(await inspect()))return {outcome:'unavailable'};
   if(!await confirm(id))return {outcome:'canceled'};
   if(!eligible(await inspect()))return {outcome:'unavailable'};
   await call(['override','--user','--unshare=network',id]);
   const state=await inspect();
   return {outcome:state.apps.some(x=>x.id===id&&x.access==='restricted')?'ok':'failed',state};
  }catch{return {outcome:'failed'};}
  finally{busy=false;}
 }
 return {inspect,restrict};
}
module.exports={createFlatpakControl,network};
