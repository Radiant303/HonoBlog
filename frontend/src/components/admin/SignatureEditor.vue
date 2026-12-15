<script setup lang="ts">
import { UI, toastError } from "../../common/ui";
import { computed, ref, watch } from 'vue';
import type { Signature, Stroke } from '../../common/types';
import { signaturePaths } from '../../utils/signature';
import AuthorSignature from '../shared/AuthorSignature.vue';

const props = defineProps<{author:string}>();
const value = defineModel<Signature>({required:true});
const drafts: Record<Signature['mode'],Stroke[]> = {auto:[],draw:[],upload:[]};
const stroke = ref(''), play = ref(0), reading = ref(false);
const chooser = ref<HTMLInputElement>(), fileName = ref('');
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
  if(value.value.paths.length>=256) {UI.toast('签名笔数已达上限',{type:'warning', description:'最多支持 256 笔'});return;}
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
    else UI.toast('签名内容过长',{type:'warning',description:'请简化签名'});
  }
  stroke.value='';
}
async function upload(e:Event) {
  const input=e.target as HTMLInputElement, file=input.files?.[0];
  if(!file) return;
  reading.value=true; input.value='';
  try {
    if (file.size > 128 * 1024) {
      UI.toast('签名文件过大', { type: 'warning', description: '请选择 128 KB 以内的 SVG' });
      return;
    }
    const paths = signaturePaths(await file.text());
    fileName.value = file.name;
    value.value={mode:'upload',paths};
    UI.toast('签名已导入',{description:file.name});
  } catch(cause) { toastError('签名导入失败', cause); }
  finally { reading.value=false; }
}
</script>
<template>
  <div class="signature-editor">
    <div class="signature-modes"><button v-for="(label,mode) in {auto:'自动生成',draw:'手写签名',upload:'上传 SVG'}" :key="mode" type="button" :aria-pressed="value.mode===mode" :disabled="reading" @click="switchMode(mode)">{{ label }}</button></div>
    <template v-if="value.mode==='draw'">
      <svg viewBox="0 0 500 140" id="signature-board" role="img" aria-label="手写签名区" @pointerdown="down" @pointermove="move" @pointerup="finish" @lostpointercapture="finish" @pointercancel="finish">
        <path v-for="(line,i) in value.paths" :key="i" :d="line.d" :stroke-width="line.width"/><path v-if="stroke" :d="stroke" stroke-width="3"/>
      </svg>
      <div class="signature-actions"><button type="button" class="btn" :disabled="!value.paths.length" @click="value.paths.pop()">撤销</button><button type="button" class="btn" @click="value.paths=[]">清空</button><span class="form-help">{{ value.paths.length }} / 256 笔</span></div>
    </template>
    <div v-else-if="value.mode==='upload'" class="signature-upload">
      <input ref="chooser" type="file" hidden accept=".svg,image/svg+xml" :disabled="reading" @change="upload">
      <button type="button" class="btn" aria-describedby="signature-file" :disabled="reading" @click="chooser?.click()">
        <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
          <path d="M12 16V3m-5 5 5-5 5 5M3 15v3a3 3 0 0 0 3 3h12a3 3 0 0 0 3-3v-3"/>
        </svg>
        {{ reading ? '正在导入…' : value.paths.length ? '更换文件' : '选择文件' }}
      </button>
      <span id="signature-file" :title="fileName || undefined">{{ fileName || (value.paths.length ? '已导入 SVG 签名' : '纯路径 SVG，最大 128 KB') }}</span>
    </div>
    <div class="signature-preview-bar">
      <span>签名预览</span>
      <button v-if="value.mode==='auto' || value.paths.length" type="button" @click="play++">播放动画</button>
    </div>
    <div id="signature-preview" data-placeholder="请先提供签名笔迹。">
      <AuthorSignature v-if="value.mode==='auto' || value.paths.length" :key="previewKey" :signature="value" :name="author" preview :play="play>0"/>
    </div>
  </div>
</template>
<style scoped>
#signature-board { stroke: currentColor; stroke-linejoin: round; stroke-linecap: round; fill: none; }
.signature-editor { margin-top: 8px; min-width: 0; }
.signature-modes { flex-wrap: wrap; }
.signature-upload {
  display: flex;
  gap: 8px 12px;
  align-items: center;
  flex-wrap: wrap;
  min-width: 0;
  margin-top: 14px;
}
.signature-upload .btn { flex: none; height: 32px; min-height: 32px; gap: 6px; padding-inline: 12px; }
.signature-upload svg { width: 16px; height: 16px; }
.signature-upload span {
  min-width: 0;
  flex: 1 1 150px;
  font-size: 13px;
  color: rgb(var(--color-text-secondary));
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
@media (prefers-reduced-motion: reduce) {
  .signature-preview-bar button { display: none; }
}
</style>
