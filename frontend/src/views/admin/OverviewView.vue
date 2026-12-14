<script setup lang="ts">
import { computed, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { useOverview } from '../../composables/useOverview';
import VisitorChart from '../../components/admin/VisitorChart.vue';
import { ranges } from '../../common/overview';

const {data,range,error,loading,load} = useOverview();
const labels = {postReads:'文章阅读',interactions:'评论互动',today:'今日访问',yesterday:'昨日访问'};
const ratio = computed(()=>{
  if (!data.value) return null;
  const {reads,interactions}=data.value;
  return reads+interactions ? reads*100/(reads+interactions) : null;
});
const bars=ref(false);
const date = new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Shanghai',dateStyle:'short',timeStyle:'short'});
const format = (value:number)=>value.toLocaleString('zh-CN');
</script>
<template>
  <header class="admin-page-head"><h1>管理概览</h1><div class="admin-page-actions"><RouterLink class="btn btn-primary" to="/admin/posts/new"><i class="iconfont icon-pen"/>撰写文章</RouterLink></div></header>
  <div class="admin-content overview" :aria-busy="loading">
    <div class="period"><button class="btn" :disabled="loading" @click="load">刷新</button><div class="segment" role="group" aria-label="统计范围"><button v-for="(label,id) in ranges" :key="id" :aria-pressed="id===range" @click="range=id">{{label}}</button></div></div>
    <p v-if="loading" class="table-empty" role="status">正在统计访问与互动…</p>
    <p v-else-if="error" class="admin-error" role="alert">{{error}} <button class="btn" @click="load">重试</button></p>
    <template v-else-if="data">
      <div class="metrics">
        <section class="admin-card total-card">
          <h2>累计内容阅读</h2><strong>{{format(data.reads)}}</strong>
          <span>{{ranges[range]}} · 文章与关于</span>
          <svg viewBox="0 0 320 100" preserveAspectRatio="none" aria-hidden="true"><path d="M0 67Q18 33 55 56Q112 -32 188 51Q243 -28 320 30V100H0" fill="#fff3"/><path d="M0 51Q62 18 109 73Q156 39 206 70Q248 6 320 62V100H0" fill="#fff4"/><path d="M0 78Q60 54 90 89Q117 66 169 84Q258 38 320 74V100H0" fill="#fff7"/></svg>
        </section>
        <div class="tiles">
          <section v-for="(title,key) in labels" :key="key" class="admin-card tile"><h2>{{title}}</h2><strong>{{format(data[key])}}</strong></section>
        </div>
        <section class="admin-card breakdown">
          <h2>阅读与互动占比</h2>
          <div class="distribution">
            <svg viewBox="0 0 120 120" role="img" :aria-label="ratio===null?'暂无互动和阅读':`阅读占 ${ratio.toFixed(1)}%`">
              <circle cx="60" cy="60" r="48" fill="none" stroke-width="13" :stroke="ratio===null?'var(--color-border-default)':'#32c9a5'"/>
              <circle v-if="ratio!==null" cx="60" cy="60" r="48" pathLength="100" stroke-width="13" stroke="#419df8" fill="none" :stroke-dasharray="`${ratio} 100`" transform="rotate(-90 60 60)"/>
              <text x="60" y="64" text-anchor="middle" fill="currentColor">{{ratio===null?'暂无数据':ratio.toFixed(1)+'%'}}</text>
            </svg>
            <div class="legend"><span>内容阅读 <b>{{format(data.reads)}}</b></span><span>评论互动 <b>{{format(data.interactions)}}</b></span><small>评论 {{data.comments}} · 回复 {{data.replies}} · 赞 {{data.likes}}</small></div>
          </div>
        </section>
      </div>
      <VisitorChart :data="data" v-model:bars="bars" />
      <details class="counting"><summary>统计口径 · 北京时间 {{date.format(new Date(data.start))}} 至 {{date.format(new Date(data.updatedAt))}}</summary>
        <p>每次成功进入公开页计一次访问；刷新重新计数，同一事件只计一次。访客按浏览器匿名标识在所选区间去重，各时间段独立计算。内容阅读包含文章详情与已发布的关于页。</p>
        <p>近 7 天、近一月按 7 或 30 天，近三月按 13 个连续七天，半年和一年按 6 或 12 个自然月，均包含今天。今日和昨日访问按自然日统计。</p>
        <p>互动按发生时间统计当前公开的评论、回复及有效点赞；关闭评论、屏蔽或删除父评论会同步扣除整条对话。</p>
      </details>
    </template>
  </div>
</template>
<style scoped>
.overview{display:flex;flex-direction:column;gap:16px;min-width:0}.overview>*{flex:none}.period,.overview :deep(.segment){display:flex;align-items:center;gap:4px}.period{justify-content:flex-end;gap:10px;flex-wrap:wrap}.overview :deep(.segment){background:rgb(var(--color-muted));border:1px solid var(--color-border-default);padding:3px;border-radius:20px;max-width:100%;overflow:auto}.overview :deep(.segment button){padding:5px 11px;border-radius:16px;white-space:nowrap;font-size:12px;color:rgb(var(--color-text-secondary))}.overview :deep(.segment button[aria-pressed=true]){color:rgb(var(--color-accent));background:rgb(var(--color-bg-primary));box-shadow:0 1px 4px #0001;font-weight:600}
.metrics{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,4fr) minmax(0,5fr);gap:16px}.metrics h2{font-size:14px;font-weight:500}.metrics strong{font-variant-numeric:tabular-nums;overflow-wrap:anywhere}.metrics .total-card{position:relative;isolation:isolate;overflow:hidden;min-height:220px;background:linear-gradient(145deg,#337ad7,#53b3ff);color:white;padding:22px}.total-card strong{display:block;font-size:clamp(30px,3vw,50px);margin:10px 0 4px;line-height:1.1}.total-card span{font-size:12px}.total-card svg{position:absolute;bottom:-1px;left:0;width:100%;height:36%;z-index:-1}
.tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.metrics .tile{display:grid;align-content:center;gap:6px;padding:14px 18px;--tile-color:#338bff;background:color-mix(in srgb,var(--tile-color) 9%,rgb(var(--color-bg-primary)))}.tile:nth-child(2){--tile-color:#ed8950}.tile:nth-child(3){--tile-color:#16b592}.tile:nth-child(4){--tile-color:#a87ae6}.tile strong{font-size:25px;line-height:1.2;color:var(--tile-color)}.breakdown{padding:18px;display:flex;flex-direction:column;gap:10px}.breakdown h2{font-size:16px;font-weight:600}.distribution{display:flex;align-items:center;justify-content:space-evenly;gap:16px;flex:1}.distribution svg{width:44%;max-width:158px;font-size:13px;font-weight:600}.legend{display:grid;gap:12px;font-size:13px}.legend span:before{content:'';display:inline-block;background:#419df8;width:9px;height:9px;border-radius:100%;margin-right:8px}.legend span+span:before{background:#32c9a5}.legend b{margin-left:8px}.legend small,.counting{color:rgb(var(--color-text-secondary));font-size:12px}.counting{line-height:1.8;padding-bottom:12px}.counting summary{cursor:pointer}
@media(max-width:1199px){.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.breakdown{grid-column:1/-1}}
@media(max-width:767px){.metrics{grid-template-columns:minmax(0,1fr)}.overview :deep(.segment button){padding:5px 8px}.period{justify-content:space-between}.tile{min-height:94px}.total-card{min-height:192px}}
</style>
