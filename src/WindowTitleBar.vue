<script setup>
import { TitleBar } from 'winuionweb';
import { t } from './locale.js';
import icon from '../assets/shield.png';
</script>

<template>
  <div class="lsc-title-region">
    <div class="lsc-title-safe">
      <img class="lsc-title-icon" :src="icon" alt="" aria-hidden="true" draggable="false">
      <TitleBar class="lsc-titlebar" :Title="t('Linux 安全中心')" :IsCaptionButtonsVisible="false" />
    </div>
  </div>
</template>

<style>
.lsc-title-region{width:100%;z-index:2}
.lsc-title-safe{
  box-sizing:border-box;display:flex;align-items:center;gap:4px;
  margin-left:env(titlebar-area-x,0px);width:env(titlebar-area-width,100%);
  min-height:env(titlebar-area-height,32px);padding-inline:8px 0;
  app-region:drag;-webkit-app-region:drag
}
.lsc-title-icon{width:20px;height:20px;object-fit:contain;flex:none;pointer-events:none}
.lsc-titlebar{flex:1 1 auto;min-width:0;app-region:drag;-webkit-app-region:drag}
</style>
