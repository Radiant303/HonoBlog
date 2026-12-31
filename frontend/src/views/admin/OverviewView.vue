<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { useOverview } from '../../composables/useOverview';
import SegmentedControl from '../../components/admin/SegmentedControl.vue';
import VisitorChart from '../../components/admin/VisitorChart.vue';
import { ranges } from '../../common/overview';

const {data,range,error,loading,load} = useOverview();
const iconPath = (name: string) => `/images/geeker-admin/${name}.png`;
const metrics = {
  postReads: { title: t.value.postReads, icon: 'add_person' },
  interactions: { title: t.value.interactions, icon: 'add_team' },
  today: { title: t.value.visitsToday, icon: 'today' },
  yesterday: { title: t.value.visitsYesterday, icon: 'book_sum' },
};
const ratio = computed(()=>{
  if (!data.value) return null;
  const {reads,interactions}=data.value;
  return reads+interactions ? reads*100/(reads+interactions) : null;
});
const shares = computed(() => {
  if (ratio.value === null) return [];
  const percent = Math.round(ratio.value * 10) / 10;
  return [
    { label: t.value.reads, value: percent, offset: 0, color: 'ratio-orange' },
    { label: t.value.interactions, value: 100 - percent, offset: percent, color: 'ratio-purple' },
  ];
});
const bars=ref(false);
const usageBars = ref(false);
const format = (value:number)=>value.toLocaleString(t.value.locale);
</script>
<template>
  <header class="admin-page-head"><h1>{{ t.overview }}</h1><div class="admin-page-actions"><RouterLink class="btn btn-primary" to="/admin/posts/new"><i class="iconfont icon-pen"/>{{ t.write }}</RouterLink></div></header>
  <div class="admin-content overview" :aria-busy="loading">
    <div class="period">
      <SegmentedControl :label="t.period" divided>
        <button v-for="id in ranges" :key="id" type="button" :aria-pressed="id===range"
          :aria-busy="!!data && loading && id===range" @click="range=id">{{ t[id] }}</button>
      </SegmentedControl>
    </div>
    <p v-if="error" class="admin-error" role="alert">{{error}} <button class="btn" @click="load">{{ t.retry }}</button></p>
    <template v-else>
      <span v-if="!data" class="sr-only admin-skeleton" role="status">{{ t.calculating }}</span>
      <div class="metrics">
        <section class="total-card">
          <h2>{{ t.totalReads }}</h2>
          <div class="metric-icon"><img :src="iconPath('book_sum')" alt=""></div>
          <strong class="ref-main-number"><template v-if="data">{{format(data.reads)}}</template><span v-else class="skeleton-block" /></strong>
        </section>
        <div class="tiles">
          <section v-for="(metric,key) in metrics" :key="key" class="tile">
            <div class="metric-icon"><img :src="iconPath(metric.icon)" alt=""></div>
            <strong class="ref-traffic-value"><template v-if="data">{{format(data[key])}}</template><span v-else class="skeleton-block" /></strong>
            <h2>{{metric.title}}</h2>
          </section>
        </div>
        <section class="breakdown">
          <h2>{{ t.ratio }}</h2>
          <div class="distribution">
            <svg viewBox="0 0 340 280" role="img" :aria-hidden="!data" :aria-label="!data ? undefined : ratio===null?t.noActivity:t.readRatio(ratio.toFixed(1))">
              <defs>
                <linearGradient id="ratio-orange" x1="0" y1="0" x2="0" y2="1">
                  <stop stop-color="#feb791"/><stop offset="1" stop-color="#fe8b4c"/>
                </linearGradient>
                <linearGradient id="ratio-purple">
                  <stop stop-color="#b898fd"/><stop offset="1" stop-color="#8347fd"/>
                </linearGradient>
              </defs>
              <g fill="none" stroke-width="30" transform="rotate(-90 205 150)">
                <circle cx="205" cy="150" r="72" stroke="rgb(var(--color-bg-secondary))"/>
                <circle v-for="part in shares" :key="part.color" class="share" cx="205" cy="150" r="72"
                  pathLength="100" :stroke="'url(#'+part.color+')'" :stroke-dasharray="part.value+' 100'" :stroke-dashoffset="-part.offset">
                  <title>{{part.label}} {{+part.value.toFixed(1)}}%</title>
                </circle>
              </g>
              <g text-anchor="middle" fill="rgb(var(--color-text-secondary))">
                <text x="205" y="145" fill="rgb(var(--color-text-primary))" font-weight="600">{{ t.readComments }}</text>
                <text v-if="data" x="205" y="169" class="ratio-caption">{{ratio===null?t.noData:t.interactionRatio}}</text>
                <rect v-else class="skeleton-mark" x="172" y="158" width="66" height="12" rx="6" fill-opacity=".15" />
                <text v-for="(part,i) in shares" :key="part.color" x="205" :y="i===0 ? 51 : 261">{{+part.value.toFixed(1)}}%</text>
              </g>
            </svg>
            <div class="legend">
              <span>{{ t.reads }} <template v-if="data">{{format(data.reads)}}</template><i v-else class="skeleton-block" /></span>
              <span>{{ t.interactions }} <template v-if="data">{{format(data.interactions)}}</template><i v-else class="skeleton-block" /></span>
            </div>
          </div>
        </section>
      </div>
      <VisitorChart :data="data" v-model:bars="bars" />
      <VisitorChart v-if="data?.chat" :data="data" usage v-model:bars="usageBars" />
    </template>
  </div>
</template>
<style scoped>
.period { display: flex; justify-content: flex-end; margin-bottom: 12px; }
.period button { position: relative; }
.period button::after {
  content: '';
  position: absolute;
  inset: auto 25% 0;
  height: 2px;
  border-radius: 2px;
  background: var(--color-ring);
  opacity: 0;
}
.period button[aria-busy=true]::after { opacity: 1; transition: opacity .12s .25s; }
.metrics { display: grid; grid-template-columns: minmax(0,3fr) minmax(0,4fr) minmax(0,5fr); gap: 16px; }
.metrics strong { overflow-wrap: anywhere; }
.metrics strong .skeleton-block { width: 2.5em; max-width: 100%; height: 1lh; --skeleton-base: color-mix(in srgb, currentColor 18%, transparent); }
.total-card strong .skeleton-block { width: 3.5em; --skeleton-base: #fff6; }
.legend .skeleton-block { display: inline-block; width: 2.5em; height: 1em; vertical-align: middle; }
.total-card, .tile { display: flex; flex-direction: column; align-items: flex-start; }
.total-card {
  min-height: 200px;
  padding: 14px 12px 12px 16px;
  color: white;
  background: #5275e8 url('/images/geeker-admin/book-bg.png') center 35% / cover;
  border-radius: var(--admin-radius);
}
.total-card h2, .tile h2 { font-size: var(--admin-text-xs); font-weight: 500; line-height: 1rem; }
.metric-icon { display: grid; place-items: center; background: white; }
.total-card .metric-icon { width: 44px; height: 44px; margin: 14px 0 8px; border-radius: 12px; box-shadow: 0 5px 12px #0002; }
.total-card img { width: 30px; height: 32px; object-fit: contain; }
.ref-main-number, .ref-traffic-value { max-width: 100%; overflow-wrap: anywhere; }
.tiles { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); grid-template-rows: repeat(2,1fr); gap: 8px; min-height: 200px; }
.tile { padding: 7px 10px; border-radius: 14px; justify-content: center; color: oklch(.145 0 0); transition: transform .2s; }
.tile:hover { transform: translateY(-2px); }
.tile:nth-child(1) { background: #e8faea url('/images/geeker-admin/1-bg.png') center / 100% 100%; }
.tile:nth-child(2) { background: #e7e1fb url('/images/geeker-admin/2-bg.png') center / 100% 100%; }
.tile:nth-child(3) { background: #fdf3e9 url('/images/geeker-admin/3-bg.png') center / 100% 100%; }
.tile:nth-child(4) { background: #f0f5fb url('/images/geeker-admin/4-bg.png') center / 100% 100%; }
.tile .metric-icon { width: 30px; height: 30px; margin-bottom: 4px; border-radius: 9px; box-shadow: 0 5px 14px #0001; }
.tile img { width: 16px; height: 16px; object-fit: contain; }
.tile h2 { color: oklch(.49 0 0); }
.breakdown {
  height: 200px;
  display: flex;
  flex-direction: column;
  background: rgb(var(--color-bg-primary));
  border: 1px solid var(--color-border-default);
  border-radius: var(--admin-radius);
}
.breakdown h2 { padding: 8px 14px; font-size: var(--admin-text-sm); font-weight: 600; border-bottom: 1px solid var(--color-border-default); }
.distribution { position: relative; flex: 1; min-height: 0; }
.distribution svg { width: 100%; height: 100%; font-size: 20px; font-variant-numeric: tabular-nums; }
.ratio-caption { font-size: .9em; }
.share { transition: stroke-width .2s; }
.share:hover { stroke-width: 34; }
.legend { position: absolute; left: 16px; top: 12px; display: grid; gap: 8px; font-size: var(--admin-text-xs); line-height: 1rem; color: rgb(var(--color-text-secondary)); }
.legend span::before { content: ''; display: inline-block; background: #fe8b4c; width: 9px; height: 9px; border-radius: 50%; margin-right: 7px; }
.legend span+span::before { background: #8347fd; }
@media (max-width: 1199px) {
  .metrics { grid-template-columns: minmax(0,3fr) minmax(0,4fr); }
  .breakdown { grid-column: 1/-1; }
}
@media (max-width: 767px) {
  .period { justify-content: flex-start; }
  .metrics { grid-template-columns: minmax(0,1fr); }
  .total-card { min-height: 150px; background-position: center; }
  .tile { padding: 12px; }
  .breakdown { height: 300px; }
  .breakdown h2 { padding: 12px; }
  .distribution svg { font-size: var(--admin-text-base); }
}
@media (max-width: 639px) {
  .ref-main-number, .ref-traffic-value { font-size: var(--admin-text-base); line-height: 1.5rem; }
  .total-card h2, .tile h2 { font-size: 11px; }
}
@media (prefers-reduced-motion: reduce) {
  .tile:hover { transform: none; }
}
</style>
