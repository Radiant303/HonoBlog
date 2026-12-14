<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
const message = ref("");
let timer: ReturnType<typeof setTimeout> | undefined;
function close() { message.value = ""; if (timer) clearTimeout(timer); }
function notify(event: Event) { message.value = (event as CustomEvent<string>).detail; if (timer) clearTimeout(timer); timer = setTimeout(close, 3000); }
onMounted(() => window.addEventListener("site-notify", notify));
onBeforeUnmount(() => { window.removeEventListener("site-notify", notify); if (timer) clearTimeout(timer); });
</script>
<template><div class="toast-stack" aria-live="polite"><Transition name="toast"><div v-if="message" class="toast" role="status"><span>{{ message }}</span><button type="button" aria-label="关闭提示" @click="close">×</button></div></Transition></div></template>
