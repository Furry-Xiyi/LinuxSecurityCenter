'use strict';
const fs = require('node:fs/promises');
const path = require('node:path').posix;
const {exclusionArguments}=require('./scan-exclusions.cjs');

async function quickTargets(home, env = process.env, io = fs, scopes=['startup','programs','downloads']) {
  const root = await io.realpath(home);
  const config = path.isAbsolute(env.XDG_CONFIG_HOME || '') ? env.XDG_CONFIG_HOME : path.join(root,'.config');
  const data = path.isAbsolute(env.XDG_DATA_HOME || '') ? env.XDG_DATA_HOME : path.join(root,'.local/share');
  const content = await io.readFile(path.join(config,'user-dirs.dirs'),'utf8').catch(()=>'');
  const configured = content.match(/^\s*XDG_DOWNLOAD_DIR="([^"\\]*)"\s*$/m)?.[1];
  const downloads = configured?.startsWith('$HOME/') ? path.resolve(root,configured.slice(6))
    : configured === '$HOME' ? root : path.isAbsolute(configured || '') ? path.normalize(configured) : path.join(root,'Downloads');
  const homeStat = await io.stat(root);
  const eligible = async dir => {
    try {
      if (!dir.startsWith(root+'/')) return false;
      const st = await io.lstat(dir);
      return st.isDirectory() && !st.isSymbolicLink() && st.dev === homeStat.dev && await io.realpath(dir) === dir;
    } catch { return false; }
  };
  const candidates = [...new Set([
    ...(scopes.includes('startup')?[path.join(config,'autostart'), path.join(config,'systemd/user'), path.join(data,'systemd/user')]:[]),
    ...(scopes.includes('programs')?[path.join(root,'.local/bin'), path.join(root,'bin')]:[]),
    ...(scopes.includes('downloads')?[downloads]:[])
  ])];
  const directories = (await Promise.all(candidates.map(async dir => await eligible(dir) ? dir : null))).filter(Boolean);
  return directories.filter(dir=>!directories.some(parent=>parent!==dir && dir.startsWith(parent+'/')));
}

const fullRoots = ['/usr','/etc','/opt','/srv','/home'];
async function fullTargets(home, io=fs) {
  const actual=await io.realpath(home).catch(()=>null);
  const paths=[...new Set([...fullRoots,...(actual&&path.isAbsolute(actual)&&actual!=='/'?[actual]:[])])];
  const roots=(await Promise.all(paths.map(async dir=>{
    if (/^\/(dev|proc|sys|run)(\/|$)/.test(dir)) return null;
    try {
      if(await io.realpath(dir)!==dir) return null;
      const st=await io.lstat(dir);
      return st.isDirectory() ? {dir,dev:st.dev}:null;
    } catch {return null;}
  }))).filter(Boolean);
  return roots.filter(a=>!roots.some(b=>a!==b&&a.dev===b.dev&&a.dir.startsWith(b.dir+'/'))).map(x=>x.dir);
}
function scanCommand(targets,excludedDir=null,personalExclusions=[]) {
  const executable = '/usr/bin/nice';
  const args = ['-n','15','/usr/bin/ionice','-c','2','-n','7','-t','clamscan',
    '--recursive=yes','--infected','--follow-dir-symlinks=0','--follow-file-symlinks=0',
    '--cross-fs=no','--max-filesize=100M','--max-scansize=400M',...(excludedDir?['--exclude-dir=^'+excludedDir.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(/|$)']:[]),...exclusionArguments(personalExclusions),'--',...targets];
  return {executable,args};
}
// Keep the final counters/candidates bounded, but remember failures even
// when earlier output has scrolled out of the tail. Never persist stderr.
function scanOutput() {
  let out='', hadError=false;
  const pending={stdout:'',stderr:''};
  const fault = /(?:^\s*(?:LibClamAV\s+)?ERROR\s*:|:\s*(?:.*?\s)?ERROR\s*$|\b(?:Permission denied|Operation not permitted)\s*$)/i;
  function check(line) { if(fault.test(line))hadError=true; }
  function feed(stream,chunk) {
    if(stream==='stdout')out=(out+chunk).slice(-65536);
    const lines=(pending[stream]+chunk).split(/\r?\n/);
    pending[stream]=lines.pop().slice(-8192);
    for(const line of lines)check(line);
  }
  return {feed,result(code){
    check(pending.stdout);check(pending.stderr);
    return {code,out,hadError};
  }};
}
module.exports = {quickTargets,fullTargets,scanCommand,scanOutput};
