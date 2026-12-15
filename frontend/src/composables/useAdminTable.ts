import { computed, onBeforeUnmount, onMounted, reactive, ref, shallowReactive, shallowRef } from 'vue';
import type { Paged } from '../common/types';
import { toastError } from '../common/ui';

interface TableQuery<F> {
  page: number;
  pageSize: number;
  filters: F;
  keepSelection?: boolean;
}

export function useAdminTable<F extends { from: string; to: string }, D extends Paged<unknown>>(options: {
  blank: () => F;
  list: (query: F & { page: number; pageSize: number }, signal: AbortSignal) => Promise<D>;
  onLoaded: (data: D, keepSelection: boolean) => void;
  errorTitle: string;
}) {
  const filters = shallowReactive(options.blank());
  const applied = shallowRef(options.blank());
  const result = reactive({ items: [] as D['items'], page: 1, pageSize: 10, total: 0, hasMore: false });
  const loading = ref(true), error = ref(''), revision = ref(0);
  const initialLoading = computed(() => loading.value && revision.value === 0);
  const refreshing = computed(() => loading.value && revision.value > 0);
  const firstResult = computed(() => revision.value === 1);
  let requested: TableQuery<F> = { page: 1, pageSize: result.pageSize, filters: applied.value };
  let current: AbortController | undefined;

  async function fetchPage(target: TableQuery<F>): Promise<void> {
    current?.abort();
    const request = current = new AbortController();
    requested = target;
    loading.value = true;
    error.value = '';
    try {
      const { page, pageSize } = target;
      const query = { page, pageSize, ...target.filters };
      if (query.from) query.from = new Date(query.from).toISOString();
      if (query.to) {
        const end = new Date(query.to);
        end.setMilliseconds(999);
        query.to = end.toISOString();
      }
      const data = await options.list(query, request.signal);
      if (request.signal.aborted) return;
      if (page > 1 && !data.items.length) {
        const last = Math.max(1, Math.ceil(data.total / pageSize));
        if (last < page) return fetchPage({ ...target, page: last });
      }
      Object.assign(result, { page, pageSize }, data);
      applied.value = target.filters;
      revision.value++;
      options.onLoaded(data, !!target.keepSelection);
    } catch (cause) {
      if (request.signal.aborted) return;
      error.value = cause instanceof Error ? cause.message : '加载失败，请重试。';
      toastError(options.errorTitle, cause);
    } finally {
      if (current === request) loading.value = false;
    }
  }

  function search(reset = false) {
    if (reset) Object.assign(filters, options.blank());
    return fetchPage({ page: 1, pageSize: result.pageSize, filters: { ...filters } });
  }
  function load(page: number, pageSize = result.pageSize) {
    return fetchPage({ page, pageSize, filters: applied.value });
  }
  function refresh(page = result.page) {
    return fetchPage({ page, pageSize: result.pageSize, filters: applied.value, keepSelection: true });
  }
  const retry = () => fetchPage(requested);
  const signal = () => current?.signal;
  onMounted(retry);
  onBeforeUnmount(() => current?.abort());
  return { filters, applied, result, loading, error, initialLoading, refreshing, firstResult, search, load, refresh, retry, signal };
}
