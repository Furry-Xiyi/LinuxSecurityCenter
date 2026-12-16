<script setup>
import {onMounted,ref} from 'vue';
import {Border,Button,TextBlock} from 'winuionweb';
import {locale} from './locale.js';
import SecurityIcon from './SecurityIcon.vue';
const tr=(zh,en)=>locale==='zh-CN'?zh:en;
const state=ref(null),busy=ref(false),message=ref('');
const delays=[0,30,60,120,300];
const about=delay=>delay===0?tr('立即','Immediately'):locale==='zh-CN'?delay+' 秒':delay+' s';
onMounted(async()=>{try{state.value=await window.securityCenter?.accountLock?.()}catch{}});
async function change(d){
 if(busy.value)return;
 busy.value=true;message.value='';
 try{
   const r=await window.securityCenter.accountLockChange(d);
   if(r.state)state.value=r.state;
   message.value=r.outcome==='ok'?tr('已保存并核对实际设置。','Saved and verified.'):tr('未能更改设置。','Could not change this setting.');
 }catch{message.value=tr('未能更改设置。','Could not change this setting.');}
 finally{busy.value=false}
}
</script>
<template>
 <Border v-if="state?.supported" class="panel">
  <div class="panel-body">
   <h2><SecurityIcon name="screenLock" /> <TextBlock class="ui-copy">{{ tr('自动锁屏','Automatic screen lock') }}</TextBlock></h2>
   <p><TextBlock class="ui-copy" TextWrapping="Wrap">{{ tr('屏幕变黑后锁定当前桌面会话。此处不更改何时关闭屏幕。','Lock the current desktop session after the screen blanks. This does not change when the screen blanks.') }}</TextBlock></p>
   <p><TextBlock class="ui-copy">{{ state.enabled ? tr('当前延迟：','Current delay: ') + about(state.delay) : tr('未启用','Not enabled') }}</TextBlock></p>
   <p v-if="state.screenBlanking===false"><TextBlock class="ui-copy" TextWrapping="Wrap">{{ tr('系统未开启自动息屏，因此闲置时不会自动锁定。','Automatic screen blanking is off, so an idle session will not lock automatically.') }}</TextBlock></p>
   <div class="actions paired-actions">
    <Button v-if="!state.enabled && state.enabledWritable" :IsEnabled="!busy" @Click="change({enable:true})">{{ tr('启用自动锁屏','Enable automatic screen lock') }}</Button>
    <template v-if="state.enabled && state.delayWritable">
     <Button v-for="delay in delays" :key="delay" :IsEnabled="!busy && state.delay!==delay" @Click="change({delay})">{{ about(delay) }}</Button>
    </template>
   </div>
   <p v-if="!state.enabledWritable && !state.delayWritable"><TextBlock class="ui-copy">{{ tr('此项由系统策略管理。','Managed by system policy.') }}</TextBlock></p>
   <p v-if="message" role="status"><TextBlock class="ui-copy">{{ message }}</TextBlock></p>
  </div>
 </Border>
</template>
