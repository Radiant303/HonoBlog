import type { UsageRow, ChatSummary, LogRetention, Overview, Range } from '../common/overview';
import type { Paged } from '../common/types';
import { request, json } from './request';

export function getOverview(range:Range, signal:AbortSignal) {
  return request<Overview>(`/api/admin/overview?range=${range}`,{signal});
}

export function getUsageLogs(query: Record<string, string | number>, signal: AbortSignal) {
  const params = new URLSearchParams();
  for (const [key,value] of Object.entries(query)) if (value) params.set(key,String(value));
  return request<Paged<UsageRow> & { summary: ChatSummary }>(`/api/admin/usage-logs?${params}`, { signal });
}
export const getRetention = (signal: AbortSignal) => request<LogRetention>('/api/admin/log-retention', { signal });
export const saveRetention = (input: LogRetention) => request<LogRetention>('/api/admin/log-retention', json('PUT',input));
