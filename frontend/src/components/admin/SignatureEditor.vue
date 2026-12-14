<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { Signature, Stroke } from '../../common/types';
import { signaturePaths } from '../../utils/signature';
import AuthorSignature from '../shared/AuthorSignature.vue';

const props = defineProps<{author:string}>();
const value = defineModel<Signature>({required:true});
const drafts: Record<Signature['mode'],Stroke[]> = {auto:[],draw:[],upload:[]};
const stroke = ref(''), error = ref(''), play = ref(0), reading = ref(false);
const previewKey = computed(()=>JSON.stringify([props.author,value.value,play.value]));
let pointer: number | null = null, started = 0;
watch(()=>[props.author,value.value],()=>{ play.value=0; },{deep:true});
function switchMode(mode: Signature['mode']) {
  drafts[value.value.mode]=value.value.paths;
  value.value={mode,paths:drafts[mode]}; error.value='';
}
function point(e:PointerEvent) {
  const svg = e.currentTarget as SVGSVGElement;
  const p = new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
  return `${Math.round(p.x)} ${Math.round(p.y)}`;
}
function down(e:PointerEvent) {
  if(pointer!==null || e.button!==0) return;
  if(value.value.paths.length>=256) {error.value='最多支持 256 笔。';return;}
  (e.currentTarget as Element).setPointerCapture(e.pointerId);
  pointer=e.pointerId; started=e.timeStamp; stroke.value='M'+point(e); error.value='';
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
    else error.value='笔迹过多，请简化签名。';
  }
  stroke.value='';
}
async function upload(e:Event) {
  const input=e.target as HTMLInputElement, file=input.files?.[0];
  if(!file) return;
  error.value=''; reading.value=true; input.value='';
  try {
    if(file.size>131072) throw Error('请上传不超过 128 KB 的 SVG。');
    const paths = signaturePaths(await file.text());
    value.value={mode:'upload',paths};
  } catch(cause) { error.value=(cause as Error).message; }
  finally { reading.value=false; }
}
</script>
<template>
  <div class="signature-editor">
    <div class="modes"><button v-for="(label,mode) in {auto:'自动生成',draw:'手写签名',upload:'上传 SVG'}" :key="mode" type="button" class="btn" :class="{'btn-primary':value.mode===mode}" :aria-pressed="value.mode===mode" :disabled="reading" @click="switchMode(mode)">{{ label }}</button></div>
    <template v-if="value.mode==='draw'">
      <svg viewBox="0 0 500 140" class="pad" role="img" aria-label="手写签名区" @pointerdown="down" @pointermove="move" @pointerup="finish" @lostpointercapture="finish" @pointercancel="finish">
        <path v-for="(line,i) in value.paths" :key="i" :d="line.d" :stroke-width="line.width"/><path v-if="stroke" :d="stroke" stroke-width="3"/>
      </svg>
      <div class="modes"><button type="button" class="btn" :disabled="!value.paths.length" @click="value.paths.pop()">撤销</button><button type="button" class="btn" @click="value.paths=[]">清空</button><span class="form-help">{{ value.paths.length }} / 256 笔</span></div>
    </template>
    <label v-else-if="value.mode==='upload'" class="form-group">纯路径 SVG（最多 128 KB）<input type="file" accept=".svg,image/svg+xml" :disabled="reading" @change="upload"></label>
    <div v-if="value.mode==='auto' || value.paths.length" class="modes sample">
      <AuthorSignature :key="previewKey" :signature="value" :name="author" preview :play="play>0"/>
      <button type="button" class="btn" @click="play++">播放动画</button>
    </div>
    <span v-else class="form-help">请先提供签名笔迹。</span>
    <span v-if="error" role="alert" class="settings-message error">{{error}}</span>
  </div>
</template>
<style scoped>
.signature-editor{display:grid;gap:12px;min-width:0}.modes{display:flex;align-items:center;flex-wrap:wrap;gap:8px}.sample{justify-content:space-between;min-height:60px}.pad{width:100%;max-width:640px;background:rgb(var(--color-accent)/.04);stroke:currentColor;stroke-linejoin:round;stroke-linecap:round;fill:none;border:1px dashed var(--color-border-default);border-radius:10px;touch-action:none;cursor:crosshair}input{max-width:100%}
</style>
