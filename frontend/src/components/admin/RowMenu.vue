<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import TableActionIcon from './TableActionIcon.vue';
const props = defineProps<{label:string; copyLabel?:string; disabled?:boolean}>();
const emit = defineEmits<{copy:[];delete:[]}>();
const trigger = ref<HTMLButtonElement>(), menu = ref<HTMLDivElement>(), open = ref(false), left = ref(0), top = ref(0);
function close() { if (!open.value) return; open.value = false; trigger.value?.focus({preventScroll:true}); }
function move(event: KeyboardEvent) {
  if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const items = [...menu.value!.querySelectorAll('button')];
  const current = items.indexOf(document.activeElement as HTMLButtonElement);
  const index = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
    : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
  items[index]?.focus({ preventScroll: true });
}
function outside(e:Event) { if (!menu.value?.contains(e.target as Node) && !trigger.value?.contains(e.target as Node)) open.value = false; }
watch(() => props.disabled, disabled => { if (disabled) open.value = false; });
async function toggle() {
  if (props.disabled) return;
  if (open.value) return close();
  open.value = true; await nextTick();
  if (!open.value || !trigger.value || !menu.value) return;
  const rect = trigger.value.getBoundingClientRect(), height = menu.value.offsetHeight;
  left.value = Math.max(8,Math.min(innerWidth-200,rect.right-192));
  top.value = Math.max(8,Math.min(innerHeight-height-8, rect.bottom+height+12 > innerHeight ? rect.top-height-4 : rect.bottom+4));
  menu.value?.querySelector('button')?.focus({preventScroll:true});
}
onMounted(() => { document.addEventListener('pointerdown',outside); window.addEventListener('resize',close); document.addEventListener('scroll',close,true); });
onBeforeUnmount(() => { document.removeEventListener('pointerdown',outside); window.removeEventListener('resize',close); document.removeEventListener('scroll',close,true); });
</script>
<template>
  <button ref="trigger" class="icon-button" :disabled="disabled" aria-haspopup="menu" :aria-label="t.moreActions(props.label)" :aria-expanded="open" @click="toggle"><TableActionIcon name="more" /></button>
  <Teleport to="body"><div v-if="open" ref="menu" class="popover-menu operation-menu open" role="menu" @keydown="move" :style="{left:left+'px',top:top+'px'}" @keydown.esc.stop="close" @keydown.tab="close">
    <button role="menuitem" @click="close();emit('copy')">
      {{ t.copy }}{{ copyLabel || label }}
      <TableActionIcon name="copy" />
    </button>
    <div class="separator" role="separator"/>
    <button role="menuitem" @click="close();emit('delete')">
      {{ t.deleteItem(label) }}
      <TableActionIcon name="delete" />
    </button>
  </div></Teleport>
</template>
<style scoped>
.operation-menu { position: fixed; width: 192px; padding: 4px; }
.operation-menu button { justify-content: space-between; min-height: 28px; line-height: 20px; }
.operation-menu button:is(:hover,:focus-visible) { background: rgb(var(--color-accent) / .12); outline: none; }
.separator { height: 1px; margin: 4px -4px; background: var(--color-border-default); }
.operation-menu button:last-child { color: rgb(var(--color-danger)); }
.operation-menu button:last-child:is(:hover,:focus-visible) { background: rgb(var(--color-danger) / .1); }
</style>
