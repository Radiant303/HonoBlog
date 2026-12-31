<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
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
  ...(!grouped.value && { ip: t.value.ip }), actor: t.value.reader, model: grouped.value ? t.value.requests : t.value.model,
  tokens: t.value.io, calls: t.value.calls, duration: grouped.value ? t.value.totalTime : t.value.duration,
}));
const visible = computed(() => ({ time: true, ...columns.value, ip: !grouped.value && columns.value.ip }));
function cache(value: number, input: number | null) {
  return format(value) + (input ? ' (' + (100 * value / input).toFixed(1) + '%)' : '');
}
const format = (n: number | null) => n?.toLocaleString(t.value.locale) ?? '—';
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
      <h1>{{ t.usageLogs }}</h1>
      <SegmentedControl class="modes" :label="t.logView">
        <button type="button" :aria-pressed="!grouped" :disabled="loading" @click="changeMode('requests')">{{ t.details }}</button>
        <button type="button" :aria-pressed="grouped" :disabled="loading" @click="changeMode('readers')">{{ t.byReader }}</button>
      </SegmentedControl>
    </div>
    <div class="admin-content"><section class="admin-card">
      <TableFilters v-model:columns="columns" :label="t.usageFilters" :labels="labels" :loading="loading" @search="search">
        <TimeRange v-model:from="filters.from" v-model:to="filters.to" :label="t.questionTime" />
        <label class="search-box grow">
          <input v-model.trim="filters.model" class="form-control" :placeholder="t.modelName" :aria-label="t.modelName" maxlength="200">
        </label>
        <label class="search-box grow">
          <input v-model.trim="filters.reader" type="search" class="form-control" :placeholder="t.reader" :aria-label="t.reader"
            :title="t.readerHint" maxlength="200">
        </label>
        <AdminSelect id="log-status" v-model="filters.status" faceted :label="t.requestStatus" :search-label="t.searchRequest" :options="statuses" />
        <template #more>
          <AdminSelect id="reader-kind" v-model="filters.kind" :label="t.readerType"
            :options="{'':t.allReaders,guest:t.guest,account:t.account,legacy:t.legacy}" />
          <input v-model.trim="filters.ip" class="form-control" :placeholder="t.ip" :aria-label="t.ip" maxlength="45">
          <input v-model.trim="filters.requestId" class="form-control" :placeholder="t.requestId" :aria-label="t.requestId" maxlength="200">
        </template>
        <template #stats>
          <div class="totals" v-if="summary" aria-live="polite">
            <span>{{ t.questions }} <b>{{format(summary.requests)}}</b></span>
            <span :title="t.readerStats(summary.guests, summary.accounts, summary.unattributed)">{{ t.unique }} <b>{{format(summary.accounts+summary.guests)}}</b></span>
            <span :title="summary.incomplete?t.reported:t.combined">Token <b>{{tokens}}</b></span>
          </div>
        </template>
        <template #actions>
          <button class="btn filter-outline" type="button" :aria-label="t.exportPage" :title="t.exportPage" :disabled="loading || !result.items.length" @click="exportPage">{{ t.export }}</button>
        </template>
      </TableFilters>
      <TableContent :label="grouped ? t.readerSummary : t.requestDetails" :columns="visible" :action-count="1"
        :page-size="result.pageSize" :loading="loading" :initial-loading="initialLoading" :first-result="firstResult"
        :empty="!result.items.length" :error="error" @retry="retry">
        <template #head>
          <thead><tr>
            <th style="--column-width:164px">{{ grouped ? t.lastRequest : t.time }}</th>
            <th v-if="visible.ip" style="--column-width:136px">{{ t.ip }}</th>
            <th v-if="visible.actor" style="--column-width:144px">{{ t.reader }}</th>
            <th v-if="visible.model" :style="{ '--column-width': grouped ? '108px' : '184px' }">{{ labels.model }}</th>
            <th v-if="visible.tokens" style="--column-width:210px">{{ t.io }}</th>
            <th v-if="visible.calls" style="--column-width:120px">{{ t.calls }}</th>
            <th v-if="visible.duration" style="--column-width:98px">{{ labels.duration }}</th>
            <th style="--column-width:78px">{{ t.detail }}</th>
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
            <span v-else>{{ t.requestCount(format(row.requests)) }}</span>
          </td>
          <td v-if="visible.tokens" class="tokens">
            <div><span>{{ t.input }}</span> {{ format(row.inputTokens) }}<span class="output">{{ t.outputLabel }}</span> {{ format(row.outputTokens) }}</div>
            <div v-if="row.cacheRead" class="cache">{{ t.cachedInput }} {{ cache(row.cacheRead, row.inputTokens) }}</div>
            <div v-if="row.cacheWrite" class="cache">{{ t.cacheWrite }} {{ cache(row.cacheWrite, row.inputTokens) }}</div>
          </td>
          <td v-if="visible.calls" class="calls"><span>{{ t.model }}</span> {{ format(row.modelCalls) }}　<span>{{ t.tool }}</span> {{ format(row.toolCalls) }}</td>
          <td v-if="visible.duration" class="duration"><span :class="{ slow: row.elapsedMs > 15000 && !grouped }">{{ row.status === 'running' ? t.running : elapsed(row.elapsedMs) }}</span></td>
          <td class="details"><button class="btn" type="button" @click="detail = row">{{ t.view }}</button></td>
        </tr>
      </TableContent>
    </section></div>
    <TableFooter :page="result.page" :total="result.total" :page-size="result.pageSize" :loading="initialLoading" :inert="refreshing && !paging"
      @change="paginate" />
    <AdminModal v-if="detail" :title="detail.requestId ? t.requestDetail : t.readerSummary" @close="detail=undefined">
      <dl>
        <dt>{{ t.reader }}</dt><dd>{{readerName(detail)}}</dd>
        <dt>{{grouped?t.lastRequest:t.questionTime}}</dt><dd>{{showTime(detail.createdAt)}}</dd>
        <template v-if="detail.requestId">
          <dt>{{ t.ip }}</dt><dd>{{detail.ip ?? '—'}}</dd>
          <dt>{{ t.requestId }}</dt><dd>{{detail.requestId}}</dd>
          <dt>{{ t.model }}</dt><dd><ModelBadge v-if="detail.model" :model="detail.model" :protocol="detail.protocol" /></dd>
          <dt v-if="detail.status">{{ t.status }}</dt>
          <dd v-if="detail.status"><span class="badge" :class="statusBadges[detail.status]">{{statuses[detail.status]}}</span> {{detail.errorCode}}</dd>
        </template>
        <template v-else><dt>{{ t.requests }}</dt><dd>{{format(detail.requests)}}</dd></template>
        <dt>{{ t.io }}</dt><dd>{{format(detail.inputTokens)}} / {{format(detail.outputTokens)}} Token</dd>
        <dt>{{ t.cache }}</dt><dd>{{format(detail.cacheRead)}} / {{format(detail.cacheWrite)}} Token</dd>
        <dt>{{ t.callsDetail }}</dt><dd>{{format(detail.modelCalls)}} / {{format(detail.toolCalls)}} {{ t.times }}</dd>
        <dt>{{ t.duration }}</dt><dd>{{detail.status==='running'?t.running:elapsed(detail.elapsedMs)}}</dd>
      </dl>
      <p v-if="detail.incomplete" class="note">{{ t.partial }}</p>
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
@media (width > 640px) {
  .stamp time { display: block; }
  .actor span { max-width: min(145px, 100%); }
  .logs :deep(.admin-table :is(th,td)) { padding-inline: clamp(8px, 0.72vw, 14px); }
  .logs :deep(.admin-table td.tokens) { padding-block: 4px; }
}
@media (max-width: 640px) {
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
