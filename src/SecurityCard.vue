<script setup>
import { Border, TextBlock, HyperlinkButton } from 'winuionweb';
import SecurityIcon from './SecurityIcon.vue';
const props=defineProps({ title:String, description:String, icon:String, state:String, headingLink:Boolean });
const emit=defineEmits(['activate']);
</script>
<template>
  <Border class="panel reference-card">
    <div class="panel-body">
      <h2 class="reference-card-title">
        <span v-if="props.icon" class="reference-card-icon" aria-hidden="true">
          <SecurityIcon :name="props.icon" />
          <span v-if="props.state==='ok'" class="reference-status-dot"><SecurityIcon name="check" :size="9"/></span>
        </span>
        <HyperlinkButton v-if="props.headingLink" Padding="0" @Click="emit('activate')">{{ props.title }}</HyperlinkButton>
        <TextBlock v-else class="ui-copy" TextWrapping="Wrap">{{ props.title }}</TextBlock>
      </h2>
      <p v-if="props.description"><TextBlock class="ui-copy" TextWrapping="Wrap">{{ props.description }}</TextBlock></p>
      <slot />
    </div>
  </Border>
</template>
