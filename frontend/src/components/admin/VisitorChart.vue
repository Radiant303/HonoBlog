<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import type { Overview } from '../../common/overview';

const props = defineProps<{ data?: Overview }>();
const bars = defineModel<boolean>('bars', { required: true });
const active = ref<number>();
watch(() => props.data?.range, () => { active.value = undefined; });
const chart = ref<SVGSVGElement>();
const width = ref(1000);
let observer: ResizeObserver | undefined;
watch(chart, (svg) => {
  observer?.disconnect();
  if (!svg || typeof ResizeObserver === 'undefined') return;
  observer = new ResizeObserver(([entry]) => {
    const box = entry?.contentRect;
    if (box?.height) width.value = Math.round(box.width * 340 / box.height);
  });
  observer.observe(svg);
});
onBeforeUnmount(() => observer?.disconnect());

const step = computed(() => {
  const max = Math.max(0, ...(props.data?.series ?? []).map(p => p.visitors));
  return max < 40 ? Math.max(1, Math.ceil(max / 4)) : Math.ceil(max / 40) * 10;
});
const slot = computed(() => (width.value - 86) / Math.max(1, props.data?.series.length ?? 0));
const barWidth = computed(() => Math.min(46, slot.value * .34));
const stride = computed(() => Math.max(1, Math.ceil(42 / slot.value)));
const points = computed(() => {
  if (!props.data) return [];
  const { timezone, series, range } = props.data;
  const month = range === 'half' || range === 'year';
  const format = new Intl.DateTimeFormat('zh-CN', { timeZone: timezone, month: '2-digit', ...(month ? {year:'numeric'} : {day:'2-digit'}) });
  return series.map((item,index) => {
    const label = format.format(new Date(item.start)), end = format.format(new Date(Date.parse(item.end)-1));
    const text = `${label}${label===end?'':' – '+end} · ${item.visitors} 位访客 · ${item.views} 次访问`;
    return { label, text, x: 56 + (index+.5)*slot.value, y: 300 - 66*item.visitors/step.value };
  });
});

// 各时间段等宽。相邻斜率变号时切线取零，其他点用调和平均值避免曲线越过数据极值。
const line = computed(() => {
  const list = points.value;
  if (!list.length) return '';
  const deltas = list.slice(1).map((point,i) => point.y - list[i]!.y);
  const slopes = list.map((_,i) => {
    const left = deltas[i-1] ?? deltas[i] ?? 0;
    const right = deltas[i] ?? left;
    return left * right > 0 ? 2 * left * right / (left + right) : 0;
  });
  let path = `M${list[0]!.x} ${list[0]!.y}`;
  const dx = slot.value / 3;
  for (let i = 1; i < list.length; i++) {
    const a = list[i-1]!, b = list[i]!;
    path += ` C${a.x+dx} ${a.y+slopes[i-1]!/3} ${b.x-dx} ${b.y-slopes[i]!/3} ${b.x} ${b.y}`;
  }
  return path;
});
</script>
<template>
  <section class="traffic" aria-labelledby="visitors-title">
    <header>
      <div class="heading">
        <h2 id="visitors-title">访客统计</h2>
        <span v-if="data">访客 {{data.visitors.toLocaleString()}} · 访问 {{data.views.toLocaleString()}}</span>
        <span v-else class="skeleton-block" aria-hidden="true" />
      </div>
      <div class="segment" role="group" aria-label="图表类型">
        <button type="button" :aria-pressed="bars" @click="bars=true">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20V10M12 20V4M19 20v-7"/></svg>柱状图
        </button>
        <button type="button" :aria-pressed="!bars" @click="bars=false">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18l5-6 4 3 7-9v10H4z"/></svg>面积图
        </button>
      </div>
    </header>
    <div v-if="data && (!data.views || !points.length)" class="empty" role="status">所选时间内暂无访问记录</div>
    <div v-else class="chart-scroll" @mouseleave="active=undefined">
      <svg ref="chart" :viewBox="`0 0 ${width} 340`" role="group" :aria-hidden="!data" aria-label="分时段独立访客数" @focusout="active=undefined" @keydown.esc="active=undefined">
        <g v-for="i in 5" :key="i">
          <line x1="56" :x2="width-30" :y1="36+(i-1)*66" :y2="36+(i-1)*66" stroke="var(--color-border-default)"/>
          <text v-if="data" x="38" :y="40+(i-1)*66" text-anchor="end">{{((5-i)*step).toLocaleString()}}</text>
          <rect v-else class="skeleton-mark" x="14" :y="31+(i-1)*66" width="24" height="10" rx="5" fill="currentColor" fill-opacity=".1" />
        </g>
        <g v-if="!data" class="skeleton-mark" fill="currentColor" fill-opacity=".1">
          <rect v-for="n in 12" :key="n" :x="56+(width-86)*(n-.5)/12-16" y="316" width="32" height="10" rx="5" />
        </g>
        <g v-else-if="!bars" class="area">
          <path :d="line+' L'+points.at(-1)!.x+' 300 H'+points[0]!.x+' Z'" fill="#6b9dfe" fill-opacity=".08"/>
          <path :d="line" stroke="#6b9dfe" fill="none" stroke-width="2"/>
        </g>
        <g v-for="(p,i) in points" :key="i" tabindex="0" role="img" :aria-label="p.text" @mouseenter="active=i" @focus="active=i" @click="active=i">
          <text v-if="i%stride===0" :x="p.x" y="326" text-anchor="middle">{{p.label}}</text>
          <rect v-if="bars" class="bar" :x="p.x-barWidth/2" :y="p.y" :width="barWidth" :height="300-p.y" rx="4" :fill="active===i?'#6b9dfe':'#c5d8ff'"/>
          <circle v-else-if="active===i || points.length===1" :cx="p.x" :cy="p.y" r="5" fill="#6b9dfe" fill-opacity=".12" stroke="#6b9dfe" stroke-width="1.5"/>
          <rect :x="p.x-slot/2" y="28" :width="slot" height="272" fill="transparent"/>
        </g>
        <text v-if="active!==undefined && points[active]" :x="Math.min(width-155,Math.max(155,points[active]!.x))" y="22" text-anchor="middle" class="hint">{{points[active]!.text}}</text>
      </svg>
    </div>
  </section>
</template>
<style scoped>
.traffic { min-width: 0; overflow: hidden; margin-top: 16px; background: rgb(var(--color-bg-primary)); border: 1px solid var(--color-border-default); border-radius: var(--admin-radius); }
.traffic header { min-height: 64px; padding: 0 16px; border-bottom: 1px solid var(--color-border-default); display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.heading { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.traffic h2 { font-size: 16px; font-weight: 600; }
.heading .skeleton-block { width: 112px; align-self: center; }
.traffic span, text, .empty { color: rgb(var(--color-text-secondary)); font-size: 12px; fill: currentColor; }
.traffic .segment { flex: none; padding: 2px; }
.traffic .segment button { height: 28px; padding: 0 10px; }
.segment svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 1.8; }
.chart-scroll { height: 340px; padding: 8px; overflow-x: auto; overflow-y: hidden; overscroll-behavior-x: contain; }
.chart-scroll svg { width: 100%; min-width: 850px; height: min(320px, 100%); }
.empty { display: grid; place-items: center; height: 340px; }
.hint { font-size: 14px; color: rgb(var(--color-text-primary)); }
g[tabindex] { cursor: crosshair; }
@media (max-width: 639px) {
  .traffic header { padding: 8px 12px; min-height: 56px; flex-wrap: wrap; }
  .heading { gap: 4px 8px; }
  .traffic .segment button { padding: 0 8px; }
}
@media (prefers-reduced-motion: no-preference) {
  .area { animation: fadeIn .5s ease both; }
  .bar { transform-box: fill-box; transform-origin: center bottom; animation: growBar .65s ease both; }
  @keyframes growBar { from { transform: scaleY(0); } }
}
</style>
