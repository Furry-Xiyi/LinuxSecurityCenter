<script setup>
import { nextTick, onMounted, onUnmounted, ref, computed } from 'vue';
import { Button, CheckBox, ContentDialog, ScrollViewer, TextBlock, TextBox } from 'winuionweb';
import { t } from '../locale.js';
import SecurityIcon from '../SecurityIcon.vue';
const api=window.securityCenter;
const dialog=ref(null), request=ref(null), view=ref(null), busy=ref(false),
  selected=ref([]), filename=ref(''), location=ref(''), error=ref(false);
let off, serial=0, draining=false, mounted=true;
const queue=[];
async function navigate(path){
  const id=request.value?.id, stamp=++serial;
  busy.value=true;error.value=false;
  try{
    const result=await api.dialogList(id,path);
    if(stamp!==serial)return;
    if(!result){error.value=true;return;}
    view.value=result;location.value=result.current;selected.value=[];
  }catch{if(stamp===serial)error.value=true;}
  finally{if(stamp===serial)busy.value=false;}
}
function toggle(name,value){
 selected.value=value?[...new Set([...selected.value,name])]:selected.value.filter(n=>n!==name);
}
const canSubmit=computed(()=>{
 const kind=request.value?.kind;
 if(kind==='confirm')return true;
 if(!view.value||busy.value||error.value)return false;
 if(kind==='files')return selected.value.length>0&&selected.value.length<=100;
 if(kind==='save')return /^[^.\/\\\x00-\x1f][^\/\\\x00-\x1f]*\.json$/i.test(filename.value)&&filename.value.length<=240;
 return true;
});
function payload(){
 const kind=request.value.kind;
 return kind==='confirm'?true:{dir:view.value?.current,names:[...selected.value],name:filename.value};
}
async function show(value){
  request.value=value;view.value=null;selected.value=[];filename.value=value.name||'';error.value=false;
  try{
    await nextTick();
    const task=dialog.value.ShowAsync();
    if(value.kind!=='confirm')void navigate();
    const result=await task;
    if(result!=='Primary'||!canSubmit.value||!await api.dialogAnswer(value.id,payload()))await api.dialogAnswer(value.id,null);
  }catch{await api.dialogAnswer(value.id,null).catch(()=>{});}
  finally{serial++;request.value=null;}
}
// Main can send the next step (for example a confirmation after the picker)
 // before the previous IPC reply reaches this renderer. Queue it instead of
 // treating it as a user cancellation.
async function enqueue(value){
 if(!mounted){void api.dialogAnswer(value.id,null).catch(()=>{});return;}
 queue.push(value);
 if(draining)return;
 draining=true;
 try{while(mounted&&queue.length)await show(queue.shift());}
 finally{draining=false;}
}
onMounted(()=>{off=api?.onDialogRequested?.(enqueue);});
onUnmounted(()=>{
 mounted=false;off?.();
 for(const value of [...(request.value?[request.value]:[]),...queue.splice(0)])
   void api.dialogAnswer(value.id,null).catch(()=>{});
});
</script>
<template>
<ContentDialog ref="dialog" :Title="request?.title||''" :PrimaryButtonText="request?.action||t('选择')"
  :CloseButtonText="t('取消')" DefaultButton="Close" :IsPrimaryButtonEnabled="canSubmit">
  <div v-if="request?.kind==='confirm'" class="lsc-dialog-message">
    <TextBlock TextWrapping="Wrap" style="white-space:pre-line">{{request.message}}</TextBlock>
    <TextBlock v-if="request.detail" TextWrapping="Wrap" style="overflow-wrap:anywhere">{{request.detail}}</TextBlock>
  </div>
  <div v-else-if="request" class="lsc-file-dialog">
    <div class="lsc-picker-path">
      <TextBox :Header="t('文件夹路径')" :Text="location" @update:Text="location=$event" />
      <Button :IsEnabled="!busy&&!!location" @Click="navigate(location)">{{t('前往')}}</Button>
    </div>
    <div v-if="view?.roots?.length>1" class="lsc-picker-roots"><Button v-for="root in view.roots" :key="root" :IsEnabled="!busy" @Click="navigate(root)">{{root}}</Button></div>
    <Button v-if="view?.parent" :IsEnabled="!busy" @Click="navigate(view.parent)">{{t('上一级文件夹')}}</Button>
    <TextBlock v-if="error" role="status" TextWrapping="Wrap">{{t('无法打开该位置。请选择个人文件夹或已挂载的用户磁盘。')}}</TextBlock>
    <TextBlock v-if="view?.more" TextWrapping="Wrap">{{t('这里仅显示前 500 项。你可以输入更具体的文件夹路径。')}}</TextBlock>
    <ScrollViewer Background="Transparent" Padding="0" :MaxHeight="250" HorizontalScrollMode="Disabled" HorizontalScrollBarVisibility="Disabled" VerticalScrollBarVisibility="Auto" ZoomMode="Enabled" :MinZoomFactor="1" :MaxZoomFactor="1">
    <div class="lsc-picker-list" :aria-label="t('文件夹内容')" :aria-busy="busy">
      <template v-for="item in view?.items||[]" :key="item.path">
        <Button v-if="item.dir" :IsEnabled="!busy" HorizontalContentAlignment="Left" @Click="navigate(item.path)"><span class="lsc-picker-entry"><SecurityIcon name="folder" :size="16"/><span class="lsc-picker-label">{{item.name}}</span></span></Button>
        <CheckBox v-else :IsChecked="selected.includes(item.name)" @update:IsChecked="toggle(item.name,$event)">{{item.name}}</CheckBox>
      </template>
    </div>
    </ScrollViewer>
    <TextBox v-if="request.kind==='save'" :Header="t('文件名')" :Text="filename" @update:Text="filename=$event" />
  </div>
</ContentDialog>
</template>
<style>
.lsc-dialog-message,.lsc-file-dialog{display:grid;gap:8px;min-width:0;}
.lsc-picker-path{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:end;}
.lsc-picker-roots{display:flex;gap:4px;flex-wrap:wrap}
.lsc-picker-list{display:grid;gap:3px;min-width:0;}
.lsc-picker-entry{display:flex;align-items:center;gap:8px;min-width:0}
.lsc-picker-label{white-space:normal;overflow-wrap:anywhere}
.lsc-picker-list .win-btn{width:100%;text-align:start;overflow-wrap:anywhere}
</style>
