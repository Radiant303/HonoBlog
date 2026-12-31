import { adminMessages as t } from "../common/i18n/admin";
import { computed, inject, onBeforeUnmount, onMounted, reactive, ref, shallowReactive, shallowRef } from 'vue';
import { onBeforeRouteUpdate, routerKey, type LocationQuery, type LocationQueryRaw } from 'vue-router';
import { ADMIN_PAGE_SIZES, type Paged } from '../common/types';
import { toastError } from '../common/ui';
import { parseBeijingDateTime } from '../utils/siteTime';

type TablePage = {
  page: number;
  pageSize: number;
  mode?: string;
};

interface TableQuery<F> extends TablePage {
  filters: F;
  keepSelection?: boolean;
  paging?: boolean;
}

export function useAdminTable<F extends { from: string; to: string }, D extends Paged<unknown>>(options: {
  blank: () => F;
  list: (query: F & TablePage, signal: AbortSignal) => Promise<D>;
  onLoaded: (data: D, keepSelection: boolean) => void;
  errorTitle: string;
  maxPage?: number;
  modes?: readonly string[];
}) {
  const router = inject(routerKey, null);
  const maxPage = options.maxPage ?? 10000;

  function readPage(query: LocationQuery): TablePage {
    const page = Number(query.page);
    const pageSize = Number(query.pageSize);
    return {
      page: Number.isInteger(page) && page > 0 && page <= maxPage ? page : 1,
      pageSize: ADMIN_PAGE_SIZES.includes(pageSize) ? pageSize : 10,
      mode: options.modes?.find((value) => value === query.mode) ?? options.modes?.[0],
    };
  }

  const initial = readPage(router?.currentRoute.value.query ?? {});
  const filters = shallowReactive(options.blank());
  const applied = shallowRef(options.blank());
  const result = reactive({ items: [] as D['items'], ...initial, total: 0, hasMore: false });
  const loading = ref(true);
  const error = ref('');
  const revision = ref(0);
  const paging = ref(false);
  const initialLoading = computed(() => loading.value && revision.value === 0);
  const refreshing = computed(() => loading.value && revision.value > 0);
  const firstResult = computed(() => revision.value === 1);

  let requested: TableQuery<F> = { ...initial, filters: applied.value };
  let current: AbortController | undefined;

  function buildPageLocation({ page, pageSize, mode }: TablePage) {
    const route = router?.currentRoute.value;
    const query: LocationQueryRaw = {
      ...route?.query,
      page: page > 1 ? String(page) : undefined,
      pageSize: pageSize !== 10 ? String(pageSize) : undefined,
    };
    if (options.modes) {
      query.mode = mode !== options.modes[0] ? mode : undefined;
    }
    return { query, hash: route?.hash };
  }

  function buildListQuery(target: TableQuery<F>): F & TablePage {
    const { page, pageSize, mode = result.mode } = target;
    const query = { page, pageSize, ...(mode ? { mode } : {}), ...target.filters };
    if (query.from) query.from = parseBeijingDateTime(query.from).toISOString();
    if (query.to) {
      const end = parseBeijingDateTime(query.to);
      end.setUTCMilliseconds(999);
      query.to = end.toISOString();
    }
    return query;
  }

  async function fetchPage(target: TableQuery<F>): Promise<boolean> {
    current?.abort();
    const request = new AbortController();
    current = request;
    requested = target;
    loading.value = true;
    paging.value = target.paging === true;
    error.value = '';

    try {
      const { page, pageSize, mode = result.mode } = target;
      const data = await options.list(buildListQuery(target), request.signal);
      if (request.signal.aborted) return false;
      if (page > 1 && data.items.length === 0) {
        const lastPage = Math.max(1, Math.ceil(data.total / pageSize));
        if (lastPage < page) return fetchPage({ ...target, page: lastPage });
      }

      Object.assign(result, { page, pageSize, mode }, data);
      applied.value = target.filters;
      revision.value++;
      options.onLoaded(data, target.keepSelection === true);

      // 搜索、删除或空页回退改变页码时，校正当前历史记录，不重复请求。
      if (router && !target.paging) {
        const routePage = readPage(router.currentRoute.value.query);
        if (routePage.page !== page || routePage.pageSize !== pageSize) {
          void router.replace(buildPageLocation(result));
        }
      }
      return true;
    } catch (cause) {
      if (request.signal.aborted) return false;
      error.value = cause instanceof Error ? cause.message : t.value.loadFailed;
      toastError(options.errorTitle, cause);
      return false;
    } finally {
      if (current === request) {
        loading.value = false;
        paging.value = false;
      }
    }
  }

  // 翻页和切换视图共用一次导航，成功后才更新网址和表格。
  if (router) {
    onBeforeRouteUpdate(async (to, from) => {
      if (to.path !== from.path) return;
      const next = readPage(to.query);
      if (next.page === result.page && next.pageSize === result.pageSize && next.mode === result.mode) return;
      if (!await fetchPage({ ...next, filters: applied.value, paging: true })) return false;
      if (result.page !== next.page) return { ...buildPageLocation(result), replace: true };
    });
  }

  function paginate(page: number, pageSize = result.pageSize, mode = result.mode) {
    if (paging.value && page === requested.page && pageSize === requested.pageSize && mode === requested.mode) return;
    if (router) return router.push(buildPageLocation({ page, pageSize, mode }));
    return fetchPage({ page, pageSize, mode, filters: applied.value, paging: true });
  }

  function changeMode(mode: string) {
    if (mode === result.mode || !options.modes?.includes(mode)) return;
    return paginate(1, result.pageSize, mode);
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

  function retry() {
    if (requested.paging) return paginate(requested.page, requested.pageSize, requested.mode);
    return fetchPage(requested);
  }

  const signal = () => current?.signal;
  onMounted(retry);
  onBeforeUnmount(() => current?.abort());

  return {
    filters,
    applied,
    result,
    loading,
    paging,
    error,
    initialLoading,
    refreshing,
    firstResult,
    search,
    load,
    paginate,
    changeMode,
    refresh,
    retry,
    signal,
  };
}
