<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
import { computed, nextTick, ref } from 'vue';
import { usePopup } from './usePopup';
import { type DatePreset, beijingDateRange, beijingDateTime, parseBeijingDateTime } from '../../utils/siteTime';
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
  if (props.single) {
    if (!start.value || !Number.isFinite(parseBeijingDateTime(start.value).getTime())) {
      error.value = t.value.invalidDate;
      return;
    }
  } else if (start.value && end.value && parseBeijingDateTime(start.value) > parseBeijingDateTime(end.value)) {
    error.value = t.value.invalidRange;
    return;
  }
  from.value = start.value;
  if (!props.single) to.value = end.value;
  close(true);
}
const presets = computed(() => props.single
  ? { now: t.value.now, today: t.value.today }
  : { today: t.value.today, sevenDays: t.value.sevenDays, week: t.value.thisWeek, thirtyDays: t.value.thirtyDays, month: t.value.thisMonth });
function preset(key: 'now' | DatePreset) {
  if (key === 'now') start.value = beijingDateTime();
  else {
    const range = beijingDateRange(key);
    start.value = range.from;
    end.value = range.to;
  }
  apply();
}
const range = computed(() => {
  if (props.single) {
    if (!from.value) return t.value.pickTime;
    const timestamp = from.value.length === 16 ? from.value + ':00' : from.value;
    return timestamp.replace('T', ' ');
  }
  if (!from.value && !to.value) return t.value.range;
  return [from.value || '-', to.value || '-'].join(' ~ ').replaceAll('T', ' ');
});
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
    <div v-if="open" ref="popup" role="dialog" class="popover-menu time-range-menu open" :style="position" :aria-label="label || t.range" @keydown.esc.stop.prevent="close(true)">
      <div class="time-range-fields" :class="{ single }" @keydown.enter.stop.prevent="apply">
        <label class="time-range-field"><span>{{label || t.from}}</span><input class="form-control" v-model="start" type="datetime-local" step="1"></label>
        <span v-if="!single" class="time-range-separator">~</span>
        <label v-if="!single" class="time-range-field"><span>{{ t.to }}</span><input class="form-control" v-model="end" type="datetime-local" step="1"></label>
      </div>
      <p v-if="error" class="time-range-error" role="alert">{{ error }}</p>
      <div class="time-range-presets">
        <button type="button" v-for="(name, key) in presets" :key="key" class="btn time-preset" @click="preset(key)">{{ name }}</button>
      </div>
      <div class="time-range-footer"><button type="button" class="btn btn-primary time-range-apply" @click="apply">{{ t.confirm }}</button></div>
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
