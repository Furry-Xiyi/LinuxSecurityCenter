'use strict';
const fs = require('node:fs/promises');
const {constants} = require('node:fs');
const {spawn} = require('node:child_process');
const {tool} = require('./probes.cjs');
const bins = Object.freeze({
  gnome:'/usr/bin/gnome-control-center',
  gufw:'/usr/bin/gufw',
  firewalld:'/usr/bin/firewall-config',
  firewallRead:'/usr/bin/firewall-cmd',
  updates:'/usr/bin/update-manager',
  disks:'/usr/bin/gnome-disks',
  backup:'/usr/bin/deja-dup',
  family:'/usr/bin/malcontent-control',
  flatpak:'/usr/bin/flatpak',
  firefox:'/usr/bin/firefox',snapFirefox:'/snap/bin/firefox',
  chromium:'/usr/bin/chromium',snapChromium:'/snap/bin/chromium',
  chrome:'/usr/bin/google-chrome',
  edge:'/usr/bin/microsoft-edge'
});
const canRun = filename=>fs.access(filename,constants.X_OK).then(()=>true).catch(()=>false);
function chooseActions(available, panelText='') {
  const panels=new Set(panelText.match(/[a-z][a-z-]+/g)||[]);
  const actions={};
  if(available.gnome){
    const users=['users','user-accounts'].find(x=>panels.has(x));
    if(users)actions.accounts=[bins.gnome,users];
    if(panels.has('privacy'))actions.privacy=[bins.gnome,'privacy'];
    if(panels.has('applications'))actions.apps=[bins.gnome,'applications'];
  }
  for(const key of ['gufw','firewalld','updates','disks','backup','family'])if(available[key])actions[key]=[bins[key]];
  if(available.flatseal)actions.flatseal=[bins.flatpak,'run','com.github.tchx84.Flatseal'];
  for(const [key,alt,url] of [
    ['firefox','snapFirefox','about:preferences#privacy'],
    ['chromium','snapChromium','chrome://settings/security'],
    ['chrome',null,'chrome://settings/security'],
    ['edge',null,'edge://settings/privacy']
  ])if(available[key]||(alt&&available[alt]))actions[key]=[bins[available[key]?key:alt],url];
  return actions;
}
async function capabilities(){
  const available=Object.fromEntries(await Promise.all(Object.entries(bins).map(async ([id,file])=>[id,await canRun(file)])));
  const [panels,flatseal]=await Promise.all([
    available.gnome?tool(bins.gnome,['--list'],2500):null,
    available.flatpak?tool(bins.flatpak,['info','--show-ref','com.github.tchx84.Flatseal'],2500):null
  ]);
  available.flatseal=flatseal?.code===0;
  return {actions:chooseActions(available,[panels?.out,panels?.err].filter(Boolean).join('\n')),readRules:available.firewallRead};
}
function launchProgram(command){
  return new Promise(resolve=>{
    const [file,...args]=command;
    const child=spawn(file,args,{shell:false,stdio:'ignore',detached:true});
    const timeout=setTimeout(()=>{child.unref();resolve({outcome:'opened'});},750);
    child.once('error',()=>{clearTimeout(timeout);resolve({outcome:'failed'});});
    child.once('exit',code=>{clearTimeout(timeout);resolve({outcome:code===0?'opened':'failed'});});
  });
}
async function launchAction(id){
  if(typeof id!=='string'||!['accounts','privacy','gufw','firewalld','updates','disks','backup','family','apps','flatseal','firefox','chromium','chrome','edge'].includes(id))return {outcome:'unavailable'};
  if(process.platform!=='linux'||process.getuid?.()===0)return {outcome:'unavailable'};
  const {actions}=await capabilities();
  return Object.hasOwn(actions,id) ? launchProgram(actions[id]) : {outcome:'unavailable'};
}
module.exports={capabilities,launchAction,chooseActions};

