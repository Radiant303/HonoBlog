import { adminMessages as t } from "../common/i18n/admin";
import { onBeforeUnmount, ref, watch } from 'vue';
import { toastError } from '../common/ui';
import { getOverview } from '../api/overview';
import type { Overview, Range } from '../common/overview';

export function useOverview() {
  const range = ref<Range>('month'), data = ref<Overview>();
  const loading = ref(false), error = ref('');
  let current: AbortController | undefined;
  async function load() {
    current?.abort();
    // 切回当前展示的区间时，只需取消在途请求。
    if (data.value?.range === range.value) {
      loading.value = false;
      return;
    }
    const controller = current = new AbortController();
    loading.value = true; error.value = '';
    try {
      const response = await getOverview(range.value, controller.signal);
      if (!controller.signal.aborted) data.value = response;
    } catch(cause) {
      if (controller.signal.aborted) return;
      if (data.value) range.value = data.value.range;
      else error.value = (cause as Error).message;
      toastError(t.value.statsFailed, cause);
    } finally {
      if (!controller.signal.aborted) loading.value = false;
    }
  }
  watch(range,load,{immediate:true});
  onBeforeUnmount(()=>current?.abort());
  return { data, loading, error, range, load };
}
