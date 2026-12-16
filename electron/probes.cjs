'use strict';
const fs = require('node:fs/promises');
const {execFile} = require('node:child_process');
const util = require('node:util');
const os = require('node:os');
const runFile = util.promisify(execFile);
const env = {...process.env, LC_ALL:'C', PATH:'/usr/sbin:/usr/bin:/sbin:/bin'};
async function read(filename) {
  try { return (await fs.readFile(filename,'utf8')).trim(); } catch { return null; }
}
async function tool(file,args=[],ms=4500) {
  try {
    const {stdout,stderr}=await runFile(file,args,{env,timeout:ms,maxBuffer:1024*1024,encoding:'utf8'});
    return {code:0, out:stdout.trim(), err:stderr.trim()};
  } catch(e) {return {code:e.code,out:(e.stdout||'').trim(),err:(e.stderr||'').trim(),...(e.killed?{timedOut:true}:{})};}
}
async function secureBoot() {
  let files;
  const base='/sys/firmware/efi';
  try {await fs.access(base); } catch(e) { return e.code==='ENOENT'?'non-efi':'unknown'; }
  try { files=await fs.readdir(base+'/efivars'); } catch { return 'unknown'; }
  const file=files.find(n=>/^SecureBoot-8be4df61-93ca-11d2-aa0d-00e098032b8c$/i.test(n));
  if(!file)return 'unknown';
  try {const byte=(await fs.readFile(base+'/efivars/'+file))[4];return byte===1?'on':byte===0?'off':'unknown';} catch {return 'unknown';}
}
function rootEncryption(blocks, underCrypt=false) {
  let found=null;
  for (const b of Array.isArray(blocks)?blocks:[]) {
    const crypt=underCrypt||b.type==='crypt';
    if(Array.isArray(b.mountpoints)&&b.mountpoints.includes('/'))return crypt?'on':'off';
    const child=rootEncryption(b.children,crypt);
    if(child)found=child;
  }
  return found;
}
function parseScan(result,{label,started,finished}) {
  const m=key=>{const n=result.out.match(new RegExp('^'+key+':\\s*(\\d+)\\s*$','m'));return n?Number(n[1]):null};
  const infected=m('Infected files'), files=m('Scanned files');
  const errors=m('Total errors');
  const successful=result.code===0&&infected===0&&!errors&&!result.hadError;
  const outcome=[1,2].includes(result.code)&&infected>0?'detected':successful&&files>0?'clean':successful&&files===0?'no-files':'incomplete';
  return {label,when:finished,seconds:Math.max(1,Math.round((finished-started)/1000)),outcome,infected,files,errors,
    failure:outcome!=='incomplete'?null:typeof result.code==='string'?'scanner':files===0?'empty':'scan-error'};
}
function parseLastLogin(output) {
  const entry=output.split('\n').slice(1).join(' ').trim();
  const date=entry.match(/\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}\s+\d\d:\d\d:\d\d\s+(?:[+-]\d{4}\s+)?\d{4}\b/);
  if(!date)return null;
  const timestamp=Date.parse(date[0]);
  return Number.isFinite(timestamp)?timestamp:null;
}
async function powerStatus(list=fs.readdir,readFile=read) {
  try{
    const location='/sys/class/power_supply';
    const named=await list(location);
    const devices=await Promise.all(named.slice(0,64).map(n=>readFile(location+'/'+n+'/type')));
    const count=devices.filter(type=>type==='Battery').length;
    return {state:count?'present':devices.includes(null)||named.length>64?'unknown':'absent',count};
  }catch{return {state:'unknown',count:0};}
}
function timeSyncStatus(result){
  return result?.code===0&&['yes','no'].includes(result.out)?result.out:'unknown';
}
async function probe() {
  const [release,boot,aa,probeTpm,blocks,fw,ufw,clam,pending,failed,audit,fwFound,lastsig,freshclam,battery,sync]=await Promise.all([
    read('/etc/os-release'),secureBoot(),read('/sys/module/apparmor/parameters/enabled'),
    fs.readdir('/sys/class/tpm').catch(()=>null),tool('lsblk',['-J','-o','TYPE,MOUNTPOINTS']),
    tool('systemctl',['is-active','firewalld.service']),read('/etc/ufw/ufw.conf'),tool('clamscan',['--version']),
    fs.access('/run/reboot-required').then(()=>true).catch(()=>false),tool('systemctl',['--failed','--no-legend','--plain','--no-pager']),
    tool('lastlog',['-u',String(process.getuid?.()??1000)]),tool('systemctl',['show','--property=LoadState','--value','firewalld.service']),
    Promise.all(['daily.cvd','daily.cld'].map(async n=>{try{return (await fs.stat('/var/lib/clamav/'+n)).mtimeMs}catch{return 0}})),
    tool('systemctl',['is-active','clamav-freshclam.service']),powerStatus(),
    tool('timedatectl',['show','--property=NTPSynchronized','--value'],3000)
  ]);
  const disk=await fs.statfs(os.homedir()).then(s=>({free:s.bavail*s.bsize,total:s.blocks*s.bsize})).catch(()=>null);
  let encryption='unknown';try{encryption=rootEncryption(JSON.parse(blocks.out).blockdevices)||'unknown';}catch{}
  return {checked:Date.now(),distro:(release?.match(/^PRETTY_NAME="?([^"\r\n]+)/m)||[])[1]||'Linux',kernel:os.release(),arch:process.arch,
    account:os.userInfo().username, root:process.getuid?.()===0, lastLogin:audit.code===0?parseLastLogin(audit.out):null,
    secureBoot:boot,apparmor:aa==='Y'?'on':aa==='N'?'off':'unknown',tpm:probeTpm?.some(x=>/^tpm\d+$/.test(x))?'present':probeTpm?'not-found':'unknown',
    encryption,fw:fw.out==='active'?'on':fwFound.out==='loaded'&&fw.out==='inactive'?'off':'unknown',
    ufw:ufw?.match(/^ENABLED=yes$/mi)?'configured':ufw?.match(/^ENABLED=no$/mi)?'disabled':'unknown',
    freshclam:freshclam.out==='active'?'on':freshclam.out==='inactive'||freshclam.out==='failed'?'off':'unknown',
    antivirus:clam.code===0?clam.out.slice(0,200):null,signatureTime:Math.max(...lastsig)||null,
    disk,battery,timeSync:timeSyncStatus(sync),uptime:os.uptime(),reboot:pending,failed:failed.code===0?failed.out.split('\n').filter(Boolean).length:null};
}
module.exports={probe,parseScan,parseLastLogin,rootEncryption,tool,powerStatus,timeSyncStatus};
