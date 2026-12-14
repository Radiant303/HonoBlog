<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
const props = defineProps<{label:string; copyLabel?:string}>();
const emit = defineEmits<{copy:[];delete:[]}>();
const trigger = ref<HTMLButtonElement>(), menu = ref<HTMLDivElement>(), open = ref(false), left = ref(0), top = ref(0);
function close() { if (!open.value) return; open.value = false; trigger.value?.focus({preventScroll:true}); }
function outside(e:Event) { if (!menu.value?.contains(e.target as Node) && !trigger.value?.contains(e.target as Node)) open.value = false; }
async function toggle() {
  if (open.value) return close();
  open.value = true; await nextTick();
  const rect = trigger.value!.getBoundingClientRect(), height = menu.value!.offsetHeight;
  left.value = Math.max(8,Math.min(innerWidth-200,rect.right-192));
  top.value = Math.max(8,Math.min(innerHeight-height-8, rect.bottom+height+12 > innerHeight ? rect.top-height-4 : rect.bottom+4));
  menu.value?.querySelector('button')?.focus({preventScroll:true});
}
onMounted(() => { document.addEventListener('pointerdown',outside); window.addEventListener('resize',close); document.addEventListener('scroll',close,true); });
onBeforeUnmount(() => { document.removeEventListener('pointerdown',outside); window.removeEventListener('resize',close); document.removeEventListener('scroll',close,true); });
</script>
<template>
  <button ref="trigger" class="icon-button" :aria-label="`更多${props.label}操作`" :aria-expanded="open" @click="toggle"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><circle v-for="x in [5,12,19]" :key="x" :cx="x" cy="12" r="2"/></svg></button>
  <Teleport to="body"><div v-if="open" ref="menu" class="operation-menu" role="menu" :style="{left:left+'px',top:top+'px'}" @keydown.esc.stop="close" @keydown.tab="close">
    <button role="menuitem" @click="close();emit('copy')">复制{{ copyLabel || label }}</button>
    <button role="menuitem" @click="close();emit('delete')">删除{{ label }}</button>
  </div></Teleport>
</template>
<style scoped>
.operation-menu{position:fixed;z-index:80;display:grid;width:192px;padding:4px;background:rgb(var(--color-bg-popover));border:1px solid var(--color-border-default);border-radius:16px;box-shadow:0 3px 10px #0002}
.operation-menu button{height:32px;text-align:left;padding-inline:10px;border-radius:12px}.operation-menu button:hover{background:rgb(var(--color-muted))}.operation-menu button:last-child{color:rgb(var(--color-danger))}
</style>
