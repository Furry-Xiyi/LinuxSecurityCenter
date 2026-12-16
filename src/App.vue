<script setup>
import { t, locale, number, scanLabel, scanCount } from './locale.js';
import DialogHost from './Dialogs/DialogHost.vue';
import SecurityIcon from './SecurityIcon.vue';
import { securityIconMarkup } from './icons/security-icon-markup.js';
import SecurityCard from './SecurityCard.vue';
import WindowTitleBar from './WindowTitleBar.vue';
import { visibleNavigationPage } from './navigation-selection.js';
import AccountLockPanel from './AccountLockPanel.vue';
import FlatpakControlPanel from './FlatpakControlPanel.vue';
import DetailScroll from './DetailScroll.vue';
import { computed, h, onMounted, ref, watch } from 'vue';
import { Border, BreadcrumbBar, Button, CheckBox, ComboBox, HyperlinkButton, InfoBar, NavigationView, Page, ProgressBar, Expander, RadioButtons, TextBlock, TextBox, ScrollViewer, ToggleSwitch, ToolTipService } from 'winuionweb';
import { createEntranceNavigationTransitionInfo, getNavigationTransitionStoryboard, resolveNavigationPageStoryboards } from 'winuionweb/runtime';

const routes=[
 {id:'home',title:t('主页'),heading:t('安全性概览'),icon:'home',desc:t('了解设备当前的安全性和运行情况，并采取必要操作。')},
 {id:'virus',title:t('病毒和威胁防护'),icon:'virus',desc:t('使用 ClamAV 按需扫描文件，查看本机的扫描和病毒库状态。')},
 {id:'account',title:t('账户保护'),icon:'account',desc:t('查看当前 Linux 会话和账户权限。')},
 {id:'network',title:t('防火墙和网络保护'),icon:'network',desc:t('查看本机防火墙提供程序和目前能读取的状态。')},
 {id:'apps',title:t('应用和浏览器控制'),icon:'apps',desc:t('查看 Linux 应用隔离和软件来源的建议。')},
 {id:'device',title:t('设备安全性'),icon:'device',desc:t('设备内置的安全性。')},
 {id:'health',title:t('设备性能和运行状况'),icon:'health',desc:t('查看设备存储空间、运行时间和系统服务。')},
 {id:'family',title:t('家庭选项'),icon:'family',desc:t('了解如何通过 Linux 用户账户管理家人的设备使用。')},
 {id:'history',title:t('保护历史记录'),icon:'history',desc:t('查看最近的扫描记录，并处理已发现或已隔离的文件。')},
 {id:'settings',title:t('设置'),icon:'settings',desc:t('管理外观、查看安全提供程序和系统信息。')}
];
const subpages=[
 {id:'backup',parent:'virus',title:t('文件备份与恢复'),desc:t('为选定文件创建备份，或验证备份后恢复到新文件夹。')},
 {id:'hardware-details',parent:'device',title:t('硬件与系统详情'),desc:t('查看实际检测的 TPM、启动模式、系统版本和挂载卷。')},
 {id:'local-data',parent:'settings',title:t('诊断与本地数据'),desc:t('预览检测状态，保存脱敏报告，或清除本应用的扫描历史。')},
 {id:'account-data',parent:'account',title:t('本地账户与登录'),desc:t('查看本地普通账户和当前账户的近期登录。')},

 {id:'providers',parent:'settings',title:t('安全提供程序'),desc:t('查看本机检测到的防护工具，并打开可用的管理入口。')},
 {id:'scan-options',parent:'virus',title:t('扫描选项'),desc:t('选择扫描方式并直接开始扫描。')},
 {id:'quarantine',parent:'virus',title:t('威胁与隔离'),desc:t('查看已检测的文件，手动隔离或恢复。')},
 {id:'help',title:t('获取帮助'),desc:t('打开安全中心的排查入口。')},
 {id:'notification-settings',parent:'settings',title:t('通知'),desc:t('选择安全中心向你发送的通知。')},
 {id:'ransomware',parent:'virus',title:t('勒索软件防护'),desc:t('降低文件丢失风险，并准备可恢复的备份。')},
 {id:'scan-exclusions',parent:'virus-settings',title:t('排除项'),desc:t('添加或删除手动扫描跳过的本机文件和文件夹。')},
 {id:'virus-settings',parent:'virus',title:t('病毒和威胁防护设置'),desc:t('更改本机扫描、下载监测和病毒库更新设置。')},
 {id:'firewall-details',parent:'network',title:t('高级防火墙设置'),desc:t('读取网络接口与内核规则，管理已安装的防火墙。')},
 {id:'account-lock',parent:'account',title:t('自动锁屏设置'),desc:t('管理当前桌面会话的自动锁定。')},
 {id:'app-isolation',parent:'apps',title:t('应用隔离设置'),desc:t('查看和管理本机 AppArmor 策略。')},
 {id:'browser-protection',parent:'apps',title:t('浏览器防护设置'),desc:t('管理下载扫描，并打开浏览器自身的安全设置。')},
 {id:'app-permissions',parent:'apps',title:t('应用权限设置'),desc:t('管理本机应用的权限与联网限制。')},
 {id:'signature-status',parent:'virus',title:t('病毒库更新'),desc:t('检查本机病毒库和更新服务。')}
];
const allPages=[...routes,...subpages];
const management=ref({actions:[],readRules:false});
const operation=ref(null), opening=ref(false), readingRules=ref(false), rules=ref(null);
const hasAction=id=>management.value.actions.includes(id);
async function loadManagement(){
 if(api?.management)try{management.value=await api.management();}catch{}
}
async function openNative(id){
 if(!api?.launch||opening.value||!hasAction(id))return;
 opening.value=true;operation.value=null;
 try {
   const result=await api.launch(id);
   operation.value=result.outcome==='opened'?{ok:true,text:t('已启动系统工具。请在新窗口中操作。')}:{ok:false,text:t('无法打开系统工具。请确认已安装并在图形桌面中运行。')};
 }catch{operation.value={ok:false,text:t('无法打开系统工具。请确认已安装并在图形桌面中运行。')};}
 finally{opening.value=false;}
}
async function loadRules(permanent=false){
 if(!api?.firewall||readingRules.value)return;
 readingRules.value=true;
 try{rules.value={...await api.firewall(permanent),permanent};}catch{rules.value={outcome:'unavailable'};}
 finally{readingRules.value=false;}
}
const network=ref(null),fwBusy=ref(false),fwResult=ref(null);
const nftBusy=ref(false),nftResult=ref(null);
const nftMessages={ok:t('已读取内核防火墙规则。'),empty:t('内核当前未加载 nftables 规则。'),
  canceled:t('已取消管理员认证。'),auth:t('没有权限读取内核规则，或桌面没有可用的管理员认证窗口。'),
  timeout:t('读取超时。请关闭未完成的认证窗口后重试。'),unavailable:t('本机未安装 nft 命令。'),
  'too-large':t('规则集太大，超过应用的读取上限。'),failed:t('读取内核规则失败。')};
const fwLogLevels=[{id:'off',label:t('关闭')},{id:'low',label:t('低')},{id:'medium',label:t('中')},{id:'high',label:t('高')},{id:'full',label:t('完整')}];
const logLevelDraft=ref(-1);
watch(()=>network.value?.logging,value=>{logLevelDraft.value=fwLogLevels.findIndex(row=>row.id===value);});
function selectLogLevel(_sender,args){const index=fwLogLevels.findIndex(row=>row.id===args?.AddedItems?.[0]?.id);if(index>=0)logLevelDraft.value=index;}
async function readNft(){
 if(!api?.firewallOperation||nftBusy.value||fwBusy.value)return;
 nftBusy.value=true;nftResult.value=null;
 try{nftResult.value=await api.firewallOperation('nft-list');}
 catch{nftResult.value={outcome:'failed'};}
 finally{nftBusy.value=false;}
}
const sourceAddress=ref(''), sourcePort=ref(''), protocol=ref(0);
const protocols=[{id:'tcp',label:'TCP'},{id:'udp',label:'UDP'}];
const armor=ref(null),armorBusy=ref(false),armorResult=ref(null);
const armorEditable=ref(false);
const editableProfiles=computed(()=>armor.value?.profiles?.filter(row=>!!row.action)||[]);
const visibleProfiles=computed(()=>armorEditable.value?editableProfiles.value:(armor.value?.profiles||[]));
const profileReason=reason=>({
  mode:t('此模式不能在这里切换；“未限制”不等于已有可强制执行的隔离规则。'),
  tool:t('未安装切换此模式所需的 AppArmor 工具。'),
  source:t('未找到可安全确认只属于此项的策略文件。')
}[reason]||'');
const zoneAddress=ref(''),zonePort=ref(''),zoneProtocol=ref(0);
const ruleActions=[{id:'allow',label:t('允许')},{id:'deny',label:t('阻止')}];
const ufwActionType=ref(0),firewalldActionType=ref(0);
async function changeArmor(row){
 if(!api?.appArmorChange||!row.action||armorBusy.value)return;
 armorBusy.value=true;armorResult.value=null;
 try{
   armorResult.value=await api.appArmorChange(row.name,row.action);
   if(armorResult.value.data?.outcome==='ok')armor.value=armorResult.value.data;
 }catch{armorResult.value={outcome:'failed'};}
 finally{armorBusy.value=false;}
}
const armorMessage={verified:t('已核对策略当前模式。'),unverified:t('系统工具已接受操作，但未能核对当前策略模式。'),precheck:t('请重新读取策略后重试。'),canceled:t('已取消，未提交更改。'),auth:t('未获得管理员授权。'),unavailable:t('当前不可修改此策略。'),failed:t('未能完成策略修改。')};
const browserEntries=[{id:'firefox',name:'Firefox'},{id:'edge',name:'Microsoft Edge'},{id:'chromium',name:'Chromium'},{id:'chrome',name:'Google Chrome'}];
const installedBrowsers=computed(()=>browserEntries.filter(x=>hasAction(x.id)));
async function refreshNetwork(){
 if(api?.network)try{network.value=await api.network();}catch{network.value=null;}
}
const firewallMessage={
 'precheck-firewalld':t('请先重新读取目标区域的规则并检查 firewalld 状态。'),verified:t('已写入并重新核对该规则。'),unverified:t('系统工具已接受操作，但没有核对到预期的规则状态。'),'already-present':t('该规则已经存在。'),'not-found':t('没有找到完全匹配的规则。'),
 canceled:t('已取消，未提交更改。'),invalid:t('请输入单个来源 IP 和有效端口（1–65535）。'),precheck:t('请先重新读取 UFW 状态，并确认没有运行 firewalld。'),
 remote:t('当前是远程会话，不能在这里启用 UFW。'),auth:t('未获得管理员授权，或桌面没有认证代理。'),
 unavailable:t('当前系统缺少这个防火墙工具。'),failed:t('防火墙命令未成功完成。请查看返回信息并重新读取状态。')
};
async function firewallAction(id,zone=null){
 if(!api?.firewallOperation||fwBusy.value||nftBusy.value)return;
 fwBusy.value=true;fwResult.value=null;
 try{
   const fire=id.startsWith('firewalld-');
   const spec=fire?{source:zoneAddress.value.trim(),port:zonePort.value.trim(),proto:protocols[zoneProtocol.value]?.id,action:ruleActions[firewalldActionType.value]?.id,zone,permanent:rules.value?.permanent===true}:
     id==='ufw-logging'?{level:fwLogLevels[logLevelDraft.value]?.id}:
     ['ufw-allow','ufw-remove'].includes(id)?{source:sourceAddress.value.trim(),port:sourcePort.value.trim(),proto:protocols[protocol.value]?.id,action:ruleActions[ufwActionType.value]?.id}:undefined;
   fwResult.value={...await api.firewallOperation(id,spec),id};
   if(fire&&['verified','unverified'].includes(fwResult.value.outcome))await loadRules(spec.permanent);
 }catch{fwResult.value={outcome:'failed',id};}
 finally{await refreshNetwork();fwBusy.value=false;}
}
async function readArmor(){
 if(!api?.appArmor||armorBusy.value)return;
 armorBusy.value=true;
 try{armor.value=await api.appArmor();}catch{armor.value={outcome:'unavailable'};}
 finally{armorBusy.value=false;}
}
const profileLabel=mode=>({enforce:t('强制执行'),complain:t('仅记录'),unconfined:t('未限制'),kill:t('违规时终止')}[mode]||mode);

const protectionState=ref({enabled:false,state:'off',pending:[],quarantined:[],last:null});
const scanDraft=ref({scopes:['startup','programs','downloads'],cadence:'off'});
const prefsBusy=ref(false),prefsResult=ref(null),signatureService=ref({state:'unavailable'}),signatureServiceResult=ref(null);
const scopeItems=[{id:'startup',label:t('用户自启动目录')},{id:'programs',label:t('用户程序目录')},{id:'downloads',label:t('下载目录')}];
const cadenceItems=[{id:'off',label:t('不定时扫描')},{id:'daily',label:t('每天')},{id:'weekly',label:t('每周')}];
const cadenceIndex=computed({
 get:()=>Math.max(0,cadenceItems.findIndex(x=>x.id===scanDraft.value.cadence)),
 set:i=>{if(cadenceItems[i])scanDraft.value.cadence=cadenceItems[i].id;}
});
const currentScanScope=computed(()=>scopeItems.filter(item=>(protectionState.value.scopes||['startup','programs','downloads']).includes(item.id)).map(x=>x.label).join(locale==='zh-CN'?'、':', '));
const setScope=(id,value)=>{const next=new Set(scanDraft.value.scopes);if(value===true)next.add(id);else next.delete(id);scanDraft.value.scopes=[...next];};
function syncScanDraft(){
 scanDraft.value={scopes:[...(protectionState.value.scopes||['startup','programs','downloads'])],cadence:protectionState.value.cadence||'off'};
}
const prefsLabels={ok:t('设置已保存。'),invalid:t('请选择至少一种扫描范围，或选择个人目录内可监测的文件夹。'),failed:t('无法保存设置。'),unavailable:t('当前无法执行。'),canceled:t('已取消。')};
async function saveScanPrefs(){
 if(!api?.scanPreferences||prefsBusy.value)return;
 prefsBusy.value=true;prefsResult.value=null;
 try{const result=await api.scanPreferences({scopes:[...scanDraft.value.scopes],cadence:scanDraft.value.cadence});if(result.data)protectionState.value=result.data;prefsResult.value=result.outcome;}
 catch{prefsResult.value='failed';}
 finally{prefsBusy.value=false;}
}
async function chooseMonitor(reset){
 if(!api?.monitorFolder||prefsBusy.value)return;
 prefsBusy.value=true;prefsResult.value=null;
 try{const result=await api.monitorFolder(reset);if(result.data)protectionState.value=result.data;prefsResult.value=result.outcome;}
 catch{prefsResult.value='failed';}
 finally{prefsBusy.value=false;}
}
async function loadSignatureService(){if(api?.signatureService)try{signatureService.value=await api.signatureService();}catch{}}
async function setSignatureService(enabled){
 if(!api?.signatureServiceChange||updatingSignatures.value)return;
 updatingSignatures.value=true;signatureServiceResult.value=null;
 try{const r=await api.signatureServiceChange(enabled);signatureServiceResult.value=r.outcome;await Promise.all([loadSignatureService(),refresh()]);}
 catch{signatureServiceResult.value='failed';}
 finally{updatingSignatures.value=false;}
}

const workingProtection=ref(false),protectionMessage=ref(null);
const monitorText={off:t('未开启下载监测'),watching:t('正在监测新的下载'),scanning:t('正在扫描新的下载'),limited:t('下载目录过大，监测范围受限'),unavailable:t('无法监测当前下载目录')};
const threatMessages={
  isolated:t('文件已移到隔离区。'),restored:t('文件已恢复，未授予执行权限。'),
  changed:t('文件已更改或不符合隔离条件，没有隔离。'), 'not-confirmed':t('重新扫描未确认威胁，没有隔离。'),
  conflict:t('原位置已有文件或无法完成移动。未覆盖文件，请检查隔离列表。'),
  unavailable:t('暂时不能执行此操作。'),failed:t('操作未完成。请检查文件权限与隔离状态。')
};
async function readProtection(history=false){
 if(!api?.protection)return;
 try{protectionState.value=await api.protection();if(history)rows.value=await api.history();}catch{}
}
async function toggleMonitor(enabled){
 if(!api?.monitor||workingProtection.value)return;
 workingProtection.value=true;protectionMessage.value=null;
 try{protectionState.value=await api.monitor(enabled);}
 catch{protectionMessage.value={ok:false,text:threatMessages.failed};await readProtection();}
 finally{workingProtection.value=false;}
}
async function protect(verb,id){
 if(!api?.[verb]||workingProtection.value)return;
 workingProtection.value=true;protectionMessage.value=null;
 try{
  const r=await api[verb](id);
  if(r.outcome!=='canceled')protectionMessage.value={ok:['isolated','restored'].includes(r.outcome),text:threatMessages[r.outcome]||threatMessages.failed};
 }catch{protectionMessage.value={ok:false,text:threatMessages.failed};}
 finally{workingProtection.value=false;await readProtection();}
}
const hardware=ref(null),accountData=ref(null),detailsError=ref(false),detailsLoading=ref(false);
const workingData=ref(false),dataResult=ref(null),signatureOutput=ref(null),updatingSignatures=ref(false);
const historyFilters=[{id:'all',label:t('全部')},{id:'detected',label:t('检出潜在威胁')},{id:'incomplete',label:t('扫描未完整完成')},{id:'pending',label:t('需要处理的威胁')},{id:'quarantined',label:t('已隔离的威胁')}];
const historySelection=ref(0);
const historyItemStyle=h('Style',{TargetType:'ComboBoxItem'},[h('Setter',{Property:'FontSize',Value:14})]);
const visiblePending=computed(()=>[0,1,3].includes(historySelection.value)?protectionState.value.pending:[]);
const visibleQuarantine=computed(()=>[0,1,4].includes(historySelection.value)?protectionState.value.quarantined:[]);
const historyThreats=computed(()=>visiblePending.value.length+visibleQuarantine.value.length);
function selectHistory(_sender,args){const id=args?.AddedItems?.[0]?.id;const next=historyFilters.findIndex(item=>item.id===id);if(next>=0)historySelection.value=next;}
const dataMessages={canceled:t('已取消，未提交更改。'),failed:t('操作未完成。请选择有效且可写的位置后重试。'),
 exists:t('目标文件已存在，没有覆盖它。请选择新文件名。'),invalid:t('未识别到有效的安全中心备份。'),
 unavailable:t('当前无法执行，请检查系统工具或等待正在进行的操作完成。')};
async function inspectDetails(kind){
 const method=kind==='hardware-details'?'device':kind==='account-data'?'accounts':null;
 if(!method||!api?.[method]||detailsLoading.value)return;
 detailsLoading.value=true;detailsError.value=false;
 try{const data=await api[method]();if(method==='device')hardware.value=data;else accountData.value=data;}
 catch{detailsError.value=true;}
 finally{detailsLoading.value=false;}
}
async function actOnData(method,kind){
 if(!api?.[method]||workingData.value)return;
 workingData.value=true;dataResult.value=null;
 try{
  const result=kind?await api[method](kind):await api[method]();
  if(result.outcome==='ok'&&method==='clearHistory')rows.value=await api.history();
  dataResult.value={...result,method,kind};
 }catch{dataResult.value={outcome:'failed',method,kind};}
 finally{workingData.value=false;}
}
function dataSummary(row){
 if(!row)return '';
 if(row.outcome!=='ok')return dataMessages[row.outcome]||dataMessages.failed;
 if(row.method==='clearHistory')return t('扫描历史已清除，隔离文件仍保留。');
 if(row.method==='exportReport')return t('报告已保存：{0}',row.destination);
 return t('已处理 {0} 个文件：{1}',number(row.count),row.destination);
}
const updateSummary={requested:t('已通知更新服务立即检查。此提示不是下载完成通知。'),updated:t('FreshClam 已完成本次更新检查。'),canceled:t('已取消，未提交更改。'),auth:t('未获得管理员授权。'),unavailable:t('当前无法启动 FreshClam 更新检查。'),failed:t('FreshClam 未能完成更新检查。')};
async function updateSignatures(){
 if(!api?.updateSignatures||updatingSignatures.value)return;
 updatingSignatures.value=true;signatureOutput.value=null;
 try{signatureOutput.value=await api.updateSignatures();await refresh();}
 catch{signatureOutput.value={outcome:'failed'};}
 finally{updatingSignatures.value=false;}
}
const api=window.securityCenter, sys=ref(null), rows=ref([]), loading=ref(!!api), scanning=ref(false), notice=ref(null);
const locationStack=ref(['home']), narrow=ref(window.innerWidth<880), paneOpen=ref(!narrow.value);
const current=computed(()=>locationStack.value.at(-1));
const page=computed(()=>allPages.find(x=>x.id===current.value)||routes[0]);
const parentPages=computed(()=>{
  const result=[];let item=page.value;
  while(item.parent&&result.length<3){
    item=allPages.find(x=>x.id===item.parent);
    if(!item)break;
    result.unshift(item);
  }
  return result;
});
const providerRail=computed(()=>['virus','network','firewall-details','apps','app-isolation','browser-protection','app-permissions'].includes(current.value));
const breadcrumbItems=computed(()=>[...parentPages.value.map(item=>item.title),page.value.heading||page.value.title]);
function breadcrumbClicked(_sender,args){
 const target=parentPages.value[args?.Index]?.id;
 if(!target)return;
 const where=locationStack.value.lastIndexOf(target);
 if(where>=0&&where<locationStack.value.length-1)backTo(where);
 else go(target);
}
const networkSummary=computed(()=>network.value?.firewalld==='on'||network.value?.verified==='on'
  ?t('已确认至少一个防火墙正在运行。'):t('尚未确认防火墙的实际保护状态。'));
const getNftSummary=()=>network.value?.nft?t('可以读取内核当前加载的规则。'):t('本机未安装 nft 命令。');
const notifications=ref(localStorage.getItem('security-notifications')==='yes');
const exclusions=ref([]),exclusionBusy=ref(false),exclusionResult=ref(null);
const exclusionMessage={ok:t('已保存扫描排除项。'),canceled:t('已取消，未提交更改。'),invalid:t('请选择个人目录内由当前用户拥有的一个文件或文件夹；不支持符号链接。'),
 duplicate:t('该路径已经在排除列表中。'),limit:t('已达到 25 个排除项的上限。'),unavailable:t('当前无法更改排除项，请等待扫描结束。'),failed:t('保存扫描排除项失败。')};
async function loadExclusions(){exclusionResult.value=null;if(api?.scanExclusions)try{exclusions.value=await api.scanExclusions();}catch{exclusionResult.value='failed';}}
async function editExclusions(action,path){
 if(!api?.scanExclusionChange||exclusionBusy.value)return;
 exclusionBusy.value=true;exclusionResult.value=null;
 try{const value=await api.scanExclusionChange(action,path);if(Array.isArray(value.entries))exclusions.value=value.entries;exclusionResult.value=value.outcome;}
 catch{exclusionResult.value='failed';}finally{exclusionBusy.value=false;}
}
const scanNotificationItems=[{id:'clean',label:t('最近的活动和扫描结果')},{id:'detected',label:t('检出潜在威胁')},{id:'incomplete',label:t('扫描未完整完成')}];
const scanNotificationFilters=ref(Object.fromEntries(scanNotificationItems.map(({id})=>[id,localStorage.getItem('security-notify-scan-'+id)!=='no'])));
function setScanNotification(id,value){scanNotificationFilters.value[id]=value===true;localStorage.setItem('security-notify-scan-'+id,value===true?'yes':'no');}
watch(notifications,v=>localStorage.setItem('security-notifications',v?'yes':'no'));
const themeOptions=[{id:'light',label:t('浅色')},{id:'dark',label:t('深色')},{id:'auto',label:t('跟随系统')}];
const savedTheme=localStorage.getItem('security-theme');
const prefs=ref(themeOptions.some(option=>option.id===savedTheme)?savedTheme:'dark');
const themeIndex=computed({
  get:()=>themeOptions.findIndex(option=>option.id===prefs.value),
  set:index=>{if(themeOptions[index])prefs.value=themeOptions[index].id;}
});
const media=matchMedia('(prefers-color-scheme: dark)');
const osDark=ref(media.matches);
const dark=computed(()=>prefs.value==='dark'||prefs.value==='auto'&&osDark.value);
watch(dark,value=>{const root=document.documentElement;root.classList.toggle('theme-dark',value);root.classList.toggle('theme-light',!value);api?.captionTheme?.(value);},{immediate:true});
watch(prefs,value=>localStorage.setItem('security-theme',value));
const viewport=ref(null);
watch(current,()=>{operation.value=null;viewport.value?.ChangeView(0,0,null,true);},{flush:'post'});
const defaultTransition=createEntranceNavigationTransitionInfo();
const activeAnimations=new WeakMap();
let pageTransition=defaultTransition;
let direction='New';

function playPageStoryboard(element,done,incoming){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){done();return;}
  const storyboard=getNavigationTransitionStoryboard(pageTransition,direction,true);
  if(!storyboard){done();return;}
  const tracks=[];
  const restorers=[];
  if(!incoming){
    const previous=element.getAttribute('style');
    const inert=element.inert;
    const {offsetLeft:left,offsetTop:top,offsetWidth:width}=element;
    Object.assign(element.style,{position:'absolute',left:left+'px',top:top+'px',width:width+'px',zIndex:'1',pointerEvents:'none'});
    element.inert=true;
    restorers.push(()=>{if(previous===null)element.removeAttribute('style');else element.setAttribute('style',previous);element.inert=inert;});
  }
  const stop=()=>{
    if(activeAnimations.get(element)!==stop)return;
    activeAnimations.delete(element);
    for(const animation of tracks)animation.cancel();
    for(const restore of restorers)restore();
    done();
  };
  activeAnimations.set(element,stop);
  try{
    for(const {Element:target,Storyboard:story} of resolveNavigationPageStoryboards(storyboard,element,incoming)){
      if(story.TransformOrigin){
        const prior=target.style.transformOrigin;
        target.style.transformOrigin=story.TransformOrigin;
        restorers.push(()=>{target.style.transformOrigin=prior;});
      }
      for(const track of story.Tracks){
        tracks.push(target.animate(track.Keyframes,{
          delay:track.Delay??0,duration:track.Duration,easing:track.Easing??'linear',fill:track.Fill??'both'
        }));
      }
    }
    if(!tracks.length){stop();return;}
    void Promise.allSettled(tracks.map(animation=>animation.finished)).then(stop);
  }catch{stop();}
}
const playEntrance=(element,done)=>playPageStoryboard(element,done,true);
const playExit=(element,done)=>playPageStoryboard(element,done,false);
function cancelPageAnimation(element){activeAnimations.get(element)?.();}
const navItems=routes.slice(0,-1).map(route=>({Tag:route.id,Content:route.title,Icon:h(SecurityIcon,{name:route.icon,size:20}),Key:route.id}));
const settingsSelection=Object.freeze({IsSettingsItem:true,Tag:'settings'});
const navKeys=navItems.map(i=>i.Tag);
const navSelected=computed(()=>{
 const key=visibleNavigationPage(locationStack.value,navKeys);
 return key==='settings'?settingsSelection:navItems.find(i=>i.Tag===key)??null;
});

const healthRows=computed(()=>[
  {label:t('存储容量'),icon:'storage',detail:sys.value?.disk?t('个人目录所在卷可用 {0}，总容量 {1}。',gib(sys.value.disk.free),gib(sys.value.disk.total)):t('无法读取存储容量。'),ok:false},
  {label:t('电池状态'),icon:'battery',detail:sys.value?.battery?.state==='present'?t('检测到 {0} 块电池。',number(sys.value.battery.count)):sys.value?.battery?.state==='absent'?t('未检测到电池。'):t('无法读取电池状态。'),ok:false},
  {label:t('应用和软件'),icon:'apps',detail:sys.value?.reboot?t('系统报告需要重新启动。'):t('没有读取到待重启标记；不表示已完成全部更新。'),ok:false},
  {label:t('系统时间同步'),icon:'timeSync',detail:sys.value?.timeSync==='yes'?t('系统报告时间已同步。'):sys.value?.timeSync==='no'?t('系统报告时间尚未同步。'):t('无法读取时间同步状态。'),ok:sys.value?.timeSync==='yes'},
  {label:t('系统服务'),icon:'service',detail:sys.value?.failed==null?t('无法查询失败服务。'):t('systemd 报告 {0} 个失败单元。',number(sys.value.failed)),ok:sys.value?.failed===0},
  {label:t('系统运行时间'),icon:'history',detail:sys.value?t('系统已运行 {0} 小时。',number(Math.floor(sys.value.uptime/3600))):t('无法读取'),ok:false}
]);
function go(id,info=defaultTransition){if(!allPages.some(x=>x.id===id)||id===current.value)return;pageTransition=info;direction='New';locationStack.value=[...locationStack.value,id];if(narrow.value)paneOpen.value=false;}
function backTo(index){
 const stack=locationStack.value;
 if(index<0||index>=stack.length-1)return;
 pageTransition=defaultTransition;
 direction='Back';
 locationStack.value=stack.slice(0,index+1);
}
function back(){backTo(locationStack.value.length-2);}
function invoke(_sender,args){go(args?.IsSettingsInvoked?'settings':args?.InvokedItemContainer?.Tag||args?.InvokedItem?.Tag,args?.RecommendedNavigationTransitionInfo??defaultTransition);}
const localTime=ms=>ms?new Date(ms).toLocaleString(locale,{hour12:false}):t('未知');
const gib=bytes=>`${(bytes/1073741824).toFixed(1)} GB`;
const flag=(x,good,bad,unknown=t('无法读取状态'))=>x==='on'?good:x==='off'?bad:unknown;
const latest=computed(()=>rows.value[0]);
const visibleRows=computed(()=>{const f=historyFilters[historySelection.value]?.id;return !f||f==='all'?rows.value:rows.value.filter(r=>r.outcome===f);});
const resultText={'no-files':t('没有可扫描的文件'),clean:t('未检出威胁'),detected:t('检出潜在威胁'),incomplete:t('扫描未完整完成'),denied:t('无法扫描此目录'),canceled:t('已取消扫描'),'no-target':t('未找到可用的快速扫描位置')};
const overview=computed(()=>({
  virus:latest.value?.outcome==='detected'?t('最近一次扫描检出潜在威胁。'):latest.value?.outcome==='clean'?t('最近一次扫描未检出威胁。'):sys.value?.antivirus?t('可使用 ClamAV 执行按需扫描。'):t('尚未确认 ClamAV 可用。'),
  account:sys.value?(sys.value.root?t('当前以 root 身份运行。'):t('当前使用普通账户。')):t('查看当前账户和权限。'),
  network:sys.value?.fw==='on'?t('firewalld 服务正在运行。'):sys.value?.ufw==='configured'?t('UFW 已配置启用，运行状态未确认。'):t('查看本机防火墙状态。'),
  apps:sys.value?.apparmor==='on'?t('内核已启用 AppArmor。'):t('查看应用隔离和软件来源。'),
  device:t('查看安全启动、TPM 和磁盘加密。'),
  health:sys.value?.reboot?t('系统报告需要重新启动。'):t('查看存储空间和系统运行状况。'),
  family:t('管理家人的本地账户与使用方式。'),
  history:rows.value.length?t('查看最近 {0} 条扫描记录。',number(rows.value.length)):t('查看最近的扫描记录。')
}));
const badge=computed(()=>({
 virus:latest.value?.outcome==='detected'?'danger':latest.value?.outcome==='clean'?'ok':sys.value&&!sys.value.antivirus?'warn':'',
 account:sys.value?(sys.value.root?'warn':'ok'):'',
 network:sys.value?.fw==='on'?'ok':'',
 apps:sys.value?.apparmor==='on'?'ok':'',
 device:sys.value?.secureBoot==='on'&&sys.value?.encryption==='on'?'ok':'',
 health:sys.value?.reboot?'warn':''
}));
async function refresh(){
 if(!api||loading.value&&sys.value)return;
 loading.value=true;
 try{[sys.value,rows.value]=await Promise.all([api.status(),api.history()]);}
 catch{notice.value={title:t('读取系统状态失败'),message:t('可点击「刷新状态」重试。'),severity:'Error'};}
 finally{loading.value=false;}
}
async function scan(kind){
 if(!api||scanning.value||!sys.value?.antivirus)return;
 scanning.value=true;notice.value=null;
 try{
  const r=await api.scan(kind,notifications.value?{...scanNotificationFilters.value}:false);
  rows.value=await api.history().catch(()=>rows.value);
  notice.value={title:resultText[r.outcome]||t('扫描已结束'),
    message:r.outcome==='clean'?t('已扫描 {0} 个文件。仅代表本次范围内的检测结果。',scanCount(r.files)):r.outcome==='detected'?t('检出 {0} 个文件。应用未删除或隔离任何文件。',scanCount(r.infected)):r.outcome==='no-files'?(kind==='quick'?t('快速扫描没有扫到文件。其他挂载点请用「选择文件夹」直接指定。'):t('所选文件夹没有扫到文件。请确认里面有可读取、符合扫描限制的文件。')):r.outcome==='incomplete'?t('扫描器未能完整检查所选范围。未给出无威胁结论。'):r.outcome==='no-target'?t('请用「选择文件夹」指定要扫描的位置。'):t('应用没有改动你的文件。'),
    severity:r.outcome==='clean'?'Success':r.outcome==='detected'?'Error':['canceled','no-files'].includes(r.outcome)?'Informational':'Warning'};
  if(r.saved===false)notice.value.message+=' '+ t('本次记录未写入磁盘。');
 }catch{notice.value={title:t('扫描无法运行'),message:t('请确认 ClamAV 已安装并初始化病毒库。'),severity:'Error'};}
 finally{scanning.value=false;}
}
onMounted(()=>{
 watch(current,target=>{dataResult.value=null;prefsResult.value=null;if(target==='scan-exclusions')void loadExclusions();if(target==='scan-options')void readProtection().then(syncScanDraft);if(target==='signature-status')void loadSignatureService();if(['network','firewall-details','providers'].includes(target))void refreshNetwork();if(['hardware-details','account-data'].includes(target))void inspectDetails(target);});
 media.addEventListener('change',e=>osDark.value=e.matches);
 window.addEventListener('resize',()=>{const next=window.innerWidth<880;if(next!==narrow.value){narrow.value=next;paneOpen.value=!next;}});
 void refresh();void loadManagement();void readProtection();
 const release=api?.onProtectionChanged?.(()=>void readProtection(true));
 if(release)window.addEventListener('pagehide',release,{once:true});
});
</script>

<template>
<Window class="security-window" :Title="t('Linux 安全中心')" :RequestedTheme="dark ? 'Dark' : 'Light'">
  <Window.SystemBackdrop>
    <MicaBackdrop Kind="Base" />
  </Window.SystemBackdrop>
<ToolTipService />
<WindowTitleBar />
<DialogHost />
<NavigationView class="shell" Background="Transparent" BorderBrush="Transparent" :PaneDisplayMode="narrow?'LeftMinimal':'Left'" :IsPaneOpen="paneOpen"
  @update:IsPaneOpen="paneOpen=$event" :OpenPaneLength="narrow?264:320" :CompactPaneLength="48"
  :MenuItemsSource="navItems" :SelectedItem="navSelected"
  :IsSettingsVisible="true" :IsBackButtonVisible="'Visible'" :IsBackEnabled="locationStack.length>1" @BackRequested="back" @ItemInvoked="invoke">
  <Page class="content-page" Background="Transparent" :RequestedTheme="dark?'Dark':'Light'">
    <!-- Use the library's touch-drag path while pinning content scale to 100%. -->
    <ScrollViewer ref="viewport" class="content-scroll" Background="Transparent" Padding="0"
      VerticalScrollMode="Auto" VerticalScrollBarVisibility="Auto"
      HorizontalScrollMode="Disabled" HorizontalScrollBarVisibility="Disabled" ZoomMode="Enabled" :MinZoomFactor="1" :MaxZoomFactor="1">
    <main class="screen" id="content">
      <Transition :css="false" @enter="playEntrance" @enter-cancelled="cancelPageAnimation" @leave="playExit" @leave-cancelled="cancelPageAnimation">
      <div :key="current" class="body-frame" :data-security-page="current">
        <header class="page-heading">
          <div v-if="parentPages.length" class="page-title" role="heading" aria-level="1" :aria-label="page.heading||page.title">
            <BreadcrumbBar class="reference-breadcrumb" :ItemsSource="breadcrumbItems" :aria-label="t('页面路径')" @ItemClicked="breadcrumbClicked" />
          </div>
          <h1 v-else class="page-title"><TextBlock class="ui-copy" TextWrapping="Wrap">{{page.heading||page.title}}</TextBlock></h1>
          <p><TextBlock class="ui-copy" TextWrapping="Wrap">{{page.desc}}</TextBlock></p>
        </header>
        <InfoBar v-if="!api" class="global-note" :IsOpen="true" :IsClosable="false" Severity="Informational" :Title="t('浏览器预览')" :Message="t('在 Linux 桌面版打开，才能读取本机状态和扫描文件。')" />
        <div v-if="current==='home'" class="tiles">
          <Button v-for="r in routes.slice(1,-1)" :key="r.id" class="overview-tile" HorizontalContentAlignment="Stretch" VerticalContentAlignment="Stretch" @Click="go(r.id)">
            <div class="tile-inner">
              <div class="tile-icon"><SecurityIcon :name="r.icon" :size="46" /><span v-if="badge[r.id]" class="badge" :class="badge[r.id]" aria-hidden="true"><SecurityIcon :name="badge[r.id]==='ok'?'check':badge[r.id]==='danger'?'danger':'warning'" :size="15"/></span></div>
              <div><h2><TextBlock class="ui-copy" TextWrapping="Wrap">{{r.title}}</TextBlock></h2><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{overview[r.id]}}</TextBlock></p></div>
            </div>
          </Button>
        </div>
        <div v-else class="details">
           <InfoBar v-if="operation" class="operation-status" :IsOpen="true" :IsClosable="false" :Severity="operation.ok?'Informational':'Warning'" :Message="operation.text" />
          <div class="stack">
            <template v-if="current==='virus'">
              <Border class="panel"><div class="panel-body"><h2><SecurityIcon name="virus" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('病毒和威胁防护状态') }}</TextBlock></h2>
                <div class="scan-primary-status">
                  <ProgressBar v-if="scanning" :IsIndeterminate="true" :aria-label="t('正在扫描')" />
                  <p v-else class="lead" role="status"><TextBlock class="ui-copy" TextWrapping="Wrap">{{notice?.title || (latest?resultText[latest.outcome]:t('还没有可用的扫描记录。'))}}</TextBlock></p>
                </div>
                <div v-if="latest" class="muted"><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('上次扫描：{0}（{1}）',localTime(latest.when),scanLabel(latest)) }}</TextBlock><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('文件数：{0} · 检出：{1} · 耗时：{2} 秒',scanCount(latest.files),scanCount(latest.infected),number(latest.seconds)) }}</TextBlock></div>
                <p v-if="!sys?.antivirus" class="muted"><TextBlock class="ui-copy" TextWrapping="Wrap">{{loading?t('正在检查 ClamAV…'):t('未检测到 ClamAV。安装扫描器并初始化病毒库后即可扫描。')}}</TextBlock></p>
                <p class="muted"><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('本次快速扫描范围：{0}',currentScanScope) }}</TextBlock></p>
                <div class="actions"><Button Style="{StaticResource AccentButtonStyle}" :IsEnabled="!!sys?.antivirus&&!sys?.root&&!scanning" @Click="scan('quick')">{{ t('快速扫描') }}</Button>
                  <Button v-if="scanning" @Click="api.cancel()">{{ t('取消') }}</Button></div>
                <InfoBar v-if="!scanning && notice" :IsOpen="true" :IsClosable="false" :Severity="notice.severity" :Message="notice.message"/>
                <div class="links"><HyperlinkButton Padding="0" @Click="go('scan-options')">{{ t('扫描选项') }}</HyperlinkButton><HyperlinkButton Padding="0" :IsEnabled="!!sys?.antivirus&&!sys?.root&&!scanning" @Click="scan('folder')">{{ t('选择文件夹') }}</HyperlinkButton><HyperlinkButton Padding="0" @Click="go('history')">{{ t('保护历史记录') }}</HyperlinkButton></div>
              </div></Border>
              <SecurityCard :title="t('病毒和威胁防护设置')" icon="settings" :description="t('配置扫描、下载监测和病毒库更新。')"><HyperlinkButton Padding="0" @Click="go('virus-settings')">{{t('管理设置')}}</HyperlinkButton></SecurityCard>
              <Border class="panel"><div class="panel-body"><h2><SecurityIcon name="signature" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('病毒和威胁防护更新') }}</TextBlock></h2><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('病毒库文件时间：{0}',localTime(sys?.signatureTime)) }}</TextBlock></p><HyperlinkButton Padding="0" @Click="go('signature-status')">{{ t('病毒库更新') }}</HyperlinkButton></div></Border>
              <SecurityCard :title="t('勒索软件防护')" icon="coreIsolation" :description="t('查看可用的文件保护和备份恢复功能。')"><HyperlinkButton Padding="0" @Click="go('ransomware')">{{t('管理勒索软件防护')}}</HyperlinkButton></SecurityCard>
            </template>
            <template v-else-if="current==='virus-settings'">
              <SecurityCard :title="t('下载监测')" icon="download"><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('按需扫描由 ClamAV 运行。开启文件监测后，应用在打开时检查所选目录中新增或修改的文件；不会拦截程序访问文件。') }}</TextBlock></p>
                <ToggleSwitch :IsEnabled="!!api?.monitor&&(!!sys?.antivirus||protectionState.enabled)&&!workingProtection" :IsOn="protectionState.enabled" @update:IsOn="toggleMonitor" :Header="t('下载监测')" :OnContent="t('开启')" :OffContent="t('关闭')" />
                <p role="status"><TextBlock class="ui-copy" TextWrapping="Wrap">{{ monitorText[protectionState.state] }}<span v-if="protectionState.last"> · {{resultText[protectionState.last]}}</span></TextBlock></p>
                <p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('监测位置：{0}',protectionState.folder||t('系统默认下载目录')) }}</TextBlock></p>
                <div class="actions"><Button :IsEnabled="!!api?.monitorFolder&&!prefsBusy" @Click="chooseMonitor(false)">{{ t('更改监测位置') }}</Button>
                  <Button v-if="protectionState.folder" :IsEnabled="!prefsBusy" @Click="chooseMonitor(true)">{{ t('恢复默认下载目录') }}</Button></div>
                <InfoBar v-if="prefsResult" :IsOpen="true" :IsClosable="false" :Severity="prefsResult==='ok'?'Success':'Informational'" :Message="prefsLabels[prefsResult]"/>
                <div class="actions"><HyperlinkButton Padding="0" @Click="go('quarantine')">{{ t('威胁与隔离') }}</HyperlinkButton><HyperlinkButton Padding="0" @Click="go('providers')">{{ t('管理提供程序') }}</HyperlinkButton></div>
                <InfoBar v-if="protectionMessage" :IsOpen="true" :IsClosable="false" :Severity="protectionMessage.ok?'Success':'Warning'" :Message="protectionMessage.text"/></SecurityCard>

              <SecurityCard :title="t('排除项')" icon="exclusion" :description="t('指定手动扫描跳过的个人文件和文件夹。')"><HyperlinkButton Padding="0" @Click="go('scan-exclusions')">{{t('添加或删除排除项')}}</HyperlinkButton></SecurityCard>
              <SecurityCard :title="t('计划扫描')" icon="schedule" :description="t('修改快速扫描范围和计划。')"><HyperlinkButton Padding="0" @Click="go('scan-options')">{{t('管理扫描选项')}}</HyperlinkButton></SecurityCard>
              <SecurityCard :title="t('病毒库自动更新')" icon="signature" :description="t('查看数据库时间和更新服务，并检查更新。')"><HyperlinkButton Padding="0" @Click="go('signature-status')">{{t('管理病毒库更新')}}</HyperlinkButton></SecurityCard>
              <SecurityCard :title="t('威胁与隔离')" icon="quarantine" :description="t('查看检出的文件，按需隔离或恢复。')"><HyperlinkButton Padding="0" @Click="go('quarantine')">{{t('打开隔离位置')}}</HyperlinkButton></SecurityCard>
            </template>
            <template v-else-if="current==='ransomware'">
              <SecurityCard :title="t('文件夹限制访问')" icon="screenLock" :description="t('本应用无法像 Windows 文件夹限制访问那样拦截其他应用的写入。不会显示一个不起作用的开关。')" />
              <SecurityCard :title="t('文件备份与恢复')" icon="backup" :description="t('为选定文件创建独立备份，或先校验备份后恢复。')">
                <div class="links"><HyperlinkButton Padding="0" @Click="go('backup')">{{t('文件备份与恢复')}}</HyperlinkButton>
                  <HyperlinkButton v-if="hasAction('backup')" Padding="0" :IsEnabled="!opening" @Click="openNative('backup')">{{t('打开系统备份工具')}}</HyperlinkButton></div>
              </SecurityCard>
            </template>
            <template v-else-if="current==='scan-exclusions'">
              <div class="actions reference-exclusions">
                <Button :IsEnabled="!!api?.scanExclusionChange&&!exclusionBusy&&!scanning" @Click="editExclusions('file')"><SecurityIcon name="file" :size="16" /> {{t('添加文件排除项')}}</Button>
                <Button :IsEnabled="!!api?.scanExclusionChange&&!exclusionBusy&&!scanning" @Click="editExclusions('folder')"><SecurityIcon name="folder" :size="16" /> {{t('添加文件夹排除项')}}</Button>
              </div>
              <InfoBar v-if="exclusionResult" :IsOpen="true" :IsClosable="false" :Severity="exclusionResult==='ok'?'Success':exclusionResult==='canceled'?'Informational':'Warning'" :Message="exclusionMessage[exclusionResult]||exclusionMessage.failed"/>
              <SecurityCard v-if="!exclusions.length" :title="t('没有排除项')" :description="t('此设置不影响下载监测、定时扫描或隔离复查。')"/>
              <Expander v-for="entry in exclusions" :key="entry.path" class="reference-exclusion-row" :Header="entry.path" :Description="entry.kind==='folder'?t('文件夹'):t('文件')" :HeaderIcon="securityIconMarkup(entry.kind==='folder'?'folder':'file',18)">
                <div class="provider-content"><Button :IsEnabled="!exclusionBusy&&!scanning" @Click="editExclusions('remove',entry.path)">{{t('移除排除项')}}</Button></div>
              </Expander>
            </template>
            <template v-else-if="current==='backup'">
             <Border class="panel"><div class="panel-body">
               <h2><SecurityIcon name="backup" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('文件备份与恢复') }}</TextBlock></h2>
               <p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('选择文件和保存位置。备份会生成独立副本；恢复校验每个文件后写入新目录，不覆盖原文件。') }}</TextBlock></p>
               <p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('每次最多 100 个文件，单个文件不超过 64 MiB，总计不超过 256 MiB。') }}</TextBlock></p>
               <div class="actions">
                <Button :IsEnabled="!!api?.backup&&!workingData" @Click="actOnData('backup','backup')">{{ t('创建文件备份') }}</Button>
                <Button :IsEnabled="!!api?.backup&&!workingData" @Click="actOnData('backup','restore')">{{ t('从备份恢复') }}</Button>
                <HyperlinkButton Padding="0" v-if="hasAction('backup')" @Click="openNative('backup')">{{ t('打开系统备份工具') }}</HyperlinkButton>
               </div>
               <ProgressBar v-if="workingData" :IsIndeterminate="true"/>
               <InfoBar v-if="dataResult" :IsOpen="true" :IsClosable="false" :Severity="dataResult.outcome==='ok'?'Success':'Informational'" :Message="dataSummary(dataResult)"/>
             </div></Border>
            </template>
            <template v-else-if="current==='hardware-details'">
              <Border class="panel"><div class="panel-body"><h2><SecurityIcon name="device" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('系统信息') }}</TextBlock></h2>
                <p v-if="hardware"><TextBlock class="ui-copy" TextWrapping="Wrap">{{hardware.summary.distro}} · {{hardware.summary.kernel}} · {{hardware.summary.arch}}</TextBlock></p>
                <p v-else><TextBlock class="ui-copy" TextWrapping="Wrap">{{detailsError?t('无法读取系统详情。'):t('正在读取系统详情…')}}</TextBlock></p>
                <Button :IsEnabled="!!api?.device&&!detailsLoading" @Click="inspectDetails(current)">{{ t('刷新设备详情') }}</Button>
              </div></Border>
              <Border class="panel"><div class="panel-body"><h2><SecurityIcon name="processor" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('启动和安全处理器') }}</TextBlock></h2>
                <p><TextBlock class="ui-copy" TextWrapping="Wrap">{{flag(hardware?.summary.secureBoot,t('UEFI Secure Boot 已启用。'),t('UEFI Secure Boot 未启用。'),hardware?.summary.secureBoot==='non-efi'?t('当前系统未以 UEFI 模式启动。'):t('无法读取 UEFI 变量。'))}}</TextBlock></p>
                <p><TextBlock class="ui-copy" TextWrapping="Wrap">{{flag(hardware?.setupMode,t('UEFI 处于密钥设置模式。'),t('UEFI 不处于密钥设置模式。'),t('未读取到 UEFI 密钥设置模式。'))}}</TextBlock></p>
                <p v-for="unit in hardware?.tpm||[]" :key="unit.name"><TextBlock class="ui-copy" TextWrapping="Wrap">{{unit.name}} · {{unit.major?t('TPM 主要版本：{0}',unit.major):t('未读取到 TPM 版本。')}}</TextBlock></p>
                <p v-if="hardware&&!hardware.tpm.length"><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('未读取到 TPM 设备信息。') }}</TextBlock></p>
              </div></Border>
              <Border class="panel"><div class="panel-body"><h2><SecurityIcon name="encryption" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('挂载卷和加密') }}</TextBlock></h2>
                <div v-for="vol in hardware?.storage||[]" :key="vol.name" class="threat-row"><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{vol.name}} · {{vol.type}} · {{vol.format||t('未知')}}</TextBlock></p>
                  <p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ vol.crypt?t('检测到 dm-crypt 加密链。'):t('可见设备链未检测到 dm-crypt。') }}</TextBlock></p><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{vol.mounts.join(' · ')}}</TextBlock></p></div>
                <p v-if="hardware&&!hardware.storage.length"><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('未读取到挂载卷信息。') }}</TextBlock></p>
                <Button v-if="hasAction('disks')" :IsEnabled="!opening" @Click="openNative('disks')">{{ t('打开磁盘工具') }}</Button>
              </div></Border>
            </template>
            <template v-else-if="current==='account-data'">
              <Border class="panel"><div class="panel-body"><h2><SecurityIcon name="family" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('本地普通账户') }}</TextBlock></h2>
                <p v-if="!accountData?.available"><TextBlock class="ui-copy" TextWrapping="Wrap">{{ detailsError?t('无法读取本地账户。'):t('没有可显示的本地账户数据。') }}</TextBlock></p>
                <DetailScroll v-else><ul class="profile-list"><li v-for="user in accountData.users" :key="user.uid"><TextBlock class="ui-copy" TextWrapping="Wrap" :IsTextSelectionEnabled="true">{{user.name}} · {{user.admin?t('属于本地管理员组'):t('未检测到本地管理员组成员身份')}}</TextBlock></li></ul></DetailScroll>
                <div class="actions"><Button :IsEnabled="!!api?.accounts&&!detailsLoading" @Click="inspectDetails(current)">{{ t('刷新账户和登录记录') }}</Button>
                <Button v-if="hasAction('accounts')" @Click="openNative('accounts')">{{ t('打开系统用户设置') }}</Button></div>
              </div></Border>
              <Border class="panel"><div class="panel-body"><h2><SecurityIcon name="history" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('当前账户的近期登录') }}</TextBlock></h2>
                <p v-if="!accountData?.recent.length"><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('当前没有可读取的本地登录记录。') }}</TextBlock></p>
                <DetailScroll v-else><ul class="profile-list"><li v-for="(line,i) in accountData.recent" :key="i"><TextBlock class="ui-copy" TextWrapping="Wrap" :IsTextSelectionEnabled="true">{{line}}</TextBlock></li></ul></DetailScroll>
              </div></Border>
            </template>
            <template v-else-if="current==='local-data'">
              <Border class="panel"><div class="panel-body"><h2><SecurityIcon name="report" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('本地安全诊断') }}</TextBlock></h2>
                <p><TextBlock class="ui-copy" TextWrapping="Wrap">{{sys?t('上次检查：{0} · {1}',localTime(sys.checked),sys.distro):t('未读取到安全状态。')}}</TextBlock></p>
                <p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('导出的报告不包含账户名、IP、文件路径或隔离文件。') }}</TextBlock></p>
                <div class="actions"><Button :IsEnabled="!!api&&!loading" @Click="refresh">{{ t('刷新状态') }}</Button>
                  <Button :IsEnabled="!!api?.exportReport&&!workingData" @Click="actOnData('exportReport')">{{ t('保存安全诊断报告') }}</Button></div>
              </div></Border>
              <Border class="panel"><div class="panel-body"><h2><SecurityIcon name="privacy" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('本地记录') }}</TextBlock></h2>
                <p><TextBlock class="ui-copy" TextWrapping="Wrap">{{t('扫描记录：{0} 条；隔离区：{1} 个文件。',number(rows.length),number(protectionState.quarantined.length))}}</TextBlock></p>
                <div class="actions"><Button @Click="go('history')">{{ t('保护历史记录') }}</Button><Button @Click="go('quarantine')">{{ t('威胁与隔离') }}</Button>
                  <Button :IsEnabled="!!api?.clearHistory&&!!rows.length&&!workingData&&!scanning" @Click="actOnData('clearHistory')">{{ t('清除扫描历史') }}</Button></div>
                <InfoBar v-if="dataResult" :IsOpen="true" :IsClosable="false" :Severity="dataResult.outcome==='ok'?'Success':'Informational'" :Message="dataSummary(dataResult)" />
              </div></Border>
            </template>
            <template v-else-if="current==='quarantine'">
              <InfoBar v-if="protectionMessage" :IsOpen="true" :IsClosable="false" :Severity="protectionMessage.ok?'Success':'Warning'" :Message="protectionMessage.text"/>
              <Border class="panel"><div class="panel-body">
               <h2><SecurityIcon name="warning" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('待处理的威胁') }}</TextBlock></h2><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('待处理列表只保留本次打开期间的检测。只有当前账户拥有且在个人目录内的文件可以隔离。') }}</TextBlock></p>
               <p v-if="!protectionState.pending.length"><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('没有待处理的文件。') }}</TextBlock></p>
               <div v-for="item in protectionState.pending" :key="item.id" class="threat-row">
                 <p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ item.file }}</TextBlock></p><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{item.signature}}</TextBlock></p>
                 <Button :IsEnabled="!workingProtection&&!scanning" @Click="protect('isolate',item.id)">{{ t('隔离文件') }}</Button>
               </div>
              </div></Border>
              <Border class="panel"><div class="panel-body">
               <h2><SecurityIcon name="quarantine" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('隔离区') }}</TextBlock></h2><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('隔离文件不会自动删除。恢复不会覆盖原位置的其他文件。') }}</TextBlock></p>
               <p v-if="!protectionState.quarantined.length"><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('隔离区为空。') }}</TextBlock></p>
               <div v-for="item in protectionState.quarantined" :key="item.id" class="threat-row">
                 <p><TextBlock class="ui-copy" TextWrapping="Wrap">{{item.file}}</TextBlock></p><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{item.signature}} · {{localTime(item.when)}}</TextBlock></p>
                 <Button :IsEnabled="!workingProtection" @Click="protect('restore',item.id)">{{ t('恢复文件') }}</Button>
               </div>
              </div></Border>
            </template>
            <template v-else-if="current==='scan-options'">
              <Border class="panel"><div class="panel-body">
                <h2><SecurityIcon name="scan" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('快速扫描范围') }}</TextBlock></h2>
                <div class="preference-options"><CheckBox v-for="item in scopeItems" :key="item.id" :IsChecked="scanDraft.scopes.includes(item.id)" @update:IsChecked="value=>setScope(item.id,value)">{{item.label}}</CheckBox></div>
                <h2><SecurityIcon name="schedule" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('定时扫描') }}</TextBlock></h2>
                <RadioButtons :ItemsSource="cadenceItems" DisplayMemberPath="label" v-model:SelectedIndex="cadenceIndex"/>
                <p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('定时扫描使用你保存的快速扫描范围，只在安全中心运行时执行。') }}</TextBlock></p>
                <p v-if="protectionState.next"><TextBlock class="ui-copy" TextWrapping="Wrap">{{t('下次计划扫描：{0}',localTime(protectionState.next))}}</TextBlock></p>
                <Button :IsEnabled="!!api?.scanPreferences&&!prefsBusy&&!!scanDraft.scopes.length" @Click="saveScanPrefs">{{ t('保存扫描设置') }}</Button>
                <InfoBar v-if="prefsResult" :IsOpen="true" :IsClosable="false" :Severity="prefsResult==='ok'?'Success':'Informational'" :Message="prefsLabels[prefsResult]"/>
              </div></Border>
              <Border class="panel"><div class="panel-body"><h2><SecurityIcon name="scan" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('快速扫描') }}</TextBlock></h2><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('本次快速扫描范围：{0}',currentScanScope) }}</TextBlock></p><Button Style="{StaticResource AccentButtonStyle}" :IsEnabled="!!sys?.antivirus&&!sys?.root&&!scanning" @Click="go('virus');scan('quick')">{{ t('开始快速扫描') }}</Button></div></Border>
              <Border class="panel"><div class="panel-body"><h2><SecurityIcon name="virus" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('完整扫描') }}</TextBlock></h2><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('检查当前账户可读取的系统程序、配置和个人目录。不会提权，不跨挂载点，不扫描系统虚拟文件。') }}</TextBlock></p><Button :IsEnabled="!!sys?.antivirus&&!sys?.root&&!scanning" @Click="go('virus');scan('full')">{{ t('开始完整扫描') }}</Button></div></Border>
              <Border class="panel"><div class="panel-body"><h2><SecurityIcon name="folder" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('自定义扫描') }}</TextBlock></h2><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('选择要扫描的文件夹。') }}</TextBlock></p><Button :IsEnabled="!!sys?.antivirus&&!sys?.root&&!scanning" @Click="go('virus');scan('folder')">{{ t('选择文件夹') }}</Button></div></Border>
              <Border class="panel"><div class="panel-body"><h2><SecurityIcon name="search" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('扫描范围') }}</TextBlock></h2><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('离线扫描和系统级实时拦截不可用。要检查额外挂载的目录，请使用自定义扫描。') }}</TextBlock></p></div></Border>
            </template>
            <template v-else-if="current==='providers'">

              <SecurityCard class="provider-section" :title="t('病毒和威胁防护')" icon="virus"/>
              <Expander class="provider-detail" :Header="t('ClamAV 防病毒')" :IsExpanded="true" :HeaderIcon="securityIconMarkup('virus',18)"><div class="provider-content"><TextBlock class="ui-copy" TextWrapping="Wrap">{{sys?.antivirus?t('检测到 ClamAV，可执行按需扫描。'):t('未检测到 ClamAV')}}</TextBlock><Button @Click="go('virus')">{{t('打开保护页面')}}</Button></div></Expander>
              <SecurityCard class="provider-section" :title="t('防火墙')" icon="network"/>
              <Expander class="provider-detail" :Header="t('Linux 防火墙')" :IsExpanded="true" :HeaderIcon="securityIconMarkup('network',18)"><div class="provider-content"><TextBlock class="ui-copy" TextWrapping="Wrap">{{networkSummary}}</TextBlock><Button @Click="go('network')">{{t('查看防火墙与规则')}}</Button></div></Expander>
              <SecurityCard class="provider-section" :title="t('应用隔离')" icon="appIsolation"/>
              <Expander class="provider-detail" Header="AppArmor" :HeaderIcon="securityIconMarkup('appIsolation',18)"><div class="provider-content"><TextBlock class="ui-copy" TextWrapping="Wrap">{{flag(sys?.apparmor,t('内核已启用 AppArmor。'),t('内核未启用 AppArmor。'))}}</TextBlock><Button @Click="go('app-isolation')">{{t('查看应用隔离')}}</Button></div></Expander>
              <HyperlinkButton Padding="0" :IsEnabled="!!api&&!loading" @Click="refresh();loadManagement();refreshNetwork()">{{t('重新检测提供程序')}}</HyperlinkButton>
            </template>
            <template v-else-if="current==='signature-status'">
              <Border class="panel"><div class="panel-body"><h2><SecurityIcon name="signature" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('ClamAV 病毒库') }}</TextBlock></h2><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('病毒库文件时间：{0}',localTime(sys?.signatureTime)) }}</TextBlock></p><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{flag(sys?.freshclam,t('ClamAV 更新服务正在运行。'),t('ClamAV 更新服务未运行。'),t('无法读取 ClamAV 更新服务状态。'))}}</TextBlock></p><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('由系统的 ClamAV 更新服务下载病毒库。重新检查只读取本机状态，不会下载病毒库。') }}</TextBlock></p><div class="actions"><Button :IsEnabled="!!api&&!loading&&!scanning" @Click="refresh">{{ t('重新检查病毒库状态') }}</Button>
                  <Button v-if="management.canUpdate" :IsEnabled="!updatingSignatures&&!scanning" @Click="updateSignatures">{{ t('立即检查病毒库更新') }}</Button></div>
                <ToggleSwitch v-if="signatureService.state!=='unavailable'" :IsOn="signatureService.state==='enabled'" :IsEnabled="!!api?.signatureServiceChange&&!updatingSignatures&&!scanning" @update:IsOn="setSignatureService" :Header="t('病毒库自动更新')" :OnContent="t('开启')" :OffContent="t('关闭')"/>
                <InfoBar v-if="signatureServiceResult" :IsOpen="true" :IsClosable="false" :Severity="signatureServiceResult==='verified'?'Success':'Informational'"
                   :Message="signatureServiceResult==='verified'?t('已重新核对自动更新服务设置。'):signatureServiceResult==='unverified'?t('系统工具接受了更改，但未能核对服务状态。'):updateSummary[signatureServiceResult]||updateSummary.failed"/>
                <ProgressBar v-if="updatingSignatures" :IsIndeterminate="true" />
                <InfoBar v-if="signatureOutput" :IsOpen="true" :IsClosable="false" :Severity="signatureOutput.outcome==='failed'?'Warning':'Informational'" :Message="updateSummary[signatureOutput.outcome]||updateSummary.failed" />
                <DetailScroll v-if="signatureOutput?.details"><TextBlock class="ui-copy rule-copy" TextWrapping="Wrap" :IsTextSelectionEnabled="true">{{signatureOutput.details}}</TextBlock></DetailScroll></div></Border>
            </template>
            <template v-else-if="current==='network'">

              <SecurityCard :title="t('firewalld 区域')" icon="zones" :description="flag(network?.firewalld,t('firewalld 正在运行。'),t('firewalld 未运行。'))" :state="network?.firewalld==='on'?'ok':undefined" heading-link @activate="go('firewall-details')" />
              <SecurityCard :title="t('UFW 防火墙')" icon="ufw" :description="flag(network?.verified,t('已验证：UFW 当前已启用。'),t('已验证：UFW 当前未启用。'),t('尚未验证运行状态。读取状态可能需要管理员认证。'))" :state="network?.verified==='on'?'ok':undefined" heading-link @activate="go('firewall-details')" />
              <SecurityCard :title="t('内核防火墙')" icon="nft" :description="getNftSummary()" heading-link @activate="go('firewall-details')" />
              <Border class="panel reference-links"><div class="links">
                <HyperlinkButton Padding="0" @Click="go('firewall-details')">{{t('管理允许和阻止规则')}}</HyperlinkButton>
                <HyperlinkButton Padding="0" @Click="go('notification-settings')">{{t('通知设置')}}</HyperlinkButton>
                <HyperlinkButton Padding="0" @Click="go('firewall-details')">{{t('高级设置')}}</HyperlinkButton>
              </div></Border>
            </template>
            <template v-else-if="current==='firewall-details'">
              <Border class="panel"><div class="panel-body">
                <h2><SecurityIcon name="interfaces" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('网络接口') }}</TextBlock></h2>
                <p v-if="!network?.interfaces?.length"><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('未读取到非回环接口。') }}</TextBlock></p>
                <div v-for="iface in network?.interfaces||[]" :key="iface.name" class="threat-row">
                  <p><TextBlock class="ui-copy" TextWrapping="Wrap">{{iface.name}}</TextBlock></p><p v-for="addr in iface.addresses" :key="addr.address"><TextBlock class="ui-copy" TextWrapping="Wrap">{{addr.family}} · {{addr.cidr||addr.address}}</TextBlock></p>
                </div>
                <div class="actions"><Button :IsEnabled="!!api?.network&&!fwBusy" @Click="refreshNetwork">{{ t('刷新网络接口') }}</Button></div>
              </div></Border>
              <Border class="panel"><div class="panel-body">
                <h2><SecurityIcon name="zones" /> <TextBlock class="ui-copy" TextWrapping="Wrap">firewalld</TextBlock></h2>
                <p><TextBlock class="ui-copy" TextWrapping="Wrap">{{flag(network?.firewalld||sys?.fw,t('服务正在运行。此处不评估具体规则。'),t('检测到服务，但当前未运行。'),t('未检测到服务运行，或当前无法读取。'))}}</TextBlock></p>
                <div class="actions">
                  <Button v-if="management.readRules" :IsEnabled="!readingRules" @Click="loadRules(false)">{{ t('读取活动区域规则') }}</Button>
                  <Button v-if="management.readRules" :IsEnabled="!readingRules" @Click="loadRules(true)">{{ t('读取持久区域规则') }}</Button>
                  <Button v-if="hasAction('firewalld')" :IsEnabled="!opening" @Click="openNative('firewalld')">{{ t('管理 firewalld') }}</Button>
                </div>
                <p v-if="rules?.outcome==='unavailable'" role="status"><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('无法读取规则：服务未运行或没有读取权限。') }}</TextBlock></p>
                <p v-else-if="rules?.outcome==='ok'" role="status"><TextBlock class="ui-copy" TextWrapping="Wrap">{{rules.permanent?t('当前显示持久规则。'):t('当前显示运行时规则。')}}</TextBlock></p>
                <p v-if="rules?.outcome==='ok'&&!rules.zones.length"><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('没有找到对应的区域。') }}</TextBlock></p>
                <p v-if="rules?.truncated"><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('仅显示前 24 个区域。') }}</TextBlock></p>
                <Expander v-for="zone in rules?.zones||[]" :key="zone.zone" :Header="zone.zone" :HeaderIcon="securityIconMarkup('zones',18)">
                  <DetailScroll><TextBlock class="ui-copy rule-copy" TextWrapping="Wrap" :IsTextSelectionEnabled="true">{{ zone.details||t('无法读取此区域的规则。') }}</TextBlock></DetailScroll>
                  <div v-if="zone.details&&network?.firewalld==='on'" class="firewall-form">
                    <TextBlock class="ui-copy" TextWrapping="Wrap">{{rules.permanent?t('下面只修改持久配置，不会自动重载防火墙。'):t('下面只修改运行时配置，不会改变开机规则。')}}</TextBlock>
                    <TextBox :Header="t('来源 IP')" v-model:Text="zoneAddress"/><TextBox :Header="t('端口（1–65535）')" v-model:Text="zonePort"/>
                    <RadioButtons :aria-label="t('协议')" :ItemsSource="protocols" DisplayMemberPath="label" v-model:SelectedIndex="zoneProtocol"/>
                    <RadioButtons :aria-label="t('规则动作')" :ItemsSource="ruleActions" DisplayMemberPath="label" v-model:SelectedIndex="firewalldActionType"/>
                    <div class="actions">
                     <Button :IsEnabled="!fwBusy&&!!zoneAddress.trim()&&!!zonePort.trim()" @Click="firewallAction('firewalld-add',zone.zone)">{{ t('添加规则') }}</Button>
                     <Button :IsEnabled="!fwBusy&&!!zoneAddress.trim()&&!!zonePort.trim()" @Click="firewallAction('firewalld-remove',zone.zone)">{{ t('移除匹配规则') }}</Button>
                    </div>
                  </div>
                </Expander>
              </div></Border>
              <Border class="panel"><div class="panel-body">
                <h2><SecurityIcon name="ufw" /> <TextBlock class="ui-copy" TextWrapping="Wrap">UFW</TextBlock></h2>
                <p role="status"><TextBlock class="ui-copy" TextWrapping="Wrap">{{flag(network?.verified,t('已验证：UFW 当前已启用。'),t('已验证：UFW 当前未启用。'),t('尚未验证运行状态。读取状态可能需要管理员认证。'))}}</TextBlock></p>
                <div class="actions">
                  <Button v-if="network?.ufw" :IsEnabled="!fwBusy" @Click="firewallAction('ufw-status')">{{ t('读取状态和规则') }}</Button>
                  <Button v-if="network?.ufw&&network.verified==='off'&&network.firewalld==='off'" :IsEnabled="!fwBusy" @Click="firewallAction('ufw-enable')">{{ t('启用 UFW') }}</Button>
                  <Button v-if="hasAction('gufw')" :IsEnabled="!opening" @Click="openNative('gufw')">{{ t('管理 UFW') }}</Button>
                </div>
                <p v-if="!network?.ufw&&!hasAction('gufw')"><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('未检测到可用的 UFW 管理工具。') }}</TextBlock></p>
                <DetailScroll v-if="fwResult?.id==='ufw-status'&&fwResult.details"><TextBlock class="ui-copy rule-copy" TextWrapping="Wrap" :IsTextSelectionEnabled="true">{{fwResult.details}}</TextBlock></DetailScroll>
                <div v-if="network?.ufw&&network.verified==='on'&&network.firewalld==='off'&&network.logging!==null" class="firewall-form">
                  <TextBlock TextWrapping="Wrap">{{t('当前 UFW 日志级别：{0}',fwLogLevels.find(row=>row.id===network.logging)?.label||t('无法读取'))}}</TextBlock>
                  <ComboBox :Header="t('UFW 日志级别')" :ItemsSource="fwLogLevels" DisplayMemberPath="label" :SelectedIndex="logLevelDraft" @SelectionChanged="selectLogLevel" />
                  <Button :IsEnabled="!fwBusy&&!nftBusy&&!!fwLogLevels[logLevelDraft]&&fwLogLevels[logLevelDraft].id!==network.logging" @Click="firewallAction('ufw-logging')">{{t('应用日志设置')}}</Button>
                </div>
                <Expander v-if="network?.ufw&&network.verified==='on'&&network.firewalld==='off'" :Header="t('按来源 IP 管理入站端口')" :HeaderIcon="securityIconMarkup('networkRules',18)">
                  <div class="firewall-form">
                    <p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('规则只匹配一个明确的来源 IP。保存后核对条目，实际优先级仍取决于现有规则。') }}</TextBlock></p>
                    <TextBox :Header="t('来源 IP')" v-model:Text="sourceAddress" />
                    <TextBox :Header="t('端口（1–65535）')" v-model:Text="sourcePort" />
                    <RadioButtons :aria-label="t('协议')" :ItemsSource="protocols" DisplayMemberPath="label" v-model:SelectedIndex="protocol"/>
                    <RadioButtons :aria-label="t('规则动作')" :ItemsSource="ruleActions" DisplayMemberPath="label" v-model:SelectedIndex="ufwActionType"/>
                    <div class="actions">
                      <Button :IsEnabled="!fwBusy&&!!sourceAddress.trim()&&!!sourcePort.trim()" @Click="firewallAction('ufw-allow')">{{ t('添加规则') }}</Button>
                      <Button :IsEnabled="!fwBusy&&!!sourceAddress.trim()&&!!sourcePort.trim()" @Click="firewallAction('ufw-remove')">{{ t('移除匹配规则') }}</Button>
                    </div>
                  </div>
                </Expander>
              </div></Border>
              <Border class="panel"><div class="panel-body">
                <h2><SecurityIcon name="nft" /> <TextBlock class="ui-copy" TextWrapping="Wrap">nftables</TextBlock></h2>
                <p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('读取内核实际加载的规则；只读，不修改或清空现有规则。') }}</TextBlock></p>
                <Button v-if="network?.nft" :IsEnabled="!fwBusy&&!nftBusy" @Click="readNft">{{ t('读取内核防火墙规则') }}</Button>
                <p v-else><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('本机未安装 nft 命令。') }}</TextBlock></p>
                <TextBlock v-if="nftBusy" role="status" TextWrapping="Wrap">{{t('正在读取内核规则；如弹出认证窗口，请完成管理员认证。')}}</TextBlock>
                <ProgressBar v-if="nftBusy" :IsIndeterminate="true"/>
                <InfoBar v-if="nftResult" :IsOpen="true" :IsClosable="false"
                  :Severity="nftResult.outcome==='ok'?'Success':['canceled','empty'].includes(nftResult.outcome)?'Informational':'Warning'"
                  :Message="nftMessages[nftResult.outcome]||nftMessages.failed"/>
                <DetailScroll v-if="nftResult?.details"><TextBlock class="ui-copy rule-copy" TextWrapping="Wrap" :IsTextSelectionEnabled="true">{{nftResult.details}}</TextBlock></DetailScroll>
                <TextBlock v-if="nftResult?.truncated" TextWrapping="Wrap">{{t('规则列表较长，这里只显示前 32,000 个字符。')}}</TextBlock>
              </div></Border>
              <InfoBar v-if="fwResult" :IsOpen="true" :IsClosable="false" :Severity="['ok','verified'].includes(fwResult.outcome)?'Success':fwResult.outcome==='canceled'?'Informational':'Warning'"
                :Message="fwResult.id==='ufw-logging'&&fwResult.outcome==='verified'?t('已应用并核对 UFW 日志级别。'):fwResult.outcome==='ok'?(['ufw-enable','ufw-allow','ufw-remove'].includes(fwResult.id)?t('系统工具报告操作成功。请重新读取状态和规则核对。'):t('已读取本机规则。')):firewallMessage[fwResult.outcome]||firewallMessage.failed"/>
            </template>
            <template v-else-if="current==='device'">

              <SecurityCard :title="t('内核隔离')" icon="coreIsolation" :state="sys?.apparmor==='on'?'ok':undefined" :description="flag(sys?.apparmor,t('内核报告 AppArmor 已启用；尚未检查各应用的策略。'),t('内核报告 AppArmor 未启用。'))"><HyperlinkButton Padding="0" @Click="go('app-isolation')">{{t('内核隔离详细信息')}}</HyperlinkButton></SecurityCard>
              <SecurityCard :title="t('安全处理器')" icon="processor" :state="sys?.tpm==='present'?'ok':undefined" :description="sys?.tpm==='present'?t('检测到 TPM 设备。'):sys?.tpm==='not-found'?t('未检测到 TPM 设备。'):t('无法读取 TPM 状态。')"><HyperlinkButton Padding="0" @Click="go('hardware-details')">{{t('安全处理器详细信息')}}</HyperlinkButton></SecurityCard>
              <SecurityCard :title="t('安全启动')" icon="secureBoot" :state="sys?.secureBoot==='on'?'ok':undefined" :description="flag(sys?.secureBoot,t('UEFI Secure Boot 已启用。'),t('UEFI Secure Boot 未启用。'),sys?.secureBoot==='non-efi'?t('当前系统未以 UEFI 模式启动。'):t('无法读取 UEFI 变量。'))"><HyperlinkButton Padding="0" @Click="go('hardware-details')">{{t('查看启动详情')}}</HyperlinkButton></SecurityCard>
              <SecurityCard :title="t('数据加密')" icon="encryption" :state="sys?.encryption==='on'?'ok':undefined" :description="flag(sys?.encryption,t('根文件系统位于加密块设备上。'),t('未在根文件系统的可见块设备链检测到 dm-crypt。'),t('无法判断根文件系统的块设备加密状态。'))"><div class="links"><HyperlinkButton Padding="0" v-if="hasAction('disks')" :IsEnabled="!opening" @Click="openNative('disks')">{{t('打开磁盘工具')}}</HyperlinkButton><HyperlinkButton Padding="0" @Click="go('hardware-details')">{{t('查看挂载卷和加密')}}</HyperlinkButton></div></SecurityCard>
              <SecurityCard :title="t('硬件安全性功能')" icon="hardware" :description="(sys?.distro||'Linux')+' · '+(sys?.arch||t('架构未知'))"><HyperlinkButton Padding="0" @Click="go('hardware-details')">{{t('系统信息')}}</HyperlinkButton></SecurityCard>
            </template>
            <template v-else-if="current==='settings'">
              <Border class="panel"><div class="panel-body"><h2><SecurityIcon name="virus" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('安全提供程序') }}</TextBlock></h2><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('查看用于保护设备的应用和服务。') }}</TextBlock></p><HyperlinkButton Padding="0" @Click="go('providers')">{{ t('管理提供程序') }}</HyperlinkButton></div></Border>
              <Border class="panel"><div class="panel-body"><h2><SecurityIcon name="appearance" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('外观') }}</TextBlock></h2><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('按你的习惯切换安全中心的界面主题。') }}</TextBlock></p>
                <RadioButtons class="theme-options" role="radiogroup" :aria-label="t('应用外观')" :ItemsSource="themeOptions" DisplayMemberPath="label" v-model:SelectedIndex="themeIndex" />
              </div></Border>
              <SecurityCard :title="t('通知')" icon="notifications" :description="t('选择安全中心向你发送的通知。')"><HyperlinkButton Padding="0" @Click="go('notification-settings')">{{t('管理通知')}}</HyperlinkButton></SecurityCard>
              <Border class="panel"><div class="panel-body"><h2><SecurityIcon name="privacy" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('诊断与隐私') }}</TextBlock></h2><div class="links"><HyperlinkButton Padding="0" @Click="refresh" :IsEnabled="!!api&&!loading">{{ t('刷新状态') }}</HyperlinkButton><HyperlinkButton Padding="0" @Click="go('local-data')">{{ t('管理本地数据') }}</HyperlinkButton><HyperlinkButton Padding="0" v-if="hasAction('privacy')" :IsEnabled="!opening" @Click="openNative('privacy')">{{ t('打开系统隐私设置') }}</HyperlinkButton><HyperlinkButton Padding="0" @Click="go('history')">{{ t('保护历史记录') }}</HyperlinkButton></div></div></Border>
            </template>
            <template v-else-if="current==='notification-settings'">

              <SecurityCard :title="t('病毒和威胁防护通知')" icon="virus" :description="t('在扫描完成时显示桌面通知；开启后仍受 Linux 系统通知设置控制。')">
                <ToggleSwitch :IsOn="notifications" @update:IsOn="notifications=$event" :Header="t('扫描结果通知')" :OnContent="t('开启')" :OffContent="t('关闭')"/>
                <div class="preference-options notification-choices">
                  <CheckBox v-for="item in scanNotificationItems" :key="item.id" :IsEnabled="notifications" :IsChecked="scanNotificationFilters[item.id]" @update:IsChecked="v=>setScanNotification(item.id,v)">{{item.label}}</CheckBox>
                </div>
                <HyperlinkButton Padding="0" @Click="go('virus-settings')">{{t('病毒和威胁防护设置')}}</HyperlinkButton>
              </SecurityCard>
              <SecurityCard :title="t('账户保护通知')" icon="account" :description="t('账户和锁屏事件由 Linux 桌面处理；本应用不订阅这些事件。')"><HyperlinkButton Padding="0" @Click="go('account-lock')">{{t('自动锁屏设置')}}</HyperlinkButton></SecurityCard>
              <SecurityCard :title="t('防火墙和网络保护通知')" icon="network" :description="t('本应用不发送每次连接拦截的通知。可通过 UFW 日志查看相关事件。')"><HyperlinkButton Padding="0" @Click="go('firewall-details')">{{t('高级防火墙设置')}}</HyperlinkButton></SecurityCard>
            </template>
            <template v-else-if="current==='account'">
              <SecurityCard :title="t('当前账户')" icon="account" :description="t('查看当前 Linux 会话。')"><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{sys?.account||t('无法读取')}}</TextBlock></p><div class="links"><HyperlinkButton Padding="0" v-if="hasAction('accounts')" :IsEnabled="!opening" @Click="openNative('accounts')">{{t('打开系统用户设置')}}</HyperlinkButton><HyperlinkButton Padding="0" @Click="go('account-data')">{{t('查看本地账户')}}</HyperlinkButton></div></SecurityCard>
              <SecurityCard :title="t('登录记录')" icon="history" :description="t('查看系统记录的近期登录。')"><HyperlinkButton Padding="0" @Click="go('account-data')">{{t('查看近期登录')}}</HyperlinkButton></SecurityCard>
              <SecurityCard :title="t('自动锁屏')" icon="screenLock" :description="t('管理闲置时的桌面锁定行为。')"><HyperlinkButton Padding="0" @Click="go('account-lock')">{{t('自动锁屏设置')}}</HyperlinkButton></SecurityCard>
              <SecurityCard :title="t('管理员权限')" icon="admin"><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{sys?sys.root?t('当前使用 root，建议日常使用普通账户。'):t('当前使用普通账户。'):t('未确认账户权限。')}}</TextBlock></p><HyperlinkButton Padding="0" @Click="go('account-data')">{{t('查看账户信息')}}</HyperlinkButton></SecurityCard>
            </template>
            <template v-else-if="current==='account-lock'">
              <AccountLockPanel />
              <SecurityCard v-if="hasAction('accounts')" :title="t('系统用户设置')" icon="account"><HyperlinkButton Padding="0" :IsEnabled="!opening" @Click="openNative('accounts')">{{t('打开系统用户设置')}}</HyperlinkButton></SecurityCard>
            </template>
            <template v-else-if="current==='apps'">
              <SecurityCard :title="t('应用权限')" icon="permission" :description="t('查看软件权限，并限制当前账户的 Flatpak 应用联网。')"><HyperlinkButton Padding="0" @Click="go('app-permissions')">{{t('管理应用权限')}}</HyperlinkButton></SecurityCard>
              <SecurityCard :title="t('浏览器防护')" icon="browser" :description="t('管理浏览器安全设置与下载监测。')"><HyperlinkButton Padding="0" @Click="go('browser-protection')">{{t('浏览器防护设置')}}</HyperlinkButton></SecurityCard>
              <SecurityCard :title="t('应用隔离')" icon="appIsolation" :description="t('查看 Linux AppArmor 策略和当前执行模式。')"><HyperlinkButton Padding="0" @Click="go('app-isolation')">{{t('应用隔离设置')}}</HyperlinkButton></SecurityCard>
            </template>
            <template v-else-if="current==='app-isolation'">
              <Border class="panel"><div class="panel-body">
                <h2><SecurityIcon name="appIsolation" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('应用隔离') }}</TextBlock></h2><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{flag(sys?.apparmor,t('内核已启用 AppArmor。'),t('内核未启用 AppArmor。'))}}</TextBlock></p>
                <div class="actions"><Button v-if="management.appArmor" :IsEnabled="!armorBusy" @Click="readArmor">{{ t('读取已加载的隔离策略') }}</Button>
                  <HyperlinkButton Padding="0" @Click="go('device')">{{ t('查看设备安全性') }}</HyperlinkButton></div>
                <p v-if="armor?.outcome==='unavailable'" role="status"><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('无法读取策略，请检查 AppArmor 和管理员认证。') }}</TextBlock></p>
                <p v-if="armor?.outcome==='canceled'" role="status"><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('已取消，未提交更改。') }}</TextBlock></p>
                <Expander v-if="armor?.outcome==='ok'" :Header="t('已加载策略：{0}',number(armor.total))" :HeaderIcon="securityIconMarkup('appIsolation',18)">
                  <CheckBox v-model:IsChecked="armorEditable">{{t('仅显示可修改的策略（{0}）',number(editableProfiles.length))}}</CheckBox>
                  <TextBlock v-if="!visibleProfiles.length" TextWrapping="Wrap">{{t('没有符合条件的策略。')}}</TextBlock>
                  <DetailScroll v-else><ul class="profile-list"><li v-for="row in visibleProfiles" :key="row.name" class="profile-edit-row">
                    <TextBlock class="ui-copy" TextWrapping="Wrap" :IsTextSelectionEnabled="true">{{ row.name }} · {{profileLabel(row.mode)}}</TextBlock>
                    <Button v-if="row.action&&api?.appArmorChange" :key="row.action" :IsEnabled="!armorBusy" @Click="changeArmor(row)">{{ row.action==='enforce'?t('启用策略强制执行'):t('切换为仅记录') }}</Button>
                    <TextBlock v-else-if="row.reason" class="ui-copy profile-reason" TextWrapping="Wrap">{{ profileReason(row.reason) }}</TextBlock>
                  </li></ul></DetailScroll>
                  <InfoBar v-if="armorResult" :IsOpen="true" :IsClosable="false" :Severity="armorResult.outcome==='verified'?'Success':armorResult.outcome==='canceled'?'Informational':'Warning'"
                    :Message="armorMessage[armorResult.outcome]||armorMessage.failed"/>
                  <DetailScroll v-if="armorResult?.details"><TextBlock class="ui-copy rule-copy" TextWrapping="Wrap" :IsTextSelectionEnabled="true">{{ armorResult.details }}</TextBlock></DetailScroll>
                  <p v-if="armor.total > armor.profiles.length"><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('只显示前 500 条策略。') }}</TextBlock></p>
                </Expander>
              </div></Border>
            </template>
            <template v-else-if="current==='browser-protection'">
              <Border class="panel"><div class="panel-body">
                <h2><SecurityIcon name="browser" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('浏览器防护') }}</TextBlock></h2><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('在浏览器自己的设置中管理安全浏览、下载防护与隐私。本应用不读取浏览历史，也不会代你修改设置。') }}</TextBlock></p>
                <TextBlock TextWrapping="Wrap">{{t('开启下载监测后，本应用会在运行时扫描你指定目录中新完成的浏览器下载；不是浏览器内的安全浏览。')}}</TextBlock>
                <ToggleSwitch :IsEnabled="!!api?.monitor&&(!!sys?.antivirus||protectionState.enabled)&&!workingProtection" :IsOn="protectionState.enabled" @update:IsOn="toggleMonitor" :Header="t('下载监测')" :OnContent="t('开启')" :OffContent="t('关闭')" />
                <TextBlock TextWrapping="Wrap" role="status">{{monitorText[protectionState.state]||monitorText.off}}</TextBlock>
                <div class="actions"><Button v-for="browser in installedBrowsers" :key="browser.id" :IsEnabled="!opening" @Click="openNative(browser.id)">{{ t('打开 {0} 的防护设置',browser.name) }}</Button></div>
                <p v-if="!installedBrowsers.length"><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('未检测到可直接打开防护设置的浏览器。') }}</TextBlock></p>
              </div></Border>
            </template>
            <template v-else-if="current==='app-permissions'">
              <FlatpakControlPanel />
              <Border class="panel"><div class="panel-body">
                <h2><SecurityIcon name="permission" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('应用权限') }}</TextBlock></h2>
                <p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('使用系统权限设置或 Flatseal 管理应用。未安装的管理工具不会显示。') }}</TextBlock></p>
                <div class="actions">
                  <Button v-if="hasAction('apps')" :IsEnabled="!opening" @Click="openNative('apps')">{{ t('打开系统应用权限') }}</Button>
                  <Button v-if="hasAction('flatseal')" :IsEnabled="!opening" @Click="openNative('flatseal')">{{ t('打开 Flatseal') }}</Button>
                </div>
                <p v-if="!hasAction('apps')&&!hasAction('flatseal')"><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('未检测到受支持的应用权限管理工具。') }}</TextBlock></p>
              </div></Border>
            </template>
            <template v-else-if="current==='health'">

              <SecurityCard :title="t('运行状况报告')" icon="report" :description="sys?.checked?t('上次检查：{0}',localTime(sys.checked)):t('正在读取本机安全状态…')">
                <ul class="reference-report"><li v-for="row in healthRows" :key="row.label">
                  <SecurityIcon :name="row.ok?'success':row.icon" :size="16" :class="{'reference-health-ok':row.ok}"/>
                  <div><TextBlock class="ui-copy" TextWrapping="Wrap">{{row.label}}</TextBlock><TextBlock class="ui-copy report-summary" TextWrapping="Wrap">{{row.detail}}</TextBlock></div>
                </li></ul>
                <HyperlinkButton Padding="0" @Click="refresh" :IsEnabled="!!api&&!loading">{{t('刷新状态')}}</HyperlinkButton>
              </SecurityCard>
              <SecurityCard :title="t('维护与恢复')" icon="restore" :description="t('先备份重要文件，再启动系统更新或恢复操作。安全中心不会重装系统。')">
                <div class="links"><HyperlinkButton Padding="0" v-if="hasAction('updates')" :IsEnabled="!opening" @Click="openNative('updates')">{{t('打开系统更新工具')}}</HyperlinkButton><HyperlinkButton Padding="0" @Click="go('backup')">{{t('文件备份与恢复')}}</HyperlinkButton></div>
              </SecurityCard>
            </template>
            <template v-else-if="current==='family'">
              <Border class="panel"><div class="panel-body"><h2><SecurityIcon name="family" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('为家人创建独立账户') }}</TextBlock></h2><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('可通过发行版的用户设置创建普通账户。每个人都有自己的文件和应用偏好。') }}</TextBlock></p><div class="actions paired-actions"><HyperlinkButton Padding="0" @Click="go('account-data')">{{ t('查看本地账户') }}</HyperlinkButton><Button v-if="hasAction('accounts')" :IsEnabled="!opening" @Click="openNative('accounts')">{{ t('打开系统用户设置') }}</Button></div></div></Border>
              <Border class="panel"><div class="panel-body">
                <h2><SecurityIcon name="permission" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('家长控制') }}</TextBlock></h2>
                <p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ hasAction('family') ? t('通过系统家长控制管理家庭成员的应用使用权限。') : t('当前未检测到受支持的家长控制工具。') }}</TextBlock></p>
                <Button v-if="hasAction('family')" :IsEnabled="!opening" @Click="openNative('family')">{{ t('打开系统家长控制') }}</Button>
              </div></Border>
              <Border class="panel"><div class="panel-body"><h2><SecurityIcon name="help" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('家庭安全建议') }}</TextBlock></h2><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('共享设备时，不共享管理员账户或密码。让每位成员使用自己的账户。') }}</TextBlock></p></div></Border>
            </template>
            <template v-else-if="current==='help'">
              <SecurityCard :title="t('病毒库更新')" icon="signature" :description="t('检查 ClamAV 病毒库与更新服务。')"><HyperlinkButton Padding="0" @Click="go('signature-status')">{{t('打开病毒库更新')}}</HyperlinkButton></SecurityCard>
              <SecurityCard :title="t('高级防火墙设置')" icon="networkAdvanced" :description="t('核对 Linux 防火墙状态与实际加载的规则。')"><HyperlinkButton Padding="0" @Click="go('firewall-details')">{{t('查看防火墙与规则')}}</HyperlinkButton></SecurityCard>
              <SecurityCard :title="t('诊断与本地数据')" icon="report" :description="t('查看检测状态，并把报告导出到你选择的位置。')"><HyperlinkButton Padding="0" @Click="go('local-data')">{{t('打开诊断与报告')}}</HyperlinkButton></SecurityCard>
            </template>
            <template v-else-if="current==='history'">
              <div class="reference-history-toolbar"><TextBlock class="ui-copy" TextWrapping="Wrap">{{t('所有最近使用的项目')}}</TextBlock><ComboBox class="history-filter" :aria-label="t('筛选器')" :ItemsSource="historyFilters" DisplayMemberPath="label" :SelectedIndex="historySelection" @SelectionChanged="selectHistory" :Width="156" :ItemContainerStyle="historyItemStyle"/></div>
              <InfoBar v-if="historyThreats&&protectionMessage" :IsOpen="true" :IsClosable="false" :Severity="protectionMessage.ok?'Success':'Warning'" :Message="protectionMessage.text"/>
              <Expander v-for="item in visiblePending" :key="'pending-'+item.id" :Header="t('需要处理的威胁')" :HeaderIcon="securityIconMarkup('warning',18)">
                <div class="panel-body"><TextBlock class="ui-copy" TextWrapping="Wrap">{{ item.file }}</TextBlock><TextBlock class="ui-copy" TextWrapping="Wrap">{{ item.signature }}</TextBlock><Button :IsEnabled="!workingProtection&&!scanning" @Click="protect('isolate',item.id)">{{ t('隔离文件') }}</Button></div>
              </Expander>
              <Expander v-for="item in visibleQuarantine" :key="'isolated-'+item.id" :Header="t('已隔离的威胁')" :HeaderIcon="securityIconMarkup('quarantine',18)">
                <div class="panel-body"><TextBlock class="ui-copy" TextWrapping="Wrap">{{ item.file }}</TextBlock><TextBlock class="ui-copy" TextWrapping="Wrap">{{ item.signature }} · {{ localTime(item.when) }}</TextBlock><Button :IsEnabled="!workingProtection" @Click="protect('restore',item.id)">{{ t('恢复文件') }}</Button></div>
              </Expander>
              <Border v-if="!visibleRows.length&&!historyThreats" class="panel"><div class="panel-body"><h2><SecurityIcon name="history" /> <TextBlock class="ui-copy" TextWrapping="Wrap">{{ t('没有扫描记录') }}</TextBlock></h2><p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ rows.length?t('没有符合筛选条件的扫描记录。'):t('运行一次 ClamAV 扫描后，结果会显示在这里。') }}</TextBlock></p><HyperlinkButton Padding="0" @Click="go('virus')">{{ t('前往病毒和威胁防护') }}</HyperlinkButton></div></Border>
              <Expander v-for="(r,i) in visibleRows" :key="r.when+'-'+i" class="reference-history-row"
                :Header="resultText[r.outcome]||t('扫描结束')" :Description="localTime(r.when)+' · '+scanLabel(r)" :HeaderIcon="securityIconMarkup(r.outcome==='detected'?'danger':r.outcome==='clean'?'success':r.outcome==='incomplete'?'warning':'virus',21)">
                <div class="reference-history-details"><TextBlock class="ui-copy" TextWrapping="Wrap">{{t('文件数：{0} · 检出：{1} · 耗时：{2} 秒',scanCount(r.files),scanCount(r.infected),number(r.seconds))}}</TextBlock><HyperlinkButton Padding="0" v-if="r.outcome==='detected'" @Click="go('quarantine')">{{t('威胁与隔离')}}</HyperlinkButton></div>
              </Expander>
            </template>
          </div>
          <aside class="stack sidebar" :aria-label="t('帮助和隐私')">
            <SecurityCard :title="t('有什么疑问？')" icon="help"><HyperlinkButton Padding="0" @Click="go('help')">{{t('获取帮助')}}</HyperlinkButton></SecurityCard>
            <SecurityCard v-if="providerRail" :title="t('谁在保护我？')" icon="virus"><HyperlinkButton Padding="0" @Click="go('providers')">{{t('管理提供程序')}}</HyperlinkButton></SecurityCard>
            <SecurityCard :title="t('帮助改进 Linux 安全中心')" icon="feedback"><HyperlinkButton Padding="0" @Click="go('local-data')">{{t('打开诊断与报告')}}</HyperlinkButton></SecurityCard>
            <SecurityCard :title="t('更改你的隐私设置')" icon="privacy" :description="t('查看安全中心保存的数据和可用的桌面隐私设置。')"><div class="links"><HyperlinkButton Padding="0" v-if="hasAction('privacy')" :IsEnabled="!opening" @Click="openNative('privacy')">{{t('打开系统隐私设置')}}</HyperlinkButton><HyperlinkButton Padding="0" @Click="go('local-data')">{{t('管理本地数据')}}</HyperlinkButton></div></SecurityCard>
          </aside>
        </div>
        <footer class="status-footer"><TextBlock v-if="loading" class="ui-copy" TextWrapping="Wrap">{{ t('正在读取本机安全状态…') }}</TextBlock><TextBlock v-else-if="sys" class="ui-copy" TextWrapping="Wrap">{{ t('上次检查：{0} · {1}',localTime(sys.checked),sys.distro) }}</TextBlock><HyperlinkButton Padding="0" v-if="api" :IsEnabled="!loading" @Click="refresh">{{ t('刷新状态') }}</HyperlinkButton></footer>
      </div>
      </Transition>
    </main>
    </ScrollViewer>
  </Page>
</NavigationView>
</Window>
</template>




