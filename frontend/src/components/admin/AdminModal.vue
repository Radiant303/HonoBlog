<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
import { inject, onMounted, onBeforeUnmount, ref, type Ref } from 'vue';
const props = defineProps<{title:string; busy?:boolean; alert?:boolean}>();
const emit = defineEmits<{ close:[] }>();
const dialog = ref<HTMLDialogElement>();
const activeDialog = inject<Ref<HTMLDialogElement | undefined> | null>('admin-dialog', null);
let previous: HTMLElement | null, overflow: string;
onMounted(() => {
  previous = document.activeElement as HTMLElement;
  overflow = document.body.style.overflow; document.body.style.overflow = 'hidden';
  dialog.value?.showModal();
  if (activeDialog) activeDialog.value = dialog.value;
});
onBeforeUnmount(() => {
  if (activeDialog && activeDialog.value === dialog.value) activeDialog.value = undefined;
  dialog.value?.close();
  document.body.style.overflow = overflow;
  previous?.focus();
});
function close() { if (!props.busy) emit('close'); }
</script>
<template>
  <dialog ref="dialog" class="operation-dialog" :role="alert?'alertdialog':'dialog'" :aria-label="title" @cancel.prevent="close" @click.self="close">
    <section class="operation-dialog-panel">
      <header class="admin-modal-head"><h2>{{title}}</h2><button class="icon-button" type="button" :disabled="busy" :aria-label="t.close" @click="close"><i class="iconfont icon-close" aria-hidden="true"/></button></header>
      <div class="admin-modal-body"><slot /></div><footer v-if="$slots.footer" class="admin-modal-footer"><slot name="footer" /></footer>
    </section>
  </dialog>
</template>
<style>
.operation-dialog{margin:auto;padding:0;border:0;width:min(480px,calc(100vw - 24px));max-width:none;max-height:none;background:transparent;color:inherit;overflow:visible}
.operation-dialog-panel{border:1px solid var(--color-border-default);max-height:calc(100dvh - 24px);background:rgb(var(--color-bg-popover));border-radius:22.4px;box-shadow:0 18px 60px #0002;overflow:auto;overscroll-behavior:contain}
.operation-dialog::backdrop{background:#0001;backdrop-filter:blur(4px)}
.operation-dialog .admin-modal-head{display:flex;align-items:center;justify-content:space-between;min-height:56px;padding:10px 20px}
.operation-dialog .admin-modal-head h2{font-size:16px;font-weight:500;margin:0}
.operation-dialog .admin-modal-body{padding:18px 20px;overflow-wrap:anywhere}
.operation-dialog .admin-modal-footer{display:flex;justify-content:flex-end;gap:8px;padding:12px 20px;background:rgb(var(--color-muted)/.6);border-top:1px solid var(--color-border-default)}
.operation-dialog .admin-modal-footer .btn{min-height:36px}
.operation-dialog.content-form .admin-modal-body { padding-block: 20px; }
@media(max-width:639px){.operation-dialog .admin-modal-body{padding:16px}.operation-dialog .admin-modal-footer{flex-direction:column}.operation-dialog .admin-modal-footer .btn{height:40px}}
/* 轻提示也挂在 `dialog` 元素下，只缩放面板，让提示始终相对视口定位。 */
@media(prefers-reduced-motion:no-preference){
  .operation-dialog[open] > .operation-dialog-panel { animation: enter-dialog .1s ease-out; }
  @keyframes enter-dialog { from { opacity: 0; transform: scale(.95); } }
}
</style>
