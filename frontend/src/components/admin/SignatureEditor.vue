<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
import { UI, toastError } from "../../common/ui";
import { computed, ref, watch } from 'vue';
import type { Signature, Stroke } from '../../common/types';
import { signaturePaths } from '../../utils/signature';
import AuthorSignature from '../shared/AuthorSignature.vue';
import AdminFilePicker from './AdminFilePicker.vue';

const props = defineProps<{author:string}>();
const value = defineModel<Signature>({required:true});
const drafts: Record<Signature['mode'],Stroke[]> = {auto:[],draw:[],upload:[]};
const stroke = ref(''), play = ref(0), reading = ref(false);
const fileName = ref('');
const previewKey = computed(()=>JSON.stringify([props.author,value.value,play.value]));
let pointer: number | null = null, started = 0;
watch(()=>[props.author,value.value],()=>{ play.value=0; },{deep:true});
function switchMode(mode: Signature['mode']) {
  drafts[value.value.mode]=value.value.paths;
  value.value={mode,paths:drafts[mode]};
}
function point(e:PointerEvent) {
  const svg = e.currentTarget as SVGSVGElement;
  const p = new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
  return `${Math.round(p.x)} ${Math.round(p.y)}`;
}
function down(e:PointerEvent) {
  if(pointer!==null || e.button!==0) return;
  if(value.value.paths.length>=256) {UI.toast(t.value.maxStrokes,{type:'warning', description:t.value.strokeLimit});return;}
  (e.currentTarget as Element).setPointerCapture(e.pointerId);
  pointer=e.pointerId; started=e.timeStamp; stroke.value='M'+point(e);
}
function move(e:PointerEvent) {
  if(pointer===e.pointerId && stroke.value.length<131072) stroke.value+='L'+point(e);
}
function finish(e:PointerEvent) {
  if(pointer!==e.pointerId) return;
  pointer=null;
  if(e.type==='pointerup') {
    const path = {d:stroke.value+'L'+point(e),width:3,filled:false,duration:Math.min(600000,Math.max(1,Math.round(e.timeStamp-started)))};
    if(JSON.stringify([...value.value.paths,path]).length<=131072) value.value.paths.push(path);
    else UI.toast(t.value.longSignature,{type:'warning',description:t.value.simplify});
  }
  stroke.value='';
}
async function upload(file: File) {
  reading.value=true;
  try {
    if (file.size > 128 * 1024) {
      UI.toast(t.value.largeSignature, { type: 'warning', description: t.value.selectSvg });
      return;
    }
    const paths = signaturePaths(await file.text());
    fileName.value = file.name;
    value.value={mode:'upload',paths};
    UI.toast(t.value.signatureImported,{description:file.name});
  } catch(cause) { toastError(t.value.signatureFailed, cause); }
  finally { reading.value=false; }
}
</script>
<template>
  <div class="signature-editor">
    <div class="signature-modes"><button v-for="(label,mode) in {auto:t.auto,draw:t.draw,upload:t.upload}" :key="mode" type="button" :aria-pressed="value.mode===mode" :disabled="reading" @click="switchMode(mode)">{{ label }}</button></div>
    <template v-if="value.mode==='draw'">
      <svg viewBox="0 0 500 140" id="signature-board" role="img" :aria-label="t.canvas" @pointerdown="down" @pointermove="move" @pointerup="finish" @lostpointercapture="finish" @pointercancel="finish">
        <path v-for="(line,i) in value.paths" :key="i" :d="line.d" :stroke-width="line.width"/><path v-if="stroke" :d="stroke" stroke-width="3"/>
      </svg>
      <div class="signature-actions"><button type="button" class="btn" :disabled="!value.paths.length" @click="value.paths.pop()">{{ t.undo }}</button><button type="button" class="btn" @click="value.paths=[]">{{ t.clear }}</button><span class="form-help">{{ value.paths.length }} {{ t.strokes }}</span></div>
    </template>
    <AdminFilePicker v-else-if="value.mode==='upload'" class="signature-upload" accept=".svg,image/svg+xml"
      :disabled="reading" :busy-label="reading ? t.importing : undefined" :hint="t.svgHint"
      :file-name="fileName || (value.paths.length ? t.svgImported : '')" @select="upload" />
    <div class="signature-preview-bar">
      <span>{{ t.signaturePreview }}</span>
      <button v-if="value.mode==='auto' || value.paths.length" type="button" @click="play++">{{ t.play }}</button>
    </div>
    <div id="signature-preview" :data-placeholder="t.drawFirst">
      <AuthorSignature v-if="value.mode==='auto' || value.paths.length" :key="previewKey" :signature="value" :name="author" preview :play="play>0"/>
    </div>
  </div>
</template>
<style scoped>
#signature-board { stroke: currentColor; stroke-linejoin: round; stroke-linecap: round; fill: none; }
.signature-editor { margin-top: 8px; min-width: 0; }
.signature-modes { flex-wrap: wrap; }
.signature-upload { margin-top: 14px; }
@media (prefers-reduced-motion: reduce) {
  .signature-preview-bar button { display: none; }
}
</style>
