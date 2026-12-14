<script setup lang="ts">
import { inject, onMounted, ref } from "vue";
import QRCode from "qrcode";
import ModalDialog from "../shared/ModalDialog.vue";
import { copyText } from "../../utils/clipboard";
import { NOTIFY_KEY } from "../../common/types";
const props = defineProps<{ canonical: string; title: string; via?: string }>();
const emit = defineEmits<{ close: [] }>();
const notify = inject(NOTIFY_KEY)!, canvas = ref<HTMLCanvasElement | null>(null);
onMounted(async () => { try { if (canvas.value) await QRCode.toCanvas(canvas.value, props.canonical, { width: 180, margin: 1, errorCorrectionLevel: "M" }); } catch { notify("二维码生成失败，请复制链接分享。"); } });
async function copy() { try { await copyText(props.canonical); notify("已复制到剪贴板"); } catch { notify("复制失败，请选中链接手动复制。"); } }
</script>
<template><ModalDialog title="分享这篇文章" wide @close="emit('close')"><div class="share-dialog"><canvas ref="canvas" aria-label="当前文章链接二维码"></canvas><a class="canonical-text" :href="canonical" data-native>{{ canonical }}</a><p>扫描二维码，或把链接分享给朋友。</p><div class="share-buttons"><a :href="`https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(canonical)}${via ? '&via='+encodeURIComponent(via) : ''}`" target="_blank" rel="noopener noreferrer">Twitter <span>↗</span></a><button type="button" @click="copy">复制链接</button></div></div></ModalDialog></template>
