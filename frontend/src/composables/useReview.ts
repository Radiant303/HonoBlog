import { adminMessages as t } from "../common/i18n/admin";
import { ref } from 'vue';
import { useAdminTable } from './useAdminTable';
import { reviewApi } from '../api/review';
import { copyText } from '../utils/clipboard';
import type { ManagedComment } from '../common/comments';
import { ApiRequestError } from '../common/api';
import { UI, toastError } from '../common/ui';

export const pending = ref(0);
let counterRequest = 0;

export async function refreshPending(): Promise<void> {
  const current = ++counterRequest;
  try {
    const result = await reviewApi.pending();
    if (current === counterRequest) pending.value = result.pending;
  } catch {
    if (current === counterRequest) pending.value = 0;
  }
}

const blank = () => ({ author: '', article: '', content: '', status: '', from: '', to: '' });
type ReviewStatus = ManagedComment['status'] | 'deleted';

function formatReviewSuccessTitle(items: ManagedComment[], status: ReviewStatus): string {
  if (status === 'deleted') return t.value.commentDeleted;
  if (status === 'spam') return t.value.blocked;
  return items[0]?.status === 'spam' ? t.value.commentRestored : t.value.approved;
}

export function useReview() {
  const busy = ref(false);
  const selected = ref<number[]>([]);
  const detail = ref<ManagedComment>();
  const deleting = ref<ManagedComment[]>([]);
  const table = useAdminTable({
    blank,
    list(query, signal) {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(query)) {
        if (value) params.set(key, String(value));
      }
      return reviewApi.list(params, signal);
    },
    onLoaded(data, keepSelection) {
      pending.value = data.pending;
      counterRequest++;
      selected.value = keepSelection
        ? selected.value.filter((id) => data.items.some((row) => row.id === id))
        : [];
      if (detail.value) detail.value = data.items.find((row) => row.id === detail.value?.id);
    },
    errorTitle: t.value.commentsFailed,
  });
  const { applied, result, loading, error } = table;

  async function applyReview(items: ManagedComment[], status: ReviewStatus): Promise<void> {
    const ids = new Set(items.map((item) => item.id));
    const shouldRemoveFromList = status === 'deleted' || (applied.value.status !== '' && applied.value.status !== status);

    if (shouldRemoveFromList) {
      const total = result.total - ids.size;
      const page = Math.min(result.page, Math.max(1, Math.ceil(total / result.pageSize)));
      // 补行或退回上一页时保留现有行，避免滚动跳动或短暂显示空表。
      if (result.hasMore || page !== result.page) {
        await table.refresh(page);
        if (!error.value) return;
        // 补位失败也要保留服务端已确认的审核结果。
      }
      result.items = result.items.filter((row) => !ids.has(row.id));
      result.total = total;
      result.hasMore = total > result.page * result.pageSize;
      selected.value = selected.value.filter((id) => !ids.has(id));
      if (detail.value && ids.has(detail.value.id)) detail.value = undefined;
    }

    for (const row of result.items) {
      if (ids.has(row.id) && status !== 'deleted') {
        row.status = status;
        row.version++;
      }
      if (row.parentId !== null && row.parentId !== undefined && ids.has(row.parentId)) {
        if (status === 'deleted') {
          row.parentAuthor = null;
          row.parentExcerpt = null;
          row.parentStatus = null;
        } else {
          row.parentStatus = status;
        }
      }
    }
  }

  async function review(items: ManagedComment[], status: ReviewStatus): Promise<void> {
    if (busy.value || loading.value) return;
    const source = table.signal();
    busy.value = true;
    error.value = '';
    try {
      const response = await reviewApi.review(items, status);
      pending.value = response.pending;
      counterRequest++;
      deleting.value = [];
      UI.toast(formatReviewSuccessTitle(items, status), {
        description: response.updated > 1 ? t.value.commentsCount(response.updated) : undefined,
      });
      if (table.signal()?.aborted) return;
      // 审核期间如已切换筛选或页码，不把旧页的变更套到新结果上。
      if (table.signal() === source) await applyReview(items, status);
      else if (loading.value) await table.retry();
      else await table.refresh();
    } catch (cause) {
      toastError(status === 'deleted' ? t.value.commentDeleteFailed : t.value.moderationFailed, cause);
      deleting.value = [];
      if (cause instanceof ApiRequestError && cause.status === 409 && !source?.aborted) {
        await table.refresh();
      }
    } finally {
      busy.value = false;
    }
  }

  async function copy(row: ManagedComment): Promise<void> {
    if (busy.value || loading.value) return;
    busy.value = true;
    try {
      await copyText(row.content);
      UI.toast(t.value.commentCopied);
    } catch (cause) {
      toastError(t.value.commentCopyFailed, cause);
    } finally {
      busy.value = false;
    }
  }

  return { ...table, selected, detail, deleting, busy, copy, review };
}
