<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
const from = defineModel<string>('from',{required:true}), to = defineModel<string>('to',{required:true});
const start = ref(''), end = ref(''), open = ref(false), error = ref('');
const trigger = ref<HTMLButtonElement>(), box = ref<HTMLElement>();
function close() { open.value = false; trigger.value?.focus(); }
function outside(e:Event) { if (!box.value?.contains(e.target as Node)) open.value = false; }
onMounted(() => document.addEventListener('pointerdown',outside));
onBeforeUnmount(() => document.removeEventListener('pointerdown',outside));
async function toggle() {
  if (open.value) return close();
  start.value = from.value; end.value = to.value; error.value = ''; open.value = true;
  await nextTick(); box.value?.querySelector('input')?.focus();
}
function apply() {
  if (start.value && end.value && new Date(start.value)>new Date(end.value)) { error.value='起始时间不能晚于结束时间'; return; }
  from.value = start.value; to.value = end.value; close();
}
function format(d:Date) { return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,19); }
function preset(label:string) {
  const a = new Date(), b = new Date(a);
  a.setHours(0,0,0,0); b.setHours(23,59,59,0);
  if (label === '本周') { a.setDate(a.getDate()-(a.getDay()+6)%7); b.setFullYear(a.getFullYear(),a.getMonth(),a.getDate()+6); }
  if (label === '本月') { a.setDate(1); b.setMonth(b.getMonth()+1,0); }
  if (label.endsWith('天') && label !== '今天') a.setDate(a.getDate()-parseInt(label)+1);
  start.value=format(a); end.value=format(b); apply();
}
</script>
<template>
  <div ref="box" class="range-box" @keydown.esc.stop="close">
    <button ref="trigger" type="button" class="btn" :aria-expanded="open" @click="toggle">{{ from || to ? `${from || '-'} ~ ${to || '-'}`.replaceAll('T',' ') : '时间范围' }}</button>
    <div v-if="open" role="dialog" class="range-popup" aria-label="时间范围" @keydown.enter.stop="e=>{if((e.target as HTMLElement).tagName==='INPUT'){ e.preventDefault(); apply(); }}">
      <label>起始时间<input class="form-control" v-model="start" type="datetime-local" step="1"></label>
      <label>结束时间<input class="form-control" v-model="end" type="datetime-local" step="1"></label>
      <p v-if="error" class="admin-error" role="alert">{{ error }}</p>
      <div><button type="button" v-for="name in ['今天','7 天','本周','30 天','本月']" :key="name" class="btn" @click="preset(name)">{{ name }}</button><button type="button" class="btn btn-primary" @click="apply">确认</button></div>
    </div>
  </div>
</template>
<style scoped>
.range-box{position:relative;min-width:0}.range-box>button{width:100%;white-space:normal;overflow-wrap:anywhere;height:auto;min-height:32px}
.range-popup{position:absolute;z-index:30;top:calc(100% + 4px);left:0;display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:12px;width:min(520px,100vw - 100px);border-radius:16px;background:rgb(var(--color-bg-popover));border:1px solid var(--color-border-default);box-shadow:0 5px 20px #0002}
.range-popup label{min-width:0;font-size:12px}.range-popup div,.range-popup p{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:4px}
@media(min-width:640px){.range-box{grid-column:span 2}}
@media(max-width:639px){.range-popup{grid-template-columns:1fr}}
</style>
