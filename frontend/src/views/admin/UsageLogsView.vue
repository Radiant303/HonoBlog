<script setup lang="ts">
import { computed, ref } from 'vue';
import AdminModal from '../../components/admin/AdminModal.vue';
import AdminSelect from '../../components/admin/AdminSelect.vue';
import TableContent from '../../components/admin/TableContent.vue';
import TableFilters from '../../components/admin/TableFilters.vue';
import IpAddress from '../../components/admin/IpAddress.vue';
import SegmentedControl from '../../components/admin/SegmentedControl.vue';
import ModelBadge from './ModelBadge.vue';
import TableFooter from '../../components/admin/TableFooter.vue';
import TimeRange from '../../components/admin/TimeRange.vue';
import { readerName, showTime, statuses, useUsageLogs } from '../../composables/useUsageLogs';
import type { UsageRow } from '../../common/overview';

const { filters, result, summary, grouped, loading, initialLoading, refreshing, firstResult, error, retry, search, paging, paginate, changeMode, exportPage } = useUsageLogs();
const detail = ref<UsageRow>();
const statusBadges: Record<string, string> = {
  answer: 'badge-success', conversation: 'badge-success', error: 'badge-danger',
  running: 'badge-info', cancelled: 'badge-neutral',
};
const columns = ref({ ip: true, actor: true, model: true, tokens: true, calls: true, duration: true });
const labels = computed(() => ({
  ...(!grouped.value && { ip: 'IP 地址' }), actor: '提问者', model: grouped.value ? '提问次数' : '模型',
  tokens: '输入 / 输出', calls: '调用次数', duration: grouped.value ? '累计耗时' : '耗时',
}));
const visible = computed(() => ({ time: true, ...columns.value, ip: !grouped.value && columns.value.ip }));
function cache(value: number, input: number | null) {
  return format(value) + (input ? ' (' + (100 * value / input).toFixed(1) + '%)' : '');
}
const format = (n: number | null) => n?.toLocaleString('zh-CN') ?? '—';
const elapsed = (n: number) => n < 1000 ? n+' ms' : (n/1000).toFixed(2)+' s';
const tokens = computed(() => {
  const s = summary.value;
  if (!s?.requests) return '0';
  return s.inputTokens === null ? '—' : format(s.inputTokens + (s.outputTokens ?? 0));
});
</script>
<template>
  <div class="table-page logs" :class="{ paging }">
    <div class="admin-page-head">
      <h1>使用日志</h1>
      <SegmentedControl class="modes" label="日志视图">
        <button type="button" :aria-pressed="!grouped" :disabled="loading" @click="changeMode('requests')">请求明细</button>
        <button type="button" :aria-pressed="grouped" :disabled="loading" @click="changeMode('readers')">按用户汇总</button>
      </SegmentedControl>
    </div>
    <div class="admin-content"><section class="admin-card">
      <TableFilters v-model:columns="columns" label="筛选使用日志" :labels="labels" :loading="loading" @search="search">
        <TimeRange v-model:from="filters.from" v-model:to="filters.to" label="提问时间" />
        <label class="search-box grow">
          <input v-model.trim="filters.model" class="form-control" placeholder="模型名称" aria-label="模型名称" maxlength="200">
        </label>
        <label class="search-box grow">
          <input v-model.trim="filters.reader" type="search" class="form-control" placeholder="提问者" aria-label="提问者"
            title="账号登录名或游客编号" maxlength="200">
        </label>
        <AdminSelect id="log-status" v-model="filters.status" faceted label="请求状态" search-label="搜索请求状态" :options="statuses" />
        <template #more>
          <AdminSelect id="reader-kind" v-model="filters.kind" label="提问者类型"
            :options="{'':'全部提问者',guest:'游客',account:'登录账号',legacy:'历史记录'}" />
          <input v-model.trim="filters.ip" class="form-control" placeholder="IP 地址" aria-label="IP 地址" maxlength="45">
          <input v-model.trim="filters.requestId" class="form-control" placeholder="请求编号" aria-label="请求编号" maxlength="200">
        </template>
        <template #stats>
          <div class="totals" v-if="summary" aria-live="polite">
            <span>提问 <b>{{format(summary.requests)}}</b></span>
            <span :title="`游客 ${summary.guests}，账号 ${summary.accounts}，未关联身份的历史提问 ${summary.unattributed} 次`">独立用户 <b>{{format(summary.accounts+summary.guests)}}</b></span>
            <span :title="summary.incomplete?'仅统计已上报的用量':'输入与输出合计'">Token <b>{{tokens}}</b></span>
          </div>
        </template>
        <template #actions>
          <button class="btn filter-outline" type="button" aria-label="导出本页" title="导出本页" :disabled="loading || !result.items.length" @click="exportPage">导出</button>
        </template>
      </TableFilters>
      <TableContent :label="grouped ? '用户用量汇总' : '问答请求明细'" :columns="visible" :action-count="1"
        :page-size="result.pageSize" :loading="loading" :initial-loading="initialLoading" :first-result="firstResult"
        :empty="!result.items.length" :error="error" @retry="retry">
        <template #head>
          <colgroup>
            <col style="width:164px">
            <col v-if="visible.ip" style="width:136px">
            <col v-if="visible.actor" style="width:144px">
            <col v-if="visible.model" :style="{ width: grouped ? '108px' : '184px' }">
            <col v-if="visible.tokens" style="width:210px">
            <col v-if="visible.calls" style="width:120px">
            <col v-if="visible.duration" style="width:98px">
            <col style="width:78px">
          </colgroup>
          <thead><tr>
            <th>{{ grouped ? '最后提问' : '时间' }}</th>
            <th v-if="visible.ip">IP 地址</th>
            <th v-if="visible.actor">提问者</th>
            <th v-if="visible.model">{{ labels.model }}</th>
            <th v-if="visible.tokens">输入 / 输出</th>
            <th v-if="visible.calls">调用次数</th>
            <th v-if="visible.duration">{{ labels.duration }}</th>
            <th>详情</th>
          </tr></thead>
        </template>
        <tr v-for="(row, index) in result.items" :key="row.requestId ?? readerName(row)" :style="{ '--item': index }">
          <td class="stamp">
            <time>{{ showTime(row.createdAt) }}</time>
            <span v-if="row.status" class="badge" :class="statusBadges[row.status]">{{ statuses[row.status] ?? row.status }}</span>
          </td>
          <IpAddress v-if="visible.ip" :ip="row.ip" />
          <td v-if="visible.actor" class="actor"><span :title="readerName(row)">{{ readerName(row) }}</span></td>
          <td v-if="visible.model" class="model">
            <ModelBadge v-if="row.model" :model="row.model" :protocol="row.protocol" />
            <span v-else>{{ format(row.requests) }} 次提问</span>
          </td>
          <td v-if="visible.tokens" class="tokens">
            <div><span>输入</span> {{ format(row.inputTokens) }}<span class="output">输出</span> {{ format(row.outputTokens) }}</div>
            <div v-if="row.cacheRead" class="cache">缓存输入 {{ cache(row.cacheRead, row.inputTokens) }}</div>
            <div v-if="row.cacheWrite" class="cache">缓存写入 {{ cache(row.cacheWrite, row.inputTokens) }}</div>
          </td>
          <td v-if="visible.calls" class="calls"><span>模型</span> {{ format(row.modelCalls) }}　<span>工具</span> {{ format(row.toolCalls) }}</td>
          <td v-if="visible.duration" class="duration"><span :class="{ slow: row.elapsedMs > 15000 && !grouped }">{{ row.status === 'running' ? '进行中' : elapsed(row.elapsedMs) }}</span></td>
          <td class="details"><button class="btn" type="button" @click="detail = row">查看</button></td>
        </tr>
      </TableContent>
    </section></div>
    <TableFooter :page="result.page" :total="result.total" :page-size="result.pageSize" :loading="initialLoading" :inert="refreshing && !paging"
      @change="paginate" />
    <AdminModal v-if="detail" :title="detail.requestId ? '请求详情' : '用户用量汇总'" @close="detail=undefined">
      <dl>
        <dt>提问者</dt><dd>{{readerName(detail)}}</dd>
        <dt>{{grouped?'最后提问':'提问时间'}}</dt><dd>{{showTime(detail.createdAt)}}</dd>
        <template v-if="detail.requestId">
          <dt>IP 地址</dt><dd>{{detail.ip ?? '—'}}</dd>
          <dt>请求编号</dt><dd>{{detail.requestId}}</dd>
          <dt>模型</dt><dd><ModelBadge v-if="detail.model" :model="detail.model" :protocol="detail.protocol" /></dd>
          <dt v-if="detail.status">状态</dt>
          <dd v-if="detail.status"><span class="badge" :class="statusBadges[detail.status]">{{statuses[detail.status]}}</span> {{detail.errorCode}}</dd>
        </template>
        <template v-else><dt>提问次数</dt><dd>{{format(detail.requests)}}</dd></template>
        <dt>输入 / 输出</dt><dd>{{format(detail.inputTokens)}} / {{format(detail.outputTokens)}} Token</dd>
        <dt>缓存读取 / 写入</dt><dd>{{format(detail.cacheRead)}} / {{format(detail.cacheWrite)}} Token</dd>
        <dt>模型 / 工具调用</dt><dd>{{format(detail.modelCalls)}} / {{format(detail.toolCalls)}} 次</dd>
        <dt>耗时</dt><dd>{{detail.status==='running'?'进行中':elapsed(detail.elapsedMs)}}</dd>
      </dl>
      <p v-if="detail.incomplete" class="note">部分调用未上报用量。</p>
    </AdminModal>
  </div>
</template>
<style scoped>
.logs { --admin-table-size: var(--admin-log-size); font-variant-numeric: tabular-nums; }
.details .btn { min-height: 28px; height: 28px; padding: 0 10px; font-size: inherit; }
.totals { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-right: auto; }
.totals span {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 28px;
  padding: 0 10px;
  font-size: var(--admin-text-xs);
  line-height: 1rem;
  color: rgb(var(--color-text-secondary));
  border: 1px solid color-mix(in oklch, var(--color-border-default) 60%, transparent);
  border-radius: var(--admin-radius-md);
  background: rgb(var(--color-muted) / .25);
  box-shadow: 0 1px 2px rgb(0 0 0 / .05);
}
.totals span::before,.duration span::before { content:''; display:inline-block; width:2px; height:14px; border-radius:2px; background:rgb(var(--color-accent)); }
.totals span:nth-child(2)::before { background:#fa7292; }
.totals span:nth-child(3)::before { background:#8e78ed; }
.totals b { color: rgb(var(--color-text-primary) / .85); font-family: var(--font-mono); font-weight: 600; }
.logs :deep(.admin-table td.ip-address) { max-width: 166px; font-size: inherit; font-weight: 500; }
dt,.note { color: rgb(var(--color-text-secondary)); }
.tokens span,.calls span,.cache { color: var(--admin-text-subtle); }
.tokens .output { margin-left: 8px; }
.tokens > div { line-height: 18px; }
.cache { margin-top: 2px; }
dd .badge { padding: 0; }
.actor span { display: inline-block; max-width: 145px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; vertical-align: middle; }
.duration span { display:inline-flex; gap:6px; align-items:center; }
.duration span::before { width: 3px; background: rgb(var(--color-success)); }
.duration .slow::before { background: rgb(var(--color-warning)); }
dl { display:grid; grid-template-columns:auto 1fr; gap:14px 20px; font-size:14px; }
dd { margin:0; overflow-wrap:anywhere; }
dl + .note { margin:20px 0 0; }
@media (min-width: 640px) {
  .stamp time { display: block; }
  .logs :deep(.admin-table) { table-layout: fixed; }
  .logs :deep(.table-wrap) { scrollbar-gutter: stable; }
  .actor span { max-width: min(145px, 100%); }
  .logs :deep(.admin-table td:is(.tokens, .calls, .duration)) { white-space: normal; overflow-wrap: anywhere; }
  .logs :deep(.admin-table :is(th,td)) { padding-inline: clamp(8px, 0.72vw, 14px); }
  .logs :deep(.admin-table td.tokens) { padding-block: 4px; }
}
@media (max-width: 639px) {
  .totals { grid-column: 1/-1; margin-bottom: 2px; }
  .totals span { padding: 4px 6px; gap: 4px; }
  .logs :deep(.admin-table tbody) { grid-auto-rows: auto; }
  .logs :deep(.admin-table td.ip-address) { max-width: 100%; }
  .stamp { grid-column: 1/-1; }
  .stamp .badge { float: right; margin-right: -6px; }
  .actor span { max-width: 130px; }
  .actor { grid-column: 2; grid-row: 2; text-align: right; }
  .model { grid-column: 1; grid-row: 2; }
  .tokens { grid-column: 1; grid-row: 4; }
  .duration { grid-column: 2; grid-row: 4; text-align: right; }
  .calls { grid-column: 1; grid-row: 5; align-self: center; }
  .details { grid-column: 2; grid-row: 5; text-align: right; }
}
</style>
