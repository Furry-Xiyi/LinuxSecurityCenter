<script setup>
import { computed } from 'vue';
import iconPaths from './icons/security-icons.json';
const props=defineProps({name:String,size:{type:Number,default:20}});
const paths=computed(()=>Object.hasOwn(iconPaths,props.name)?iconPaths[props.name]:[]);
</script>
<template>
  <svg v-if="paths.length" class="security-icon" :data-security-icon="name" :width="size" :height="size" viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="currentColor">
    <path v-for="([data,rule],index) in paths" :key="index" :d="data" :fill-rule="rule"/>
  </svg>
</template>
