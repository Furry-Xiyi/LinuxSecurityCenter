'use strict';
const os=require('node:os');
const {isIP}=require('node:net');
const fs=require('node:fs/promises');
const {constants}=require('node:fs');
const {tool}=require('./probes.cjs');
const POLKIT='/usr/bin/pkexec', UFW='/usr/sbin/ufw', NFT='/usr/sbin/nft';
const SYSTEMCTL='/usr/bin/systemctl', FIREWALL_CMD='/usr/bin/firewall-cmd';
const ufwLogLevels=['off','low','medium','high','full'];
function parseUfwLogging(result){
  if(parseUfwStatus(result)!=='on')return null;
  const match=result.out.match(/^Logging:\s*(off|on\s*\((low|medium|high|full)\))\s*$/mi);
  return match?(match[1].toLowerCase()==='off'?'off':match[2].toLowerCase()):null;
}
const nftDenied=result=>/operation not permitted|permission denied|must be root/i.test(result.err||'');
const exec=filename=>fs.access(filename,constants.X_OK).then(()=>true).catch(()=>false);
function permitRule(source,port,proto){
  if(typeof source!=='string'||source.includes('%')||source!==source.trim()||!isIP(source)||source==='0.0.0.0'||source==='::')return null;
  if(typeof port!=='string'||!/^[1-9]\d{0,4}$/.test(port)||Number(port)>65535)return null;
  if(proto!=='tcp'&&proto!=='udp')return null;
  return {source,port,proto};
}
function ruleSpec(spec){
  const rule=permitRule(spec?.source,spec?.port,spec?.proto);
  const action=spec?.action===undefined?'allow':spec.action;
  return rule&&['allow','deny'].includes(action)?{...rule,action}:null;
}
function firewalldSpec(spec){
  const rule=ruleSpec(spec);
  if(!rule||typeof spec.zone!=='string'||!/^[A-Za-z0-9_][A-Za-z0-9_-]{0,63}$/.test(spec.zone)||typeof spec.permanent!=='boolean')return null;
  const family=isIP(rule.source)===4?'ipv4':'ipv6';
  return {...rule,zone:spec.zone,permanent:spec.permanent,rich:'rule family="'+family+'" source address="'+rule.source+'" port port="'+rule.port+'" protocol="'+rule.proto+'" '+(rule.action==='deny'?'reject':'accept')};
}
function commandFor(id,spec){
  const wrap=(file,args)=>[POLKIT,['--disable-internal-agent',file,...args]];
  switch(id){
    case 'ufw-status':return wrap(UFW,['status','verbose']);
    case 'nft-list':return wrap(NFT,['-a','list','ruleset']);
    case 'ufw-logging':return ufwLogLevels.includes(spec?.level)?wrap(UFW,['logging',spec.level]):null;
    case 'ufw-enable':return wrap(UFW,['--force','enable']);
    case 'ufw-allow':
    case 'ufw-remove':{
      const rule=ruleSpec(spec);
      return rule?wrap(UFW,[...(id==='ufw-remove'?['--force','delete']:[]),rule.action,'proto',rule.proto,'from',rule.source,'to','any','port',rule.port]):null;
    }
    case 'firewalld-add':
    case 'firewalld-remove':{
      const rule=firewalldSpec(spec);
      if(!rule)return null;
      return [FIREWALL_CMD,[...(rule.permanent?['--permanent']:[]),'--zone='+rule.zone,(id==='firewalld-add'?'--add-rich-rule=':'--remove-rich-rule=')+rule.rich]];
    }
    default:return null;
  }
}
function parseUfwStatus(result){
  if(result.code!==0)return 'unknown';
  if(/^Status:\s*active\s*$/mi.test(result.out))return 'on';
  if(/^Status:\s*inactive\s*$/mi.test(result.out))return 'off';
  return 'unknown';
}
function canonicalAddress(value){
  if(isIP(value)===4)return value;
  if(isIP(value)!==6)return null;
  try{return new URL('http://['+value+']/').hostname;}catch{return null;}
}
function hasUfwRule(result,rule){
  if(parseUfwStatus(result)!=='on')return null;
  const lines=result.out.split('\n');
  if(lines.length===1&&/^Status:\s*active$/i.test(lines[0].trim()))return false;
  if(!lines.some(line=>/^\s*To\s+Action\s+From\s*$/i.test(line)))return null;
  return lines.some(line=>{
    const m=line.match(/^\s*\[\s*\d+\]\s+(\d+)\/(tcp|udp)(?:\s+\(v6\))?\s+(ALLOW|DENY)\s+IN\s+(\S+)(?:\s+#.*)?\s*$/i);
    return m&&m[1]===rule.port&&m[2].toLowerCase()===rule.proto&&m[3].toLowerCase()===rule.action&&canonicalAddress(m[4])===canonicalAddress(rule.source);
  });
}
const isLinux=()=>process.platform==='linux'&&process.getuid?.()!==0;
function interfaces(){
  let values;try{values=os.networkInterfaces();}catch{return [];}
  return Object.entries(values).flatMap(([name,rows])=>{
    const addresses=rows.filter(row=>!row.internal).map(row=>({family:row.family,address:row.address,cidr:row.cidr}));
    return addresses.length?[{name,addresses}]:[];
  });
}
async function backend(){
  const [polkit,ufw,nft,details,fireDaemon]=await Promise.all([
    exec(POLKIT),exec(UFW),exec(NFT),tool(SYSTEMCTL,['show','--property=ActiveState','--property=LoadState','firewalld.service'],2500),tool(FIREWALL_CMD,['--state'],2500)
  ]);
  const firewalld=fireDaemon.out==='running'||/^ActiveState=active$/m.test(details.out)?'on':
    /^LoadState=not-found$/m.test(details.out)||/^ActiveState=inactive$/m.test(details.out)?'off':'unknown';
  return {ufw:polkit&&ufw,nft,firewalld,interfaces:interfaces()};
}
function canChange(state,current,now=Date.now()){
  return state.ufw&&state.firewalld==='off'&&current&&now-current.time<=90000;
}
function createFirewall({run=tool,readBackend=backend,supported=isLinux,available=exec,confirm=async()=>false,remote=()=>!!process.env.SSH_CONNECTION}={}){
  let current=null,busy=false;
  const observedZones=new Map();
  const state=async()=>({
    ...await readBackend(),
    verified:current?.time+90000>=Date.now()?current.state:'unknown',
    verifiedAt:current?.time??null,
    logging:current?.time+90000>=Date.now()?current.logging??null:null
  });
  async function perform(id,spec){
    if(!supported()||busy)return {outcome:'unavailable'};
    const cmd=commandFor(id,spec);
    if(!cmd)return {outcome:'invalid'};
    const isFire=id==='firewalld-add'||id==='firewalld-remove';
    const file=isFire?FIREWALL_CMD:cmd[1][1];
    busy=true;
    try{
      if(id==='nft-list'){
        if(!await available(NFT))return {outcome:'unavailable'};
        let result=await run(NFT,['-a','list','ruleset'],12000);
        if(result.code!==0&&nftDenied(result)){
          if(!await available(POLKIT))return {outcome:'auth'};
          result=await run(cmd[0],cmd[1],45000);
        }
        const out=result.out||'';
        if(result.timedOut)return {outcome:'timeout'};
        if(result.code===126)return {outcome:'canceled'};
        if(result.code===127||result.code!==0&&nftDenied(result))return {outcome:'auth',details:(result.err||out).slice(0,12000)};
        if(result.code==='ERR_CHILD_PROCESS_STDIO_MAXBUFFER')return {outcome:'too-large'};
        if(result.code!==0)return {outcome:'failed',details:(result.err||out).slice(0,12000)};
        return out.trim()?{outcome:'ok',details:out.slice(0,32000),truncated:out.length>32000}:{outcome:'empty'};
      }
      const back=await readBackend();
      if((!isFire&&!await available(POLKIT))||!await available(file))return {outcome:'unavailable'};
      if(isFire){
        const rule=firewalldSpec(spec);
        const seen=observedZones.get(rule.permanent);
        const ready=async()=>seen?.zones.has(rule.zone)&&Date.now()-seen.when<=90000&&
          (await readBackend()).firewalld==='on'&&!(current?.state==='on'&&Date.now()-current.time<=90000);
        if(!await ready())return {outcome:'precheck-firewalld'};
        if((id==='firewalld-remove'||rule.action==='deny')&&remote())return {outcome:'remote'};
        if(!await confirm(id,rule))return {outcome:'canceled'};
        if(!await ready())return {outcome:'precheck-firewalld'};
        const prefix=[...(rule.permanent?['--permanent']:[]),'--zone='+rule.zone];
        const query=()=>run(FIREWALL_CMD,[...prefix,'--query-rich-rule='+rule.rich],9000);
        const before=await query();
        if(before.code!==0&&before.code!==1)return {outcome:'failed',details:(before.err||before.out||'').slice(0,12000)};
        if((id==='firewalld-add'&&before.code===0)||(id==='firewalld-remove'&&before.code===1))
          return {outcome:id==='firewalld-add'?'already-present':'not-found'};
        const applied=await run(cmd[0],cmd[1],90000);
        if(applied.code!==0)return {outcome:'failed',details:(applied.err||applied.out||'').slice(0,12000)};
        const after=await query();
        return {outcome:after.code===(id==='firewalld-add'?0:1)?'verified':'unverified'};
      }
      if(id==='ufw-enable'||id==='ufw-allow'||id==='ufw-remove'||id==='ufw-logging'){
        const expected=id==='ufw-enable'?'off':'on';
        if(!canChange(back,current)||current.state!==expected)return {outcome:'precheck'};
        if((id==='ufw-enable'||id==='ufw-remove'||spec?.action==='deny')&&remote())return {outcome:'remote'};
        if(!await confirm(id,spec))return {outcome:'canceled'};
        if(!canChange(await readBackend(),current)||current.state!==expected)return {outcome:'precheck'};
      }
      const result=await run(cmd[0],cmd[1],90000);
      if(id==='ufw-status')current={time:Date.now(),state:parseUfwStatus(result),logging:parseUfwLogging(result)};
      if(id==='ufw-logging'&&result.code===0){
        const check=await run(POLKIT,['--disable-internal-agent',UFW,'status','verbose'],90000);
        current={time:Date.now(),state:parseUfwStatus(check),logging:parseUfwLogging(check)};
        return {outcome:current.logging===spec.level?'verified':'unverified'};
      }
      if(id==='ufw-enable'||id==='ufw-allow'||id==='ufw-remove')current=null;
      if(result.code===0&&(id==='ufw-allow'||id==='ufw-remove')){
        const verify=await run(POLKIT,['--disable-internal-agent',UFW,'status','numbered'],90000);
        const present=hasUfwRule(verify,ruleSpec(spec));
        return {outcome:present===(id==='ufw-allow')?'verified':'unverified'};
      }
      if(result.code===126)return {outcome:'canceled'};
      if(result.code!==0)return {outcome:result.code===127?'auth':'failed',details:(result.err||result.out||'').slice(0,12000)};
      return {outcome:'ok',details:(result.out||'').slice(0,32000),...((id==='ufw-status')?{verified:current.state}:{})};
    } finally{busy=false;}
  }
  async function readFirewalld(permanent=false){
    if(!supported()||!await available(FIREWALL_CMD))return {outcome:'unavailable'};
    const choice=permanent?['--permanent']:[];
    const result=await run(FIREWALL_CMD,[...choice,permanent?'--get-zones':'--get-active-zones']);
    if(result.code!==0)return {outcome:'unavailable'};
    const text=permanent?result.out.trim().split(/\s+/):result.out.split('\n').filter(line=>!/^\s/.test(line));
    const names=[...new Set(text.filter(line=>/^[A-Za-z0-9_-]+$/.test(line)))];
    const zones=[];
    // Avoid queuing 24 D-Bus calls at once.
    for(let i=0;i<Math.min(names.length,24);i+=4){
      await Promise.all(names.slice(i,Math.min(i+4,24)).map(async zone=>{
        const {code,out}=await run(FIREWALL_CMD,[...choice,'--zone='+zone,'--list-all']);
        return {zone,details:code===0?out.slice(0,12000):null};
      })).then(items=>zones.push(...items));
    }
    observedZones.set(permanent,{when:Date.now(),zones:new Set(zones.filter(x=>x.details!==null).map(x=>x.zone))});
    return {outcome:'ok',zones,truncated:names.length>24};
  }
  return {state,perform,readFirewalld};
}
module.exports={createFirewall,permitRule,firewalldSpec,commandFor,parseUfwStatus,hasUfwRule};

