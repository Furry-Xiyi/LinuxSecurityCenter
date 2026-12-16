<script setup>
import { ScrollViewer } from 'winuionweb';
</script>
<template>
  <ScrollViewer class="detail-scroll" :MaxHeight="300" Background="Transparent" Padding="0"
    VerticalScrollMode="Auto" VerticalScrollBarVisibility="Auto" HorizontalScrollMode="Disabled"
    HorizontalScrollBarVisibility="Disabled" ZoomMode="Enabled" :MinZoomFactor="1" :MaxZoomFactor="1"
    @touchstart.stop @touchmove.stop @touchend.stop @touchcancel.stop>
    <slot />
  </ScrollViewer>
</template>
