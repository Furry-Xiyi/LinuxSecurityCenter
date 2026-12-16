<script setup>
import {onMounted,ref} from 'vue';
import {Border,Button,Expander,TextBlock} from 'winuionweb';
import {locale} from './locale.js';
import SecurityIcon from './SecurityIcon.vue';
const api=window.securityCenter, state=ref(null), busy=ref(false), message=ref('');
const tr=(a,b)=>locale==='zh-CN'?a:b;
onMounted(async()=>{try{state.value=await api?.flatpakControl?.();}catch{}});
async function restrict(id){
 if(busy.value)return;
 busy.value=true;message.value='';
 try{
  const result=await api.flatpakRestrict(id);
  if(result.state)state.value=result.state;
  if(result.outcome!=='canceled')message.value=result.outcome==='ok'?tr('已写入并确认限制。请退出并重新打开目标应用。','Restriction saved and verified. Close and reopen the target app.'):tr('未能写入限制。','The restriction could not be saved.');
 }catch{message.value=tr('未能写入限制。','The restriction could not be saved.');}
 finally{busy.value=false;}
}
</script>
<template>
 <Border v-if="state?.supported&&state.apps.length" class="panel"><div class="panel-body">
  <h2><SecurityIcon name="permission" /> <TextBlock>{{tr('Flatpak 应用联网限制','Flatpak network restrictions')}}</TextBlock></h2>
  <TextBlock TextWrapping="Wrap">{{tr('可限制本账户的 Flatpak 应用（包括浏览器）联网。只修改目标应用的网络覆盖，不修改其他权限。已有应用需重启；可在 Flatseal 中管理此覆盖。','Restrict network access for Flatpak apps, including browsers, for this account. Only the selected app’s network override is changed. Restart it afterward; manage the override in Flatseal.')}}</TextBlock>
  <p v-if="message" role="status"><TextBlock TextWrapping="Wrap">{{message}}</TextBlock></p>
  <Expander v-for="row in state.apps" :key="row.id" :Header="row.id">
   <div class="panel-body"><TextBlock TextWrapping="Wrap">{{row.access==='restricted'?tr('当前用户已设置禁止联网','Blocked by a user override'):row.access==='unknown'?tr('无法读取用户覆盖','User override unavailable'):tr('当前用户未设置禁止联网','No user network block')}}</TextBlock>
    <Button v-if="['shared','unspecified'].includes(row.access)" :IsEnabled="!busy" @Click="restrict(row.id)">{{tr('禁止联网','Block network access')}}</Button>
   </div>
  </Expander>
 </div></Border>
</template>
