<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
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
const range = computed(() => from.value || to.value
  ? [from.value || '-', to.value || '-'].join(' ~ ').replaceAll('T',' ')
  : '时间范围');
const compactRange = computed(() => {
  if (!from.value || !to.value || from.value.slice(0,10) !== to.value.slice(0,10)) return range.value;
  return from.value.slice(5,10).replace('-','/') + ' ' + from.value.slice(11) + '–' + to.value.slice(11);
});
</script>
<template>
  <div ref="box" class="time-range-filter filter-span-2" @keydown.esc.stop="close">
    <button ref="trigger" type="button" class="time-range-trigger" :class="{'is-empty': !from && !to}"
      :aria-label="range" :aria-expanded="open" @click="toggle">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
        <rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4m8-4v4M3 11h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/>
      </svg>
      <span class="time-range-label time-range-label-desktop">{{range}}</span>
      <span class="time-range-label time-range-label-mobile">{{compactRange}}</span>
    </button>
    <div v-if="open" role="dialog" class="popover-menu time-range-menu open" aria-label="时间范围">
      <div class="time-range-fields" @keydown.enter.stop.prevent="apply">
        <label class="time-range-field"><span>起始时间</span><input class="form-control" v-model="start" type="datetime-local" step="1"></label>
        <span class="time-range-separator">~</span>
        <label class="time-range-field"><span>结束时间</span><input class="form-control" v-model="end" type="datetime-local" step="1"></label>
      </div>
      <p v-if="error" class="time-range-error" role="alert">{{ error }}</p>
      <div class="time-range-presets">
        <button type="button" v-for="name in ['今天','7 天','本周','30 天','本月']" :key="name" class="btn time-preset" @click="preset(name)">{{ name }}</button>
      </div>
      <div class="time-range-footer"><button type="button" class="btn btn-primary time-range-apply" @click="apply">确认</button></div>
    </div>
  </div>
</template>
<style scoped>
.time-range-filter { position: relative; }
.time-range-menu { position: absolute; top: calc(100% + 4px); left: 0; overflow-y: auto; }
@media (max-width: 639px) {
  .time-range-menu { left: -12px; width: calc(100% + 24px); }
}
</style>
