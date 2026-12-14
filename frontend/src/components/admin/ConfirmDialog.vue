<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from "vue";
const props = defineProps<{ title: string; text: string; busy?: boolean }>();
const emit = defineEmits<{ confirm: []; cancel: [] }>();
const cancelButton = ref<HTMLButtonElement>();
function keydown(event: KeyboardEvent) { if (event.key === "Escape" && !props.busy) emit("cancel"); }
onMounted(async () => { document.addEventListener("keydown", keydown); await nextTick(); cancelButton.value?.focus(); });
onBeforeUnmount(() => document.removeEventListener("keydown", keydown));
</script>
<template><div class="admin-modal-root open"><div class="admin-modal-overlay" @click="!busy && emit('cancel')" /><section class="admin-modal-content" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-text"><div class="admin-modal-head"><h2 id="confirm-title">{{ title }}</h2></div><div class="admin-modal-body"><div class="confirm-icon"><i class="iconfont icon-alert" /></div><p id="confirm-text" class="confirm-text">{{ text }}</p></div><div class="admin-modal-footer"><button ref="cancelButton" class="btn" type="button" :disabled="busy" @click="emit('cancel')">取消</button><button class="btn btn-danger" type="button" :disabled="busy" @click="emit('confirm')">{{ busy ? '正在删除…' : '确认删除' }}</button></div></section></div></template>
