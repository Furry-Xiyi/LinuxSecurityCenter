<script setup>
import { t } from '../locale.js';
import { nextTick, ref } from 'vue';
import { ContentDialog } from 'winuionweb';
const dialog=ref(null), data=ref({});
async function open(value){
  data.value=value;
  await nextTick();
  return dialog.value.ShowAsync();
}
defineExpose({open});
</script>
<template>
  <ContentDialog ref="dialog" :Title="data.title || ''" :Content="data.text || ''"
    :PrimaryButtonText="data.primary || ''" :SecondaryButtonText="data.secondary || ''"
    :CloseButtonText="data.close || t('关闭')" :DefaultButton="data.primary ? 'Primary' : 'Close'" />
</template>
