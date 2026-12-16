'use strict';
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const run=promisify(execFile), schema='org.gnome.desktop.screensaver';
const validDelays=Object.freeze([0,30,60,120,300]);
function createAccountLock({exec=run,env=process.env,uid=process.getuid?.()}={}){
 let busy=false;
 const supported=process.platform==='linux' && Number.isInteger(uid) && uid>0 &&
   /(?:^|:)(?:GNOME|ubuntu)(?::|$)/i.test(env.XDG_CURRENT_DESKTOP||'') && !!env.DBUS_SESSION_BUS_ADDRESS;
 const setting=async(op,key,value,source=schema)=> (await exec('/usr/bin/gsettings',[op,source,key,...(value===undefined?[]:[value])],{timeout:3000,maxBuffer:4096,env:{...env,LC_ALL:'C'}})).stdout.trim();
 async function inspect(){
   if(!supported)return {supported:false};
   try{
     const results=await Promise.all(['lock-enabled','lock-delay'].flatMap(key=>[setting('get',key),setting('writable',key)]));
     const [enabled,enabledWritable,delay,delayWritable]=results;
     const idle=await setting('get','idle-delay',undefined,'org.gnome.desktop.session').catch(()=>null);
     if(!['true','false'].includes(enabled)||!/^uint32 \d+$/.test(delay))return {supported:false};
     return {supported:true,enabled:enabled==='true',enabledWritable:enabledWritable==='true',
       delay:Number(delay.slice(7)),delayWritable:delayWritable==='true', screenBlanking:idle==null?null:idle!=='uint32 0'};
   }catch{return {supported:false};}
 }
 async function change(d){
   if(busy)return {outcome:'busy'};
   if(!d||typeof d!=='object'||Object.keys(d).length!==1||
       !(d.enable===true||validDelays.includes(d.delay)))return {outcome:'invalid'};
   busy=true;
   try{
     const before=await inspect();
     if(!before.supported)return {outcome:'unavailable',state:before};
     const enable=d.enable===true;
     if(enable?!before.enabledWritable:(!before.enabled||!before.delayWritable))
       return {outcome:'unavailable',state:before};
     await setting('set',enable?'lock-enabled':'lock-delay',enable?'true':'uint32 '+d.delay);
     const state=await inspect();
     return {outcome:(enable?state.enabled:state.delay===d.delay)?'ok':'failed',state};
   }catch{return {outcome:'failed',state:await inspect()};}
   finally{busy=false;}
 }
 return {inspect,change};
}
module.exports={createAccountLock,validDelays};
