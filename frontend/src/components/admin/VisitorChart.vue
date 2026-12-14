<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Overview } from '../../common/overview';

const props = defineProps<{data:Overview}>();
const bars=defineModel<boolean>('bars',{required:true}), active=ref<number>();
const step=computed(()=>Math.max(1, Math.ceil(Math.max(...props.data.series.map(p=>p.visitors))/4)));
const points=computed(()=>{
  const {timezone,series,range}=props.data;
  const month=range==='half'||range==='year';
  const format=new Intl.DateTimeFormat('zh-CN',{timeZone:timezone,month:'2-digit',...(month?{year:'numeric'}:{day:'2-digit'})});
  return series.map((item,index)=>{
    const label=format.format(new Date(item.start)),end=format.format(new Date(Date.parse(item.end)-1));
    const text=`${label}${label===end?'':' – '+end} · ${item.visitors} 位访客 · ${item.views} 次访问`;
    return { ...item,label,text,x:54+(index+.5)*880/series.length, y:260-212*item.visitors/(step.value*4) };
  });
});
const path=computed(()=>points.value.map(p=>p.x+','+p.y).join(' '));
const stride=computed(()=>Math.ceil(points.value.length/12));
</script>
<template>
  <section class="admin-card traffic" aria-labelledby="visitors-title">
    <header>
      <div><h2 id="visitors-title">访客统计</h2><span>访客 {{data.visitors.toLocaleString()}} · 访问 {{data.views.toLocaleString()}}</span></div>
      <div class="segment" aria-label="图表类型"><button type="button" :aria-pressed="!bars" @click="bars=false">面积图</button><button type="button" :aria-pressed="bars" @click="bars=true">柱状图</button></div>
    </header>
    <div v-if="!data.views" class="empty" role="status">所选时间内暂无访问记录</div>
    <div v-else class="chart-scroll" @mouseleave="active=undefined">
      <svg viewBox="0 0 960 310" role="group" aria-label="分时段独立访客数" @focusout="active=undefined" @keydown.esc="active=undefined">
        <defs><linearGradient id="traffic-fill" x1="0" y1="0" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".32"/><stop offset="1" stop-color="currentColor" stop-opacity=".025"/></linearGradient></defs>
        <g v-for="i in 5" :key="i"><line x1="54" x2="934" :y1="48+(i-1)*53" :y2="48+(i-1)*53" stroke="var(--color-border-default)" stroke-dasharray="4 4"/><text x="45" :y="52+(i-1)*53" text-anchor="end">{{(5-i)*step}}</text></g>
        <g v-if="!bars"><polygon :points="points[0]!.x+',260 '+path+' '+points.at(-1)!.x+',260'" fill="url(#traffic-fill)"/><polyline :points="path" stroke="currentColor" fill="none" stroke-width="2.5" stroke-linejoin="round"/></g>
        <g v-for="(p,i) in points" :key="p.start" tabindex="0" role="img" :aria-label="p.text" @mouseenter="active=i" @focus="active=i" @click="active=i">
          <text v-if="i%stride===0 || i===points.length-1" :x="p.x" y="287" text-anchor="middle">{{p.label}}</text>
          <rect v-if="bars" :x="p.x-225/points.length" :y="p.y" :width="450/points.length" :height="260-p.y" rx="4" fill="currentColor" :opacity="active===i?1:.74"/>
          <circle v-else :cx="p.x" :cy="p.y" :r="active===i?5:3" fill="currentColor" stroke="rgb(var(--color-bg-primary))" stroke-width="1.5"/>
          <rect :x="p.x-440/points.length" y="40" :width="880/points.length" height="230" fill="transparent"/>
        </g>
        <text v-if="active!==undefined && points[active]" :x="Math.min(813,Math.max(155,points[active]!.x))" y="22" text-anchor="middle" class="hint">{{points[active]!.text}}</text>
      </svg>
    </div>
  </section>
</template>
<style scoped>
.traffic{min-width:0;padding:18px 20px 0}.traffic header{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}.traffic h2{font-size:16px;margin-bottom:4px}.traffic span,text,.empty{color:rgb(var(--color-text-secondary));font-size:12px;fill:currentColor}.chart-scroll{overflow:auto;overscroll-behavior-x:contain}.chart-scroll svg{display:block;width:100%;min-width:850px;height:340px;color:rgb(var(--color-accent))}.empty{display:grid;place-items:center;height:340px}.hint{font-size:14px;color:rgb(var(--color-text-primary))}g[tabindex]{cursor:crosshair}
</style>
