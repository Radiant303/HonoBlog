import { computed, ref } from 'vue';
import { getUsageLogs } from '../api/overview';
import type { ChatSummary, UsageRow } from '../common/overview';
import { useAdminTable } from './useAdminTable';

function defaults() {
  const now = new Date(), start = new Date(now);
  start.setDate(now.getDate() - 29);
  start.setHours(0,0,0,0);
  now.setHours(23,59,59,0);
  const local = (date: Date) => new Date(+date - date.getTimezoneOffset()*60000).toISOString().slice(0,19);
  return { from: local(start), to: local(now), model: '', reader: '', status: '', kind: '', ip: '', requestId: '', mode: 'requests' };
}

export const statuses: Record<string,string> = {
  answer: '文章问答', conversation: '普通对话', cancelled: '已停止', error: '失败', running: '进行中',
};
export const readerName = (row: UsageRow) => row.account ? '@' + row.account : row.guest ? '游客 ' + row.guest : '历史记录';
export const showTime = (time: string) => new Date(time).toLocaleString('sv-SE');

export function useUsageLogs() {
  const summary = ref<ChatSummary>();
  const table = useAdminTable({
    blank: defaults,
    list: (query, signal) => getUsageLogs(query, signal),
    onLoaded: data => { summary.value = data.summary; },
    errorTitle: '使用日志加载失败',
  });
  const grouped = computed(() => table.applied.value.mode === 'readers');
  function changeMode(mode: string) {
    table.filters.mode = mode;
    return table.search();
  }
  function exportPage() {
    const titles = ['时间','提问者','提问次数','输入 Token','输出 Token','缓存读取','缓存写入','模型调用','工具调用','耗时 (ms)','用量不全'];
    if (!grouped.value) titles.push('IP 地址','模型','协议','状态','错误码','请求编号');
    const lines = table.result.items.map(row => {
      const fields = [showTime(row.createdAt), readerName(row), row.requests, row.inputTokens, row.outputTokens,
        row.cacheRead, row.cacheWrite, row.modelCalls, row.toolCalls, row.elapsedMs, row.incomplete ? '是' : '否'];
      if (!grouped.value) fields.push(row.ip, row.model, row.protocol, statuses[row.status!]!, row.errorCode, row.requestId);
      return fields.map(field => {
        const text = String(field ?? '').replaceAll('"','""');
        return '"' + (/^\s*[=+@-]/.test(text) ? "'" : '') + text + '"';
      }).join(',');
    });
    const url = URL.createObjectURL(new Blob(['\uFEFF', [titles.join(','),...lines].join('\r\n')], { type:'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `问答${grouped.value ? '用户汇总' : '使用日志'}-第${table.result.page}页.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function search(reset = false) {
    if (reset) Object.assign(table.filters, defaults(), { mode: table.applied.value.mode });
    return table.search();
  }
  return { ...table, summary, grouped, changeMode, search, exportPage };
}
