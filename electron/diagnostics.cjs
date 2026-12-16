'use strict';
const fs=require('node:fs/promises');
const {constants}=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {tool,probe}=require('./probes.cjs');
const POLKIT='/usr/bin/pkexec',SYSTEMCTL='/usr/bin/systemctl',FRESH='/usr/bin/freshclam';
const UNIT='clamav-freshclam.service';
const read=async p=>fs.readFile(p,'utf8').then(s=>s.trim()).catch(()=>null);
const executable=p=>fs.access(p,constants.X_OK).then(()=>true).catch(()=>false);
async function device(){
  const [fileList,vars,disks,summary]=await Promise.all([
    fs.readdir('/sys/class/tpm').catch(()=>null),fs.readdir('/sys/firmware/efi/efivars').catch(()=>null),
    tool('lsblk',['-J','-o','NAME,TYPE,FSTYPE,MOUNTPOINTS']),probe()
  ]);
  const tpm=await Promise.all((fileList||[]).filter(x=>/^tpm\d+$/.test(x)).slice(0,8)
    .map(async name=>({name,major:await read('/sys/class/tpm/'+name+'/tpm_version_major')})));
  const key=vars?.find(x=>/^SetupMode-8be4df61-93ca-11d2-aa0d-00e098032b8c$/i.test(x));
  const mode=key?await fs.readFile('/sys/firmware/efi/efivars/'+key).then(b=>b[4]).catch(()=>null):null;
  let storage=[];
  const walk=(nodes,encrypted=false)=>{
    for(const node of Array.isArray(nodes)?nodes:[]){
      const crypt=encrypted||node.type==='crypt';
      if(storage.length<128&&Array.isArray(node.mountpoints)&&node.mountpoints.some(Boolean)){
        storage.push({name:node.name,type:node.type,format:node.fstype,crypt,mounts:node.mountpoints.filter(x=>typeof x==='string')});
      }
      walk(node.children,crypt);
    }
  };
  if(disks.code===0)try{walk(JSON.parse(disks.out).blockdevices);}catch{}
  return {summary:{distro:summary.distro,kernel:summary.kernel,arch:summary.arch,secureBoot:summary.secureBoot,apparmor:summary.apparmor,encryption:summary.encryption}, tpm,setupMode:mode===1?'on':mode===0?'off':'unknown',storage};
}
const nameValid=s=>typeof s==='string'&&/^[A-Za-z0-9_.][A-Za-z0-9_.-]{0,126}\$?$/.test(s);
function parseAccounts(passwd,groups,uidMin=1000){
  const gp=Object.fromEntries(groups.split('\n').map(s=>s.split(':')).filter(x=>x.length>=4&&['sudo','wheel','admin'].includes(x[0])).map(x=>[x[0],{gid:Number(x[2]),members:x[3].split(',')}]));
  return passwd.split('\n').map(row=>row.split(':')).flatMap(([name,,id,gid,,,shell])=>{
    if(!nameValid(name)||!(/^\d+$/.test(id||'')))return [];
    const uid=Number(id);
    if(uid<uidMin||uid>=60000||/\/(?:nologin|false)$/.test(shell||''))return [];
    return [{name,uid,admin:Object.values(gp).some(row=>row.gid===Number(gid)||row.members.includes(name))}];
  }).slice(0,100);
}
async function accounts(){
  const [passwd,groups,loginDefs]=await Promise.all([read('/etc/passwd'),read('/etc/group'),read('/etc/login.defs')]);
  const who=os.userInfo();
  const audit=nameValid(who.username)?await tool('last',['-F','-w','-n','10','--',who.username]):null;
  // Keep only entries for this account; do not show other users or the wtmp footer.
  const recent=audit?.code===0?audit.out.split('\n').filter(s=>s.split(/\s+/,1)[0]===who.username).slice(0,10):[];
  return {recent,available:passwd!==null&&groups!==null,users:parseAccounts(passwd||'',groups||'',Number(loginDefs?.match(/^\s*UID_MIN\s+(\d+)/m)?.[1]||1000))};
}
function updateArgs(active){
 return active?[SYSTEMCTL,'kill','--kill-who=main','--signal=SIGUSR1',UNIT]:[FRESH];
}
async function signatureCapability(){
  return process.platform==='linux'&&process.getuid?.()!==0&&await executable(POLKIT)&&await executable(FRESH);
}
async function requestUpdate(){
  if(!await signatureCapability())return {outcome:'unavailable'};
  const status=await tool(SYSTEMCTL,['show','--property=ActiveState','--property=LoadState',UNIT],3500);
  const active=/^LoadState=loaded$/m.test(status.out)&&/^ActiveState=active$/m.test(status.out);
  const inactive=/^LoadState=not-found$/m.test(status.out)||/^ActiveState=(inactive|failed)$/m.test(status.out);
  if(!active&&!inactive)return {outcome:'unavailable'};
  const r=await tool(POLKIT,['--disable-internal-agent',...updateArgs(active)],180000);
  return {outcome:r.code===0?(active?'requested':'updated'):r.code===126?'canceled':r.code===127?'auth':'failed',details:(r.err||r.out||'').slice(0,8000)};
}
async function signatureService(){
 if(!await signatureCapability())return {state:'unavailable'};
 const {out}=await tool(SYSTEMCTL,['is-enabled',UNIT],3500);
 return {state:out==='enabled'?'enabled':out==='disabled'?'disabled':'unavailable'};
}
function serviceArgs(enable){
 return typeof enable==='boolean'?[SYSTEMCTL,enable?'enable':'disable','--now',UNIT]:null;
}
async function writeSignatureService(enable){
 const args=serviceArgs(enable);
 if(!args||(await signatureService()).state==='unavailable')return {outcome:'unavailable'};
 const result=await tool(POLKIT,['--disable-internal-agent',...args],90000);
 if(result.code!==0)return {outcome:result.code===126?'canceled':result.code===127?'auth':'failed',details:(result.err||result.out||'').slice(0,8000)};
 const status=await signatureService();
 return {outcome:status.state===(enable?'enabled':'disabled')?'verified':'unverified',state:status.state};
}
function report(data,history,safe){
  const n=x=>Number.isFinite(x)?x:null;
  const result=x=>['clean','detected','no-files','incomplete'].includes(x)?x:'unknown';
  return {type:'linux-security-center-diagnostics',schema:1,createdAt:new Date().toISOString(),
    system:Object.fromEntries(['distro','kernel','arch','secureBoot','apparmor','encryption','fw','ufw','tpm','freshclam','signatureTime','failed','reboot'].map(key=>[key,data[key]??null])),
    scanHistory:history.filter(row=>row&&typeof row==='object').map(({label,scope,when,seconds,outcome,infected,files,errors})=>({label:['quick','folder','monitor','scheduled'].includes(label)?label:'legacy',scope:scope==='common-user-paths'?scope:undefined,when:n(when),seconds:n(seconds),outcome:result(outcome),infected:n(infected),files:n(files),errors:n(errors)})),
    protection:{downloadMonitoring:!!safe.enabled,quarantinedCount:safe.quarantined.length}};
}
module.exports={device,accounts,parseAccounts,signatureCapability,requestUpdate,updateArgs,signatureService,serviceArgs,writeSignatureService,report};

