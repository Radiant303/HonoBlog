import { adminMessages as t } from "../common/i18n/admin";
import { computed, ref } from 'vue';
import { getUsageLogs } from '../api/overview';
import type { ChatSummary, UsageRow } from '../common/overview';
import { useAdminTable } from './useAdminTable';
import { beijingDateRange, beijingDateTime } from '../utils/siteTime';

function defaults() {
  return { ...beijingDateRange('thirtyDays'), model: '', reader: '', status: '', kind: '', ip: '', requestId: '' };
}

export const statuses = computed<Record<string, string>>(() => ({
  answer: t.value.answer, conversation: t.value.conversation, cancelled: t.value.stopped, error: t.value.failed, running: t.value.running,
}));
export const readerName = (row: UsageRow) => row.account ? '@' + row.account : row.guest ? t.value.guestPrefix + row.guest : t.value.legacy;
export const showTime = (time: string) => beijingDateTime(time).replace('T', ' ');

export function useUsageLogs() {
  const summary = ref<ChatSummary>();
  const table = useAdminTable({
    blank: defaults,
    modes: ['requests', 'readers'],
    list: (query, signal) => getUsageLogs(query, signal),
    onLoaded: data => { summary.value = data.summary; },
    errorTitle: t.value.logsFailed,
  });
  const grouped = computed(() => table.result.mode === 'readers');
  function exportPage() {
    const titles = [t.value.time,t.value.reader,t.value.requests,t.value.inputTokens,t.value.outputTokens,t.value.cacheRead,t.value.cacheWrite,t.value.modelCalls,t.value.toolCalls,t.value.elapsedMs,t.value.incomplete];
    if (!grouped.value) titles.push(t.value.ip,t.value.model,t.value.protocol,t.value.status,t.value.errorCode,t.value.requestId);
    const lines = table.result.items.map(row => {
      const fields = [showTime(row.createdAt), readerName(row), row.requests, row.inputTokens, row.outputTokens,
        row.cacheRead, row.cacheWrite, row.modelCalls, row.toolCalls, row.elapsedMs, row.incomplete ? t.value.yes : t.value.no];
      if (!grouped.value) fields.push(row.ip, row.model, row.protocol, statuses.value[row.status!]!, row.errorCode, row.requestId);
      return fields.map(field => {
        const text = String(field ?? '').replaceAll('"','""');
        const startsFormula = ['=', '+', '@', '-'].includes(text.trimStart().charAt(0));
        return '"' + (startsFormula ? "'" : '') + text + '"';
      }).join(',');
    });
    const url = URL.createObjectURL(new Blob(['\uFEFF', [titles.join(','),...lines].join('\r\n')], { type:'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = t.value.exportName(grouped.value, table.result.page);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return { ...table, summary, grouped, exportPage };
}
