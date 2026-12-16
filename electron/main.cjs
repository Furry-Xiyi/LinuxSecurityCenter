'use strict';
const {app,BrowserWindow,ipcMain,session,Notification,nativeImage,nativeTheme,screen}=require('electron');
const {createMicaWallpaperReader,createWallpaperPlacementMailbox}=require('./mica-wallpaper.cjs');
const {createDesktopAcrylicHost}=require('./desktop-acrylic.cjs');
const ozonePlatform=app.commandLine.getSwitchValue('ozone-platform');
const waylandSession=process.env.XDG_SESSION_TYPE
  ? process.env.XDG_SESSION_TYPE==='wayland'
  : Boolean(process.env.WAYLAND_DISPLAY);
const knowsGlobalWindowOrigin=process.platform!=='linux'||ozonePlatform==='x11'||
  (ozonePlatform!=='wayland'&&!waylandSession);
const materialWallpaper=createMicaWallpaperReader({nativeImage,screen,knowsGlobalWindowOrigin});
const materialAcrylic=createDesktopAcrylicHost({screen});
const nativeMica=process.platform==='win32'&&Number(require('node:os').release().split('.')[2])>=22621;
const {pathToFileURL}=require('node:url');
const {spawn}=require('node:child_process');
const path=require('node:path');
const os=require('node:os');
const fs=require('node:fs/promises');
const {probe,parseScan}=require('./probes.cjs');
const {quickTargets,fullTargets,scanCommand,scanOutput}=require('./scan.cjs');
const {normalize,patchScan,nextScan,ownedWatchDirectory}=require('./preferences.cjs');
const {capabilities,launchAction}=require('./manage.cjs');
const {createFirewall,permitRule,firewalldSpec}=require('./firewall.cjs');
const {appArmorAvailable,createProfileEditor}=require('./app-protection.cjs');
const {device,accounts,signatureCapability,requestUpdate,signatureService,writeSignatureService,report}=require('./diagnostics.cjs');
const {backupFiles,restoreFiles}=require('./backup.cjs');
const {findCandidates,safeDownloadRoot,createVault}=require('./protection.cjs');
const {monitorDownloads}=require('./download-monitor.cjs');
const {createDialogs}=require('./dialogs.cjs');
const {createAccountLock}=require('./account-lock.cjs');
const {createFlatpakControl}=require('./flatpak-control.cjs');
const accountLock=createAccountLock();
const {captionOverlay}=require('./window-chrome.cjs');
const {startupCenter,startupHoldRemaining}=require('./startup-center.cjs');
const {scanNotificationAllowed}=require('./notification-filter.cjs');
const {normalizeExclusions,safeExclusion,useExclusions,limit:exclusionLimit}=require('./scan-exclusions.cjs');
const {resolveLocale,translator}=require('./locale.cjs');
const locale=resolveLocale(), t=translator(locale);
const entry=path.resolve(__dirname,'../dist/index.html');
let window,active=null,starting=false,history=[],cachedStatus=null,statusInFlight=null;
const dialogs=createDialogs({home:os.homedir(),additionalRoots:[path.join('/media',os.userInfo().username),path.join('/run/media',os.userInfo().username)],privatePath:()=>app.getPath('userData'),send:value=>{
  if(!window||window.isDestroyed())throw Error('Window unavailable');
  window.webContents.send('security:dialog-request',value);
}});
const confirm=(title,message,detail)=>dialogs.request({kind:'confirm',title,message,detail,action:title});
const flatpakControl=createFlatpakControl({confirm:id=>confirm(t('禁止应用联网'),t('将对当前用户的这一 Flatpak 应用禁止联网；重启目标应用后生效。'),id)});
let startupPainted=false,startupRendered=false,startupHandedOff=false,startupWatchdog,captionDark=nativeTheme.shouldUseDarkColors;
let startupCenterCommitted=false,startupLogoVisibleAt=null,startupLogoGrace;
function paintCaption(){
  if(process.platform==='linux'&&window&&!window.isDestroyed())window.setTitleBarOverlay(captionOverlay(startupHandedOff?captionDark:nativeTheme.shouldUseDarkColors,!startupHandedOff));
}
function releaseStartup(){
  if(!startupPainted||!startupRendered||startupLogoVisibleAt===null||startupHandedOff||!window||window.isDestroyed())return;
  startupHandedOff=true;clearTimeout(startupWatchdog);
  // Fast launches still show the settled logo; slow launches add no delay.
  setTimeout(()=>{
    if(window.isDestroyed())return;
    paintCaption();
    void window.webContents.executeJavaScript("(() => { const cover=document.getElementById('security-startup'); if(!cover)return; cover.setAttribute('data-ready',''); cover.addEventListener('transitionend',()=>cover.remove(),{once:true}); setTimeout(()=>cover.remove(),200); })()").catch(()=>{});
  },startupHoldRemaining(startupLogoVisibleAt,performance.now()));
}
function startupLogoVisible(){
  if(!startupCenterCommitted||startupLogoVisibleAt!==null)return;
  startupLogoVisibleAt=performance.now();
  clearTimeout(startupLogoGrace);
  releaseStartup();
}
app.setName(t('Linux 安全中心'));
app.setPath('userData',path.join(app.getPath('appData'),'linux-security-center'));
const positions=createWallpaperPlacementMailbox((geometry,ticket)=>{
  if(window&&!window.isDestroyed()&&!window.webContents.isDestroyed())window.webContents.send('security:material-placement',geometry,ticket);
});
const singleInstance=require('./single-instance.cjs').installSingleInstance(app,()=>window,()=>startupPainted);
if(!singleInstance)return;
const historyPath=()=>path.join(app.getPath('userData'),'scan-history.json');
const statePath=()=>path.join(app.getPath('userData'),'download-protection.json');
let downloads=null,prefs=normalize(null),changingMonitor=false,monitorPicker=false,vault=null,verifying=false,clearing=false,copying=false,updating=false;
let scheduleTimer=null,scheduleBusy=false,scheduleRetry=0,saveChain=Promise.resolve();
const sendProtection=()=>{if(window&&!window.isDestroyed())window.webContents.send('security:protection-changed');};
const protection=async()=>({
  enabled:prefs.enabled,folder:prefs.folder,scopes:prefs.scopes,cadence:prefs.cadence,next:nextScan(prefs),
  state:downloads?.status().state||(prefs.enabled?'unavailable':'off'),
  queued:downloads?.status().queued||0,last:downloads?.status().last||null,
  ...await vault.list().catch(()=>({pending:[],quarantined:[]}))
});
function commitPrefs(){
  const save=async()=>{
    await fs.mkdir(app.getPath('userData'),{recursive:true,mode:0o700});
    const temp=statePath()+'.tmp';
    await fs.writeFile(temp,JSON.stringify(prefs),{mode:0o600});
    await fs.rename(temp,statePath());
  };
  saveChain=saveChain.catch(()=>{}).then(save);
  return saveChain;
}
async function setMonitoring(enabled,persist=true){
  if(changingMonitor||typeof enabled!=='boolean'||process.getuid?.()===0)return protection();
  changingMonitor=true;
  try{
    downloads?.stop();downloads=null;prefs={...prefs,enabled};
    if(active?.kind==='monitor'){active.canceled=true;active.child.kill('SIGKILL');}
    if(enabled){
      try{
        const root=prefs.folder?await ownedWatchDirectory(prefs.folder,os.homedir()):await safeDownloadRoot(os.homedir());
        if(root)downloads=monitorDownloads(root,files=>scan('monitor',true,files),sendProtection);
      }catch{}
    }
    if(persist)await commitPrefs();
    sendProtection();return protection();
  }finally{changingMonitor=false;}
}
async function scheduledScan(){
  const next=nextScan(prefs);
  if(!next||next>Date.now()||scheduleRetry>Date.now()||scheduleBusy||starting||active||verifying||updating||clearing)return;
  scheduleBusy=true;
  const cadence=prefs.cadence;
  try{
    // Do not start a scanner repeatedly if ClamAV is not installed or has no database.
    if((await require('./probes.cjs').tool('clamscan',['--version'])).code!==0){scheduleRetry=Date.now()+15*60*1000;return;}
    if(prefs.cadence!==cadence||nextScan(prefs)>Date.now())return;
    const result=await scan('scheduled',true);
    if(result.outcome!=='busy'&&prefs.cadence===cadence){prefs={...prefs,last:Date.now()};await commitPrefs();}
    sendProtection();
  }catch{}finally{scheduleBusy=false;}
}
async function verifyThreat(file){
  const {executable,args}=scanCommand([file]);
  const result=await require('./probes.cjs').tool(executable,args,180000);
  return result.code===1&&parseScan(result,{label:'verify',started:Date.now(),finished:Date.now()}).outcome==='detected';
}
const firewall=createFirewall({confirm:async(id,spec)=>{
  if(id==='ufw-logging'){
    const label={off:'关闭',low:'低',medium:'中',high:'高',full:'完整'}[spec?.level];
    return !!label&&await confirm(t('更改 UFW 日志级别'),t('将 UFW 日志级别更改为「{0}」。高级别可能明显增加系统日志量。此操作不修改允许或阻止规则。',t(label)))===true;
  }
  const enable=id==='ufw-enable', fire=id.startsWith('firewalld-'), remove=id.endsWith('-remove');
  const rule=enable?null:(fire?firewalldSpec(spec):permitRule(spec?.source,spec?.port,spec?.proto));
  if(!enable&&!rule)return false;
  const deny=fire?rule?.action==='deny':spec?.action==='deny';
  const action=enable?t('启用 UFW'):remove?(deny?t('移除阻止规则'):t('移除此允许规则')):deny?t('添加阻止规则'):t('添加允许规则');
  let detail=enable?t('UFW 将使用现有规则并开机启用；开启后可能中断入站连接。请仅在本地桌面操作。'):
    remove?(deny?t('将移除阻止 {0} 访问 {1}/{2} 的匹配规则。若有其他允许规则，流量可能恢复。',rule.source,rule.port,rule.proto.toUpperCase()):t('将移除允许 {0} 访问 {1}/{2} 端口的规则。只移除完全匹配的规则。',rule.source,rule.port,rule.proto.toUpperCase())):
    deny?t('为 {0} 访问 {1}/{2} 添加阻止规则。现有规则可能影响实际优先级。',rule.source,rule.port,rule.proto.toUpperCase()):
    t('只允许 {0} 访问本机的 {1}/{2} 端口。请仅为你信任的来源添加。',rule.source,rule.port,rule.proto.toUpperCase());
  if(fire)detail+='\n'+t('区域：{0} · {1}',rule.zone,rule.permanent?t('持久配置'):t('运行时配置'));
  return await confirm(action,detail)===true;
}});
const profiles=createProfileEditor({confirm:async(name,mode)=>{
  const title=mode==='enforce'?t('启用策略强制执行'):t('切换为仅记录');
  const message=mode==='enforce'?t('此策略文件将开始强制执行，应用受到的限制可能改变。修改可能持续到重启之后。'):
    t('这会降低此应用的隔离强度。策略通常只记录违规而不拦截，显式拒绝规则除外。只用于排查问题，完成后请恢复强制执行。');
  return await confirm(title,message,name)===true;
}});
function assertLocal(event) {
  if(!window||event.sender!==window.webContents||event.senderFrame!==window.webContents.mainFrame||event.senderFrame?.url!==pathToFileURL(entry).href)
    throw new Error('Untrusted window');
}
async function record(row) {
  history=[row,...history].slice(0,50);
  try {await fs.mkdir(app.getPath('userData'),{recursive:true,mode:0o700});const tmp=historyPath()+'.tmp';
    await fs.writeFile(tmp,JSON.stringify(history),{mode:0o600});await fs.rename(tmp,historyPath());return true;
  } catch {return false;}
}
async function scan(kind,notify,monitorFiles=null) {
  if(!['quick','full','folder','monitor','scheduled'].includes(kind)||process.getuid?.()===0)return {outcome:'denied'};
  if(starting||active||verifying||clearing||updating)return {outcome:['monitor','scheduled'].includes(kind)?'busy':'denied'};
  starting=true;
  let targets;
  try {
    if(kind==='monitor'){
      if(!Array.isArray(monitorFiles)||!monitorFiles.length)return {outcome:'no-target'};
      targets=monitorFiles;
    }else if(kind==='folder'){
      const picked=await dialogs.request({kind:'directory',title:t('选择要扫描的文件夹')});
      if(!picked)return {outcome:'canceled'};
      const real=await fs.realpath(picked);
      if(real==='/'||['/dev','/proc','/sys','/run'].some(p=>real===p||real.startsWith(p+'/')))return {outcome:'denied'};
      targets=[real];
    }else if(kind==='full'){
      targets=await fullTargets(os.homedir());
      if(!targets.length)return {outcome:'no-target'};
    }else{
      targets=await quickTargets(os.homedir(),process.env,fs,prefs.scopes).catch(()=>[]);
      if(!targets.length)return {outcome:'no-target'};
    }
    const started=Date.now();
    const privateDir=app.getPath('userData');
    const exclusions=useExclusions(kind)?
      (await Promise.all(normalizeExclusions(prefs.exclusions).map(x=>safeExclusion(x.path,x.kind,os.homedir(),privateDir)))).filter(Boolean):[];
    if(exclusions.length){
      targets=targets.filter(target=>!exclusions.some(x=>target===x.path||x.kind==='folder'&&target.startsWith(x.path+'/')));
      if(!targets.length)return {outcome:'no-target'};
    }
    const {executable,args}=scanCommand(targets,path.join(privateDir,'quarantine'),exclusions);
    const child=spawn(executable,args,{
      env:{...process.env,LC_ALL:'C',PATH:'/usr/sbin:/usr/bin:/sbin:/bin'},stdio:['ignore','pipe','pipe']
    });
    const job={child,kind,canceled:false};
    active=job;
    let failure=null;
    const output=scanOutput();
    for(const stream of ['stdout','stderr']){
      child[stream].setEncoding('utf8');child[stream].on('data',chunk=>output.feed(stream,chunk));
    }
    child.once('error',e=>failure=e.code||'scanner');
    const timer=setTimeout(()=>{failure='timeout';child.kill('SIGKILL')},(kind==='full'?180:15)*60*1000);timer.unref();
    return await new Promise(resolve=>child.once('close',async code=>{
      clearTimeout(timer);
      try {
        if(job.canceled){resolve({outcome:'canceled'});return;}
        const evidence=output.result(failure||code);
        const row=parseScan(evidence,{label:kind,started,finished:Date.now()});
        if(row.outcome==='detected'){await vault.tracked(findCandidates(evidence.out,targets));sendProtection();}
        if(scanNotificationAllowed(notify,kind,row.outcome)&&Notification.isSupported()){try{new Notification({title:t('Linux 安全中心'),body:row.outcome==='clean'?t('扫描结束，未检出威胁。'):row.outcome==='detected'?t('扫描检出潜在威胁，请查看保护历史记录。'):row.outcome==='no-files'?t('没有可扫描的文件'):t('扫描未完整完成，请查看保护历史记录。')}).show();}catch{}}
        const recordRow=['quick','scheduled'].includes(kind)?{...row,scope:'common-user-paths'}:row;
        resolve({...recordRow,saved:await record(recordRow)});
      } catch {resolve({outcome:'incomplete',saved:false});} finally {active=null;}
    }));
  }finally{starting=false;}
}
app.whenReady().then(async()=>{
  await materialAcrylic.initialize();
  try{const data=JSON.parse(await fs.readFile(historyPath(),'utf8'));if(Array.isArray(data))history=data.slice(0,50);}catch{}
  const privateRoot=await fs.realpath(app.getPath('userData')).catch(()=>app.getPath('userData'));
  vault=createVault(path.join(privateRoot,'quarantine'),os.homedir());
  try{const saved=JSON.parse(await fs.readFile(statePath(),'utf8'));prefs={...normalize(saved),exclusions:normalizeExclusions(saved?.exclusions)};}catch{}
  if(prefs.enabled)void setMonitoring(true,false);
  scheduleTimer=setInterval(()=>void scheduledScan(),30000);scheduleTimer.unref();
  session.defaultSession.setPermissionRequestHandler((_wc,_permission,reply)=>reply(false));
  session.defaultSession.setPermissionCheckHandler(()=>false);
  ipcMain.handle('security:material-capabilities',e=>{assertLocal(e);return {mica:nativeMica,acrylic:nativeMica||materialAcrylic.supports(window)};});
  ipcMain.handle('security:material-wallpaper',async(e,theme,revision)=>{
    assertLocal(e);
    if(!['Light','Dark'].includes(theme)||(revision!==undefined&&(typeof revision!=='string'||!/^\d{1,20}$/.test(revision))))return null;
    const owner=window;
    const frame=await materialWallpaper(owner,theme,revision);
    if(owner!==window||owner.isDestroyed())return null;
    try{assertLocal(e);return frame;}catch{return null;}
  });
  ipcMain.handle('security:material-apply',async(e,kind,theme,active)=>{
    assertLocal(e);
    if(!['none','mica','tabbed','acrylic'].includes(kind)||!['Light','Dark'].includes(theme)||typeof active!=='boolean')return false;
    if(nativeMica){
      try { window.setBackgroundMaterial(active?kind:'none'); window.setBackgroundColor(active&&kind!=='none'?'#00000000':theme==='Dark'?'#202020':'#F3F3F3');return true; }catch{return false;}
    }
    if(kind==='mica'||kind==='tabbed')return false;
    return materialAcrylic.apply(window,active&&kind==='acrylic',theme,'Base');
  });
  ipcMain.on('security:material-placement-applied',(e,ticket)=>{try{assertLocal(e);}catch{return;}if(Number.isSafeInteger(ticket))positions.ack(ticket);});
  ipcMain.on('security:startup-ready',e=>{try{assertLocal(e);}catch{return;}startupRendered=true;releaseStartup();});
  ipcMain.on('security:startup-logo-visible',e=>{try{assertLocal(e);}catch{return;}startupLogoVisible();});
  ipcMain.handle('security:dialog-list',(e,id,target)=>{assertLocal(e);return dialogs.list(id,target);});
  ipcMain.handle('security:dialog-answer',(e,id,value)=>{assertLocal(e);return dialogs.answer(id,value);});
  ipcMain.handle('security:account-lock',e=>{assertLocal(e);return accountLock.inspect();});
  ipcMain.handle('security:account-lock-change',(e,data)=>{assertLocal(e);return accountLock.change(data);});
  const chooseDirectory=title=>dialogs.request({kind:'directory',title});
  let exclusionBusy=false;
  ipcMain.handle('security:scan-exclusions',e=>{assertLocal(e);return normalizeExclusions(prefs.exclusions);});
  ipcMain.handle('security:scan-exclusion-change',async(e,action,which)=>{
    assertLocal(e);
    if(exclusionBusy||active||starting||verifying||process.getuid?.()===0)return {outcome:'unavailable'};
    if(!['file','folder','remove'].includes(action))return {outcome:'invalid'};
    exclusionBusy=true;
    try{
      const before=normalizeExclusions(prefs.exclusions);
      let next;
      if(action==='remove'){
        if(!before.some(row=>row.path===which))return {outcome:'invalid'};
        next=before.filter(row=>row.path!==which);
      }else{
        if(before.length>=exclusionLimit)return {outcome:'limit'};
        const selected=await dialogs.request({kind:action==='folder'?'directory':'files',title:action==='folder'?t('选择要排除的文件夹'):t('选择一个要排除的文件')});
        if(!selected)return {outcome:'canceled'};
        const value=action==='file'?(Array.isArray(selected)&&selected.length===1?selected[0]:null):selected;
        const root=app.getPath('userData');
        const row=await safeExclusion(value,action,os.homedir(),root);
        if(!row)return {outcome:'invalid'};
        if(before.some(x=>x.path===row.path))return {outcome:'duplicate'};
        const ok=await confirm(t('添加扫描排除项'),t('此路径将从手动扫描中跳过。仅对你信任的文件或文件夹使用。下载监测、定时扫描及隔离复查不受影响。'),row.path);
        if(ok!==true)return {outcome:'canceled'};
        if(active||starting||verifying||!await safeExclusion(value,action,os.homedir(),root))return {outcome:'unavailable'};
        next=[...before,row];
      }
      prefs={...prefs,exclusions:next};
      try{await commitPrefs();}catch{prefs={...prefs,exclusions:before};return {outcome:'failed'};}
      return {outcome:'ok',entries:next};
    }catch{return {outcome:'failed'};}
    finally{exclusionBusy=false;}
  });
  ipcMain.handle('security:flatpak-control',e=>{assertLocal(e);return flatpakControl.inspect();});
  ipcMain.handle('security:flatpak-restrict',(e,id)=>{assertLocal(e);return flatpakControl.restrict(id);});
  ipcMain.handle('security:device',e=>{assertLocal(e);return device()});
  ipcMain.handle('security:accounts',e=>{assertLocal(e);return accounts()});
  ipcMain.handle('security:update-signatures',async e=>{
    assertLocal(e);if(!await signatureCapability()||active||starting||verifying||updating)return {outcome:'unavailable'};
    updating=true;
    try{
      const selected=await confirm(t('立即检查病毒库更新'),t('通过本机 FreshClam 检查并下载病毒库更新，可能需要管理员认证。'));
      return selected===true?await requestUpdate():{outcome:'canceled'};
    }finally{updating=false;}
  });
  ipcMain.handle('security:signature-service',e=>{assertLocal(e);return signatureService();});
  ipcMain.handle('security:signature-service-change',async(e,enabled)=>{
    assertLocal(e);if(typeof enabled!=='boolean'||updating||active||starting)return {outcome:'unavailable'};
    updating=true;
    try{
      const action=enabled?t('开启病毒库自动更新'):t('关闭病毒库自动更新');
      const details=enabled?t('将启动系统 FreshClam 服务，并设为开机启动。'):t('将停止 FreshClam 服务并取消开机启动。病毒库可能过期，建议保留自动更新。');
      const selected=await confirm(action,details);
      return selected===true?await writeSignatureService(enabled):{outcome:'canceled'};
    }finally{updating=false;}
  });
  ipcMain.handle('security:export',async e=>{
    assertLocal(e);
    const selected=await dialogs.request({kind:'save',title:t('保存安全诊断报告'),action:t('保存'),name:'linux-security-report.json'});
    if(!selected)return {outcome:'canceled'};
    try{await fs.writeFile(selected,JSON.stringify(report(cachedStatus||await probe(),history,await protection()),null,2),{mode:0o600,flag:'wx'});return {outcome:'ok',destination:selected};}
    catch(e){return {outcome:e.code==='EEXIST'?'exists':'failed'};}
  });
  ipcMain.handle('security:clear-history',async e=>{
    assertLocal(e);if(active||starting||clearing)return {outcome:'unavailable'};
    clearing=true;
    try{
      const selected=await confirm(t('清除扫描历史'),t('这会清除本应用保存的扫描记录，不会删除隔离文件或更改防护设置。'));
      if(selected!==true)return {outcome:'canceled'};
      await fs.unlink(historyPath()).catch(e=>{if(e.code!=='ENOENT')throw e;});
      history=[];return {outcome:'ok'};
    }catch{return {outcome:'failed'};}
    finally{clearing=false;}
  });
  ipcMain.handle('security:backup',async(e,kind)=>{
    assertLocal(e);
    if(copying||!['backup','restore'].includes(kind)||process.getuid?.()===0)return {outcome:'unavailable'};
    copying=true;
    try{
      if(kind==='backup'){
        const src=await dialogs.request({kind:'files',title:t('选择要备份的文件')});
        if(!src)return {outcome:'canceled'};
        const dest=await chooseDirectory(t('选择备份的保存位置'));
        return dest?await backupFiles(src,dest):{outcome:'canceled'};
      }
      const src=await chooseDirectory(t('选择安全中心创建的备份文件夹'));
      if(!src)return {outcome:'canceled'};
      const dest=await chooseDirectory(t('选择恢复文件的保存位置'));
      return dest?await restoreFiles(src,dest):{outcome:'canceled'};
    }catch{return {outcome:'failed'};}
    finally{copying=false;}
  });
  ipcMain.handle('security:status',e=>{
    assertLocal(e);
    if ((starting||active) && cachedStatus) return cachedStatus;
    if(!statusInFlight)statusInFlight=probe().then(value=>cachedStatus=value).finally(()=>{statusInFlight=null;});
    return statusInFlight;
  });
  ipcMain.handle('security:history',e=>{assertLocal(e);return history});
  ipcMain.handle('security:management',async e=>{
    assertLocal(e);
    const state=await capabilities();
    return {actions:Object.keys(state.actions),readRules:state.readRules,appArmor:await appArmorAvailable(),canUpdate:await signatureCapability()};
  });
  ipcMain.handle('security:launch',(e,id)=>{assertLocal(e);return launchAction(id)});
  ipcMain.handle('security:firewall',(e,permanent)=>{assertLocal(e);return firewall.readFirewalld(permanent===true);});
  ipcMain.handle('security:network',e=>{assertLocal(e);return firewall.state();});
  ipcMain.handle('security:apparmor',e=>{assertLocal(e);return profiles.snapshot();});
  ipcMain.handle('security:apparmor-change',(e,name,mode)=>{assertLocal(e);return profiles.change(name,mode);});
  ipcMain.handle('security:firewall-operation',(e,id,spec)=>{assertLocal(e);return firewall.perform(id,spec);});
  ipcMain.handle('security:scan',(e,kind,notify)=>{assertLocal(e);return ['quick','full','folder'].includes(kind)?scan(kind,notify):{outcome:'denied'};});
  ipcMain.handle('security:protection',e=>{assertLocal(e);return protection()});
  ipcMain.handle('security:monitor',(e,enabled)=>{assertLocal(e);return setMonitoring(enabled)});
  ipcMain.handle('security:scan-preferences',async(e,value)=>{
    assertLocal(e);const updated=patchScan(prefs,value);if(!updated)return {outcome:'invalid'};
    prefs=updated;scheduleRetry=0;await commitPrefs();sendProtection();return {outcome:'ok',data:await protection()};
  });
  ipcMain.handle('security:monitor-folder',async(e,reset)=>{
    assertLocal(e);if(monitorPicker||changingMonitor||process.getuid?.()===0)return {outcome:'unavailable'};
    monitorPicker=true;
    try{
      const folder=reset===true?null:await chooseDirectory(t('选择要监测的文件夹'));
      if(folder===null&&reset!==true)return {outcome:'canceled'};
      const appData=await fs.realpath(app.getPath('userData')).catch(()=>app.getPath('userData'));
      if(folder!==null&&(folder===appData||folder.startsWith(appData+path.sep)||!await ownedWatchDirectory(folder,os.homedir())))return {outcome:'invalid'};
      prefs={...prefs,folder};
      return {outcome:'ok',data:await setMonitoring(prefs.enabled)};
    }finally{monitorPicker=false;}
  });
  ipcMain.handle('security:isolate',async(e,id)=>{
    assertLocal(e);if(typeof id!=='string'||active||starting||verifying||process.getuid?.()===0)return {outcome:'unavailable'};
    verifying=true;
    try{
      const {pending}=await vault.list(),row=pending.find(x=>x.id===id);
      if(!row)return {outcome:'unavailable'};
      const answer=await confirm(t('隔离文件'),t('重新检查后，将这个文件移到本机隔离区。原位置将不再保留这个文件。'),row.file);
      return answer===true?await vault.isolate(id,verifyThreat):{outcome:'canceled'};
    }finally{verifying=false;sendProtection();}
  });
  ipcMain.handle('security:restore',async(e,id)=>{
    assertLocal(e);if(process.getuid?.()===0)return {outcome:'unavailable'};
    try{
      const {quarantined}=await vault.list(),row=quarantined.find(x=>x.id===id);
      if(!row)return {outcome:'unavailable'};
      const answer=await confirm(t('恢复文件'),t('文件曾被标记为可疑。只在确认误报时恢复；程序不会自动运行。'),row.file);
      return answer===true?await vault.restore(id):{outcome:'canceled'};
    }finally{sendProtection();}
  });
  ipcMain.handle('security:cancel',e=>{assertLocal(e);if(active){active.canceled=true;active.child.kill('SIGKILL')}return !!active;});
  ipcMain.on('security:caption-theme',(event,dark)=>{
    try{assertLocal(event);}catch{return;}
    if(typeof dark!=='boolean'||captionDark===dark)return;
    captionDark=dark;paintCaption();
  });
  window=new BrowserWindow({title:t('Linux 安全中心'),width:1440,height:950,minWidth:380,minHeight:520,show:false,titleBarStyle:'hidden',...(materialAcrylic.transparentWindows()?{transparent:true}:{}),titleBarOverlay:process.platform==='linux'?captionOverlay(nativeTheme.shouldUseDarkColors,true):true,
    icon:path.join(__dirname,'../assets/shield.png'),webPreferences:{additionalArguments:['--lsc-locale='+locale,'--lsc-starting='+t('正在启动 Linux 安全中心'),'--lsc-startup-error='+t('启动未完成，请关闭窗口后重试。')],preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,sandbox:true,nodeIntegration:false,webSecurity:true}});
  let materialTimer;
  const emitMaterialGeometry=()=>{
    if(materialTimer||window.isDestroyed())return;
    materialTimer=setTimeout(()=>{materialTimer=undefined;if(!window.isDestroyed())window.webContents.send('security:material-geometry');},38);
  };
  const stopWallpaperWatch=materialWallpaper.Watch(emitMaterialGeometry);
  let positionKey, displayPlacementKey;
  const emitMaterialPlacement=()=>{
    if(window.isDestroyed()||!window.isVisible())return;
    const geometry=materialWallpaper.Measure(window);
    const key=JSON.stringify(geometry);
    const displayKey=JSON.stringify([geometry.Display,geometry.Origin,geometry.ZoomFactor]);
    if(displayPlacementKey!==undefined&&displayPlacementKey!==displayKey)emitMaterialGeometry();
    displayPlacementKey=displayKey;
    if(key===positionKey)return;
    positionKey=key;
    if(process.platform==='linux')positions.offer(geometry);
    else window.webContents.send('security:material-placement',geometry);
  };
  // XWayland may update the native bounds before Electron emits a move event.
  // No wallpaper reads, JPEG transfer or composition on this path.
  const placementTimer=process.platform==='linux'&&knowsGlobalWindowOrigin
    ?setInterval(()=>{if(!window.isDestroyed())emitMaterialPlacement();},8):null;
  placementTimer?.unref();
  window.on('move',emitMaterialPlacement);window.on('resize',emitMaterialPlacement);window.on('show',emitMaterialPlacement);
  window.on('focus',emitMaterialPlacement);window.webContents.on('did-finish-load',()=>{positionKey=undefined;emitMaterialPlacement();});
  const emitDisplayChange=()=>{emitMaterialPlacement();emitMaterialGeometry();};
  screen.on('display-metrics-changed',emitDisplayChange);screen.on('display-added',emitDisplayChange);screen.on('display-removed',emitDisplayChange);
  window.once('closed',()=>{stopWallpaperWatch();clearTimeout(materialTimer);clearInterval(placementTimer);screen.off('display-metrics-changed',emitDisplayChange);screen.off('display-added',emitDisplayChange);screen.off('display-removed',emitDisplayChange);});
  window.setAutoHideMenuBar(true);window.removeMenu();
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  window.webContents.on('will-navigate',e=>e.preventDefault());
  window.webContents.on('will-attach-webview',e=>e.preventDefault());
  window.webContents.on('did-start-navigation',(_event,_url,sameDocument,mainFrame)=>{if(mainFrame&&!sameDocument){positions.reset();positionKey=undefined;}});
  const contents=window.webContents;
  window.once('ready-to-show',()=>{
    startupPainted=true;
    window.show();
    singleInstance.windowReady();
    // The compositor can place and resize a just-mapped window. Observe its
    // real frame after show rather than revealing against provisional bounds.
    const start=performance.now();
    let previousKey, same=0;
    const settle=async()=>{
      if(window.isDestroyed()||contents.isDestroyed())return;
      let timer;
      // CSS viewport and zoom can still be settling even while the outer
      // window stays maximized. Both sets of measurements must agree.
      const viewport=await Promise.race([
        contents.executeJavaScript('({width:innerWidth,height:innerHeight,x:visualViewport?.offsetLeft??0,y:visualViewport?.offsetTop??0})').catch(()=>null),
        new Promise(resolve=>{timer=setTimeout(()=>resolve(null),100);}),
      ]);
      clearTimeout(timer);
      if(window.isDestroyed()||contents.isDestroyed())return;
      const outer=window.getBounds(),content=window.getContentBounds(),zoom=contents.getZoomFactor();
      const key=JSON.stringify([outer,content,zoom,viewport]);
      same=key===previousKey?same+1:0;
      previousKey=key;
      const elapsed=performance.now()-start;
      if(elapsed<900&&(elapsed<240||same<3||!viewport)){setTimeout(settle,70);return;}
      startupCenterCommitted=true;
      contents.send('security:startup-center',startupCenter(outer,content,zoom,knowsGlobalWindowOrigin,viewport));
      // A minimized/occluded compositor may withhold animation frames.
      startupLogoGrace=setTimeout(startupLogoVisible,240);
    };
    setTimeout(settle,70);
  });
  const startupNotice=text=>{
    if(startupHandedOff||window.isDestroyed())return;
    if(!window.isVisible())window.show();
    void window.webContents.executeJavaScript(`(() => {
      const message=document.querySelector('#security-startup > p');
      if(message){message.textContent=${JSON.stringify(text)};message.hidden=false;}
    })()`).catch(()=>{});
  };
  const startupError=()=>startupNotice(t('启动未完成，请关闭窗口后重试。'));
  const updateStartupCaption=()=>{if(!startupHandedOff)paintCaption();};
  nativeTheme.on('updated',updateStartupCaption);
  window.webContents.on('render-process-gone',()=>{dialogs.cancel();startupError();});
  window.webContents.on('did-fail-load',(_event,code,_message,_url,isMainFrame)=>{if(isMainFrame&&code!==-3)startupError();});
  window.once('closed',()=>{clearTimeout(startupWatchdog);clearTimeout(startupLogoGrace);nativeTheme.removeListener('updated',updateStartupCaption);dialogs.cancel();});
  startupWatchdog=setTimeout(()=>{
    if(!startupRendered)startupNotice(locale==='zh-CN'?'启动比平常更久，仍在加载…':'Startup is taking longer than usual. Still loading…');
  },30000);
  void window.loadFile(entry).catch(startupError);
});
app.on('before-quit',()=>{clearInterval(scheduleTimer);downloads?.stop();if(active){active.canceled=true;active.child.kill('SIGKILL');}});
app.on('window-all-closed',()=>app.quit());
