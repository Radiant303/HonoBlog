<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { usePopup } from './usePopup';
const props = defineProps<{ single?: boolean; label?: string; id?: string }>();
const from = defineModel<string>('from',{required:true}), to = defineModel<string>('to',{default:''});
const start = ref(''), end = ref(''), error = ref('');
const { trigger, popup, open, position, show, close } = usePopup();
async function toggle() {
  if (open.value) return close(true);
  const width = Math.min(props.single ? 320 : 520, window.innerWidth - 32);
  show(width, props.single ? 200 : width < 480 ? 300 : 202, 16);
  start.value = from.value; end.value = to.value; error.value = '';
  await nextTick(); popup.value?.querySelector("input")?.focus({preventScroll:true});
}
function apply() {
  if (props.single && (!start.value || !Number.isFinite(+new Date(start.value)))) { error.value="请选择有效的日期和时间"; return; }
  if (!props.single && start.value && end.value && new Date(start.value)>new Date(end.value)) { error.value="起始时间不能晚于结束时间"; return; }
  from.value = start.value;
  if (!props.single) to.value = end.value;
  close(true);
}
function format(d:Date) { return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,19); }
function preset(label:string) {
  const a = new Date(), b = new Date(a);
  a.setHours(0,0,0,0); b.setHours(23,59,59,0);
  if (props.single) { start.value = format(label === '现在' ? new Date() : a); apply(); return; }
  if (label === '本周') { a.setDate(a.getDate()-(a.getDay()+6)%7); b.setFullYear(a.getFullYear(),a.getMonth(),a.getDate()+6); }
  if (label === '本月') { a.setDate(1); b.setMonth(b.getMonth()+1,0); }
  if (label.endsWith('天') && label !== '今天') a.setDate(a.getDate()-parseInt(label)+1);
  start.value=format(a); end.value=format(b); apply();
}
const range = computed(() => props.single ? (from.value ? (from.value.length === 16 ? from.value + ":00" : from.value).replace("T"," ") : "选择时间") : from.value || to.value
  ? [from.value || '-', to.value || '-'].join(' ~ ').replaceAll('T',' ')
  : '时间范围');
const compactRange = computed(() => {
  if (!from.value || !to.value) return range.value;
  if (from.value.slice(0,10) !== to.value.slice(0,10)) {
    if (from.value.endsWith('T00:00:00') && to.value.endsWith('T23:59:59')) {
      return from.value.slice(0,10) + ' ~ ' + to.value.slice(0,10);
    }
    return range.value;
  }
  return from.value.slice(5,10).replace('-','/') + ' ' + from.value.slice(11) + '–' + to.value.slice(11);
});
</script>
<template>
  <div class="time-range-filter" :class="{'filter-span-2': !single, 'single-time': single}">
    <button ref="trigger" :id="id" aria-haspopup="dialog" type="button" class="time-range-trigger" :class="{'is-empty': !from && !to}"
      :aria-label="label ? label+' '+range : range" :title="range" :aria-expanded="open" @click="toggle">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
        <rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4m8-4v4M3 11h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/>
      </svg>
      <span class="time-range-label time-range-label-desktop">{{range}}</span>
      <span class="time-range-label time-range-label-mobile">{{compactRange}}</span>
    </button>
    <Teleport to="body">
    <div v-if="open" ref="popup" role="dialog" class="popover-menu time-range-menu open" :style="position" :aria-label="label || '时间范围'" @keydown.esc.stop.prevent="close(true)">
      <div class="time-range-fields" :class="{ single }" @keydown.enter.stop.prevent="apply">
        <label class="time-range-field"><span>{{label || '起始时间'}}</span><input class="form-control" v-model="start" type="datetime-local" step="1"></label>
        <span v-if="!single" class="time-range-separator">~</span>
        <label v-if="!single" class="time-range-field"><span>结束时间</span><input class="form-control" v-model="end" type="datetime-local" step="1"></label>
      </div>
      <p v-if="error" class="time-range-error" role="alert">{{ error }}</p>
      <div class="time-range-presets">
        <button type="button" v-for="name in single ? ['现在','今天'] : ['今天','7 天','本周','30 天','本月']" :key="name" class="btn time-preset" @click="preset(name)">{{ name }}</button>
      </div>
      <div class="time-range-footer"><button type="button" class="btn btn-primary time-range-apply" @click="apply">确认</button></div>
    </div>
    </Teleport>
  </div>
</template>
<style scoped>
.time-range-filter { min-width: 0; }
.single-time { container-type: inline-size; }
@container (max-width: 205px) {
  .time-range-trigger { padding-inline: 8px; gap: 5px; font-size: 12px; }
}
.time-range-menu { position: fixed; overflow-y: auto; overscroll-behavior: contain; }
.time-range-fields.single { grid-template-columns: minmax(0,1fr); }
.time-range-trigger:focus-visible { box-shadow: 0 0 0 3px rgb(var(--color-accent) / .2); }
</style>
