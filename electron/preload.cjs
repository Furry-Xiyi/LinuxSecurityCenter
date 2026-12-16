'use strict';
const {contextBridge,ipcRenderer}=require('electron');
const argument=key=>process.argv.find(value=>value.startsWith(key+'='))?.slice(key.length+1);
const locale=argument('--lsc-locale')==='zh-CN'?'zh-CN':'en-US';
if(process.isMainFrame&&location.protocol==='file:'){
  let offset, centerResolved=false;
  const resolveStartupCenter=()=>{
    const cover=document.getElementById('security-startup');
    if(!cover||centerResolved)return;
    centerResolved=true;

    // Paint and reveal in the same commit. A late reply cannot move a logo
    // already shown at the geometric center by the fallback.
    if(offset){
      cover.style.setProperty('--startup-center-x',offset.x+'px');
      cover.style.setProperty('--startup-center-y',offset.y+'px');
    }
    cover.removeAttribute('data-center-pending');
    let sent=false;
    const painted=()=>{
      if(sent)return;
      sent=true;
      clearTimeout(timeout);
      ipcRenderer.send('security:startup-logo-visible');
    };
    const timeout=setTimeout(painted,120);
    requestAnimationFrame(()=>requestAnimationFrame(painted));
  };
  ipcRenderer.on('security:startup-center',(_event,value)=>{
    if(centerResolved||!value||![value.x,value.y].every(n=>Number.isFinite(n)&&Math.abs(n)<=128))return;
    offset=value;
    resolveStartupCenter();
  });
  const applyStartupLanguage=()=>{
    document.documentElement.lang=locale;
    const cover=document.getElementById('security-startup');
    if(!cover)return false;
    if(offset)resolveStartupCenter();
    cover.setAttribute('aria-label',argument('--lsc-starting')||'Starting Linux Security Center');
    const error=cover.querySelector('p');
    if(!error)return false;
    error.textContent=argument('--lsc-startup-error')||'Startup did not finish. Close the window and try again.';
    return true;
  };
  if(!document.documentElement || !applyStartupLanguage()){
    const observer=new MutationObserver(()=>{if(document.documentElement && applyStartupLanguage())observer.disconnect();});
    observer.observe(document,{childList:true,subtree:true});
    window.addEventListener('DOMContentLoaded',()=>observer.disconnect(),{once:true});
  }
}
const placementListeners=new Set();
if(process.isMainFrame&&location.protocol==='file:'){
  ipcRenderer.on('security:material-placement',(_event,geometry,ticket)=>{
    try{for(const callback of [...placementListeners])callback(geometry);}
    finally{if(Number.isSafeInteger(ticket))ipcRenderer.send('security:material-placement-applied',ticket);}
  });
}
contextBridge.exposeInMainWorld('securityCenter',Object.freeze({
  locale,
  ...(process.isMainFrame&&location.protocol==='file:'?{materials:Object.freeze({
    Platform:process.platform,
    Capabilities:()=>ipcRenderer.invoke('security:material-capabilities'),
    Read:(theme,revision)=>ipcRenderer.invoke('security:material-wallpaper',theme,revision),
    Apply:(kind,theme,active)=>ipcRenderer.invoke('security:material-apply',kind,theme,active),
    SubscribeGeometry:fn=>{placementListeners.add(fn);return ()=>placementListeners.delete(fn);},
    Subscribe:fn=>{const handler=()=>fn();ipcRenderer.on('security:material-geometry',handler);return ()=>ipcRenderer.removeListener('security:material-geometry',handler);},
  })}:{}),
  flatpakControl:()=>ipcRenderer.invoke('security:flatpak-control'),
  flatpakRestrict:id=>ipcRenderer.invoke('security:flatpak-restrict',id),
  accountLock:()=>ipcRenderer.invoke('security:account-lock'),
  accountLockChange:data=>ipcRenderer.invoke('security:account-lock-change',data),
  onDialogRequested:fn=>{const handler=(_e,data)=>fn(data);ipcRenderer.on('security:dialog-request',handler);return ()=>ipcRenderer.removeListener('security:dialog-request',handler);},
  dialogList:(id,target)=>ipcRenderer.invoke('security:dialog-list',id,target),
  dialogAnswer:(id,data)=>ipcRenderer.invoke('security:dialog-answer',id,data),
  captionTheme:dark=>{if(typeof dark==='boolean')ipcRenderer.send('security:caption-theme',dark);},
  startupReady:()=>ipcRenderer.send('security:startup-ready'),
  status:()=>ipcRenderer.invoke('security:status'),
  scanExclusions:()=>ipcRenderer.invoke('security:scan-exclusions'),
  scanExclusionChange:(action,path)=>ipcRenderer.invoke('security:scan-exclusion-change',action,path),
  history:()=>ipcRenderer.invoke('security:history'),
  management:()=>ipcRenderer.invoke('security:management'),
  launch:(id)=>ipcRenderer.invoke('security:launch',id),
  firewall:permanent=>ipcRenderer.invoke('security:firewall',permanent),
  network:()=>ipcRenderer.invoke('security:network'),
  appArmor:()=>ipcRenderer.invoke('security:apparmor'),
  appArmorChange:(name,mode)=>ipcRenderer.invoke('security:apparmor-change',name,mode),
  device:()=>ipcRenderer.invoke('security:device'),
  accounts:()=>ipcRenderer.invoke('security:accounts'),
  updateSignatures:()=>ipcRenderer.invoke('security:update-signatures'),
  signatureService:()=>ipcRenderer.invoke('security:signature-service'),
  signatureServiceChange:enabled=>ipcRenderer.invoke('security:signature-service-change',enabled),
  exportReport:()=>ipcRenderer.invoke('security:export'),
  clearHistory:()=>ipcRenderer.invoke('security:clear-history'),
  backup:(kind)=>ipcRenderer.invoke('security:backup',kind),
  firewallOperation:(id,spec)=>ipcRenderer.invoke('security:firewall-operation',id,spec),
  protection:()=>ipcRenderer.invoke('security:protection'),
  monitor:(enabled)=>ipcRenderer.invoke('security:monitor',enabled),
  scanPreferences:value=>ipcRenderer.invoke('security:scan-preferences',value),
  monitorFolder:reset=>ipcRenderer.invoke('security:monitor-folder',reset),
  isolate:(id)=>ipcRenderer.invoke('security:isolate',id),
  restore:(id)=>ipcRenderer.invoke('security:restore',id),
  onProtectionChanged:fn=>{const handler=()=>fn();ipcRenderer.on('security:protection-changed',handler);return ()=>ipcRenderer.removeListener('security:protection-changed',handler);},
  scan:(kind,notify)=>ipcRenderer.invoke('security:scan',kind,notify),
  cancel:()=>ipcRenderer.invoke('security:cancel')
}));
