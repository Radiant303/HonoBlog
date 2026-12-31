<script setup lang="ts">
import { useMessages } from "../../common/i18n";
import { onMounted, ref } from "vue";
import QRCode from "qrcode";
import ModalDialog from "../shared/ModalDialog.vue";
import { copyText } from "../../utils/clipboard";
import { UI } from "../../common/ui";

const t = useMessages();
const props = defineProps<{ canonical: string; title: string; via?: string }>();
const emit = defineEmits<{ close: [] }>();
const canvas = ref<HTMLCanvasElement | null>(null);
onMounted(async () => { try { if (canvas.value) await QRCode.toCanvas(canvas.value, props.canonical, { width: 180, margin: 1, errorCorrectionLevel: "M" }); } catch { UI.toast(t.value.qrFailed, {type:"error",description:t.value.shareInstead}); } });
async function copy() { try { await copyText(props.canonical); UI.toast(t.value.copiedLink); } catch { UI.toast(t.value.copyLinkFailed, {type:"error",description:t.value.selectLink}); } }
</script>
<template><ModalDialog :title="t.sharePost" wide @close="emit('close')"><div class="share-dialog"><canvas ref="canvas" :aria-label="t.qrCode"></canvas><a class="canonical-text" :href="canonical" data-native>{{ canonical }}</a><p>{{ t.scan }}</p><div class="share-buttons"><a :href="`https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(canonical)}${via ? '&via='+encodeURIComponent(via) : ''}`" target="_blank" rel="noopener noreferrer">Twitter <span>↗</span></a><button type="button" @click="copy">{{ t.copyLink }}</button></div></div></ModalDialog></template>
