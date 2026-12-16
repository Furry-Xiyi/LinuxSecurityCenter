'use strict';
const {tool}=require('./probes.cjs');
const fs=require('node:fs/promises');
const {constants}=require('node:fs');
const POLKIT='/usr/bin/pkexec';
const aa='/usr/sbin/aa-status',enforce='/usr/sbin/aa-enforce',complain='/usr/sbin/aa-complain';
const exec=file=>fs.access(file,constants.X_OK).then(()=>true).catch(()=>false);
function parseProfiles(text){
  try{
    const raw=JSON.parse(text).profiles;
    if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
    const all=Object.entries(raw).filter(([name,mode])=>typeof name==='string'&&typeof mode==='string');
    const profiles=all.slice(0,500).map(([name,mode])=>({name,mode}));
    return {profiles,total:all.length};
  }catch{return null;}
}
async function appArmorAvailable(){
  return process.platform==='linux'&&await exec(aa)&&await exec(POLKIT);
}
function profileFile(name){
  if(typeof name!=='string'||name.length>150)return null;
  const validAbsolute=/^\/(?:[a-zA-Z0-9_][a-zA-Z0-9_.-]*\/)*[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/;
  const validNamed=/^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/;
  if(!validNamed.test(name)&&!validAbsolute.test(name))return null;
  return '/etc/apparmor.d/'+name.replace(/^\//,'').replace(/\//g,'.');
}
async function regularProfile(file,name){
  if(!file)return false;
  try{
    const value=await fs.lstat(file);
    if(!value.isFile()||value.isSymbolicLink()||value.uid!==0||(value.mode&0o022)!==0||await fs.realpath(file)!==file)return false;
    // --names is the unprivileged parser mode: prove the file defines only
    // the exact selected profile rather than changing unrelated policy.
    const names=await tool('/usr/sbin/apparmor_parser',['--names',file],3500);
    return names.code===0&&names.out.trim()===name;
  }catch{return false;}
}
async function readAppArmor(){
  if(process.getuid?.()===0||!await appArmorAvailable())return {outcome:'unavailable'};
  const r=await tool(POLKIT,['--disable-internal-agent',aa,'--json'],90000);
  if(r.code===126)return {outcome:'canceled'};
  if(r.code!==0)return {outcome:'unavailable'};
  const parsed=parseProfiles(r.out);
  return parsed?{outcome:'ok',...parsed}:{outcome:'unavailable'};
}
function createProfileEditor({read=readAppArmor,regular=regularProfile,run=tool,available=exec,confirm=async()=>false}={}){
  let lastRead=null,busy=false;
  const destinations={enforce:'complain',complain:'enforce'};
  const programs={enforce,complain};
  async function uniqueProfile(name){
    const derived=profileFile(name);
    if(!derived)return null;
    const base=name.startsWith('/')?profileFile(name.split('/').at(-1)):null;
    const checked=await Promise.all([...new Set([derived,base].filter(Boolean))].map(async file=>await regular(file,name)?file:null));
    const matches=checked.filter(Boolean);
    return matches.length===1?matches[0]:null;
  }
  async function snapshot(){
    const result=await read();
    if(result.outcome!=='ok'){lastRead=null;return result;}
    const flags=await Promise.all([available(enforce),available(complain)]);
    const profiles=[];
    for(let i=0;i<result.profiles.length;i+=20)
      profiles.push(...await Promise.all(result.profiles.slice(i,i+20).map(async p=>{
        const action=p.mode==='complain'?'enforce':p.mode==='enforce'?'complain':null;
        if(!action)return {...p,action:null,reason:'mode'};
        if(!flags[action==='enforce'?0:1])return {...p,action:null,reason:'tool'};
        const file=await uniqueProfile(p.name);
        return file?{...p,action}:{...p,action:null,reason:'source'};
      })));
    lastRead={when:Date.now(),profiles};
    return {...result,profiles};
  }
  async function change(name,action){
    if(busy||!Object.hasOwn(programs,action)||typeof name!=='string')return {outcome:'unavailable'};
    const row=lastRead?.profiles.find(p=>p.name===name&&p.action===action);
    if(!row||Date.now()-lastRead.when>90000)return {outcome:'precheck'};
    const program=programs[action];
    busy=true;
    try{
      const file=await uniqueProfile(name);
      if(!file||!await available(POLKIT)||!await available(program))return {outcome:'unavailable'};
      if(!await confirm(name,action))return {outcome:'canceled'};
      // Check the mode again immediately before editing the profile.
      const before=await read();
      const mode=destinations[action];
      if(before?.outcome!=='ok'||!before.profiles.some(p=>p.name===name&&p.mode===mode)||await uniqueProfile(name)!==file)return {outcome:'precheck'};
      const applied=await run(POLKIT,['--disable-internal-agent',program,file],90000);
      if(applied.code!==0)return {outcome:applied.code===126?'canceled':applied.code===127?'auth':'failed',details:(applied.err||applied.out||'').slice(0,12000)};
      const result=await snapshot();
      return {outcome:result.outcome==='ok'&&result.profiles.some(p=>p.name===name&&p.mode===action)?'verified':'unverified',data:result};
    } finally{busy=false;}
  }
  return {snapshot,change};
}
module.exports={appArmorAvailable,readAppArmor,parseProfiles,profileFile,createProfileEditor};
