<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { useOverview } from '../../composables/useOverview';
import VisitorChart from '../../components/admin/VisitorChart.vue';
import { ranges } from '../../common/overview';

const {data,range,error,loading,load} = useOverview();
const iconPath = (name: string) => `/images/geeker-admin/${name}.png`;
const metrics = {
  postReads: { title: '文章阅读', icon: 'add_person' },
  interactions: { title: '评论互动', icon: 'add_team' },
  today: { title: '今日访问', icon: 'today' },
  yesterday: { title: '昨日访问', icon: 'book_sum' },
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
    { label: '内容阅读', value: percent, offset: 0, color: 'ratio-orange' },
    { label: '评论互动', value: 100 - percent, offset: percent, color: 'ratio-purple' },
  ];
});
const bars=ref(false);
const date = new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'short'});
const format = (value:number)=>value.toLocaleString('zh-CN');
</script>
<template>
  <header class="admin-page-head"><h1>管理概览</h1><div class="admin-page-actions"><RouterLink class="btn btn-primary" to="/admin/posts/new"><i class="iconfont icon-pen"/>撰写文章</RouterLink></div></header>
  <div class="admin-content overview" :aria-busy="loading">
    <div class="period"><div class="segment" role="group" aria-label="统计范围"><button v-for="(label,id) in ranges" :key="id" :aria-pressed="id===range" @click="range=id">{{label}}</button></div></div>
    <p v-if="loading" class="table-empty" role="status">正在统计访问与互动…</p>
    <p v-else-if="error" class="admin-error" role="alert">{{error}} <button class="btn" @click="load">重试</button></p>
    <template v-else-if="data">
      <div class="metrics">
        <section class="total-card">
          <h2>累计内容阅读</h2>
          <div class="metric-icon"><img :src="iconPath('book_sum')" alt=""></div>
          <strong class="ref-main-number">{{format(data.reads)}}</strong>
        </section>
        <div class="tiles">
          <section v-for="(metric,key) in metrics" :key="key" class="tile">
            <div class="metric-icon"><img :src="iconPath(metric.icon)" alt=""></div>
            <strong class="ref-traffic-value">{{format(data[key])}}</strong>
            <h2>{{metric.title}}</h2>
          </section>
        </div>
        <section class="breakdown">
          <h2>阅读 / 评论互动占比</h2>
          <div class="distribution">
            <svg viewBox="0 0 340 280" role="img" :aria-label="ratio===null?'暂无互动和阅读':`阅读占 ${ratio.toFixed(1)}%`">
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
                <text x="205" y="145" fill="rgb(var(--color-text-primary))" font-size="17" font-weight="600">阅读 / 评论</text>
                <text x="205" y="168" font-size="13">{{ratio===null?'暂无数据':'互动占比'}}</text>
                <text v-for="(part,i) in shares" :key="part.color" x="205" :y="i===0 ? 51 : 257" font-size="15">{{+part.value.toFixed(1)}}%</text>
              </g>
            </svg>
            <div class="legend"><span>内容阅读 {{format(data.reads)}}</span><span>评论互动 {{format(data.interactions)}}</span></div>
          </div>
        </section>
      </div>
      <VisitorChart :data="data" v-model:bars="bars" />
      <details class="counting"><summary>统计口径 · 北京时间 {{date.format(new Date(data.start))}} 至 {{date.format(new Date(data.updatedAt))}}</summary>
        <p>每次成功进入公开页计一次访问；刷新重新计数，同一事件只计一次。访客按浏览器匿名标识在所选区间去重，各时间段独立计算。内容阅读包含文章详情与已发布的关于页。</p>
        <p>近 7 天、近一月按 7 或 30 天，近三月按 13 个连续七天，半年和一年按 6 或 12 个自然月，均包含今天。今日和昨日访问按自然日统计。</p>
        <p>评论 {{data.comments}} · 回复 {{data.replies}} · 赞 {{data.likes}}</p>
        <p>互动按发生时间统计当前公开的评论、回复及有效点赞；关闭评论、屏蔽或删除父评论会同步扣除整条对话。</p>
      </details>
    </template>
  </div>
</template>
<style scoped>
.period { display: flex; justify-content: flex-end; margin-bottom: 12px; }
.overview :deep(.segment) {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  height: 32px;
  padding: 3px;
  border: 1px solid var(--color-border-default);
  border-radius: var(--admin-radius);
  background: color-mix(in srgb, rgb(var(--color-bg-secondary)) 65%, rgb(var(--color-bg-primary)));
  max-width: 100%;
  overflow-x: auto;
  scrollbar-width: none;
}
.overview :deep(.segment button) {
  display: inline-flex;
  align-items: center;
  flex: none;
  gap: 6px;
  height: 24px;
  padding: 0 8px;
  border: 1px solid transparent;
  border-radius: var(--admin-radius-md);
  white-space: nowrap;
  color: rgb(var(--color-text-primary) / .6);
  font-size: 12px;
  font-weight: 500;
  transition: color .15s, background .15s, box-shadow .15s;
}
.overview :deep(.segment button:hover) { color: rgb(var(--color-text-primary)); }
.overview :deep(.segment button[aria-pressed=true]) {
  color: rgb(var(--color-text-primary));
  background: rgb(var(--color-bg-primary));
  border-color: rgb(var(--color-border-primary) / .6);
  box-shadow: 0 1px 3px #0001, 0 1px 2px -1px #0001;
}
.metrics { display: grid; grid-template-columns: minmax(0,3fr) minmax(0,4fr) minmax(0,5fr); gap: 16px; }
.metrics strong { overflow-wrap: anywhere; }
.total-card, .tile { display: flex; flex-direction: column; align-items: flex-start; }
.total-card {
  min-height: 200px;
  padding: 14px 12px 12px 16px;
  color: white;
  background: #5275e8 url('/images/geeker-admin/book-bg.png') center 35% / cover;
  border-radius: var(--admin-radius);
}
.total-card h2 { font-size: 14px; font-weight: 500; }
.metric-icon { display: grid; place-items: center; background: white; }
.total-card .metric-icon { width: 44px; height: 44px; margin: 14px 0 8px; border-radius: 12px; box-shadow: 0 5px 12px #0002; }
.total-card img { width: 30px; height: 32px; object-fit: contain; }
.ref-main-number { font-size: 28px; line-height: 1.1; letter-spacing: -.02em; }
.tiles { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); grid-template-rows: repeat(2,1fr); gap: 8px; min-height: 200px; }
.tile { padding: 10px; border-radius: 14px; justify-content: center; color: #1a1a37; transition: transform .2s; }
.tile:hover { transform: translateY(-2px); }
.tile:nth-child(1) { background: #e8faea url('/images/geeker-admin/1-bg.png') center / 100% 100%; }
.tile:nth-child(2) { background: #e7e1fb url('/images/geeker-admin/2-bg.png') center / 100% 100%; }
.tile:nth-child(3) { background: #fdf3e9 url('/images/geeker-admin/3-bg.png') center / 100% 100%; }
.tile:nth-child(4) { background: #f0f5fb url('/images/geeker-admin/4-bg.png') center / 100% 100%; }
.tile .metric-icon { width: 30px; height: 30px; margin-bottom: 4px; border-radius: 9px; box-shadow: 0 5px 14px #0001; }
.tile img { width: 16px; height: 16px; object-fit: contain; }
.tile h2 { font-size: 11px; }
.ref-traffic-value { font-size: 18px; line-height: 1.2; margin-bottom: 1px; }
.breakdown {
  height: 200px;
  display: flex;
  flex-direction: column;
  background: rgb(var(--color-bg-primary));
  border: 1px solid var(--color-border-default);
  border-radius: var(--admin-radius);
}
.breakdown h2 { padding: 8px 14px; font-size: 13px; font-weight: 700; border-bottom: 1px solid var(--color-border-default); }
.distribution { position: relative; flex: 1; min-height: 0; }
.distribution svg { width: 100%; height: 100%; }
.share { transition: stroke-width .2s; }
.share:hover { stroke-width: 34; }
.legend { position: absolute; left: 16px; top: 12px; display: grid; gap: 8px; font-size: 12px; color: rgb(var(--color-text-secondary)); }
.legend span::before { content: ''; display: inline-block; background: #fe8b4c; width: 9px; height: 9px; border-radius: 50%; margin-right: 7px; }
.legend span+span::before { background: #8347fd; }
.counting { margin-top: 12px; color: rgb(var(--color-text-secondary)); font-size: 12px; line-height: 1.8; }
.counting summary { cursor: pointer; }
@media (max-width: 1199px) {
  .metrics { grid-template-columns: minmax(0,3fr) minmax(0,4fr); }
  .breakdown { grid-column: 1/-1; }
}
@media (max-width: 767px) {
  .period { justify-content: flex-start; }
  .metrics { grid-template-columns: minmax(0,1fr); }
  .total-card { min-height: 340px; padding: 30px 24px; background-position: center; }
  .total-card h2 { font-size: 20px; }
  .total-card .metric-icon { width: 90px; height: 90px; margin: 28px 0 16px; border-radius: 20px; }
  .total-card img { width: 60px; height: 65px; }
  .ref-main-number { font-size: 48px; }
  .tiles { min-height: 400px; gap: 10px; }
  .tile { padding: 16px; border-radius: var(--admin-radius); }
  .tile .metric-icon { width: 54px; height: 54px; border-radius: 15px; margin-bottom: 10px; }
  .tile img { width: 33px; height: 33px; }
  .tile h2 { font-size: 13px; }
  .ref-traffic-value { font-size: 25px; margin-bottom: 4px; }
  .breakdown { height: 370px; }
  .breakdown h2 { font-size: 17px; padding: 15px 20px; }
}
@media (prefers-reduced-motion: reduce) {
  .tile:hover { transform: none; }
}
</style>
