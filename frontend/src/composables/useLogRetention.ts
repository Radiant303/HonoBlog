import { adminMessages as t } from "../common/i18n/admin";
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { getRetention, saveRetention } from '../api/overview';
import type { LogRetention } from '../common/overview';
import { UI } from '../common/ui';

export function useLogRetention() {
  const draft = ref<LogRetention>();
  const error = ref(''), saving = ref(false), confirming = ref(false);
  const lifetime = new AbortController();
  async function load() {
    error.value = '';
    try { draft.value = await getRetention(lifetime.signal); }
    catch (cause) { error.value = (cause as Error).message; }
  }
  async function save() {
    if (!draft.value || saving.value) return;
    saving.value = true;
    error.value = '';
    try {
      draft.value = await saveRetention(draft.value);
      if (!lifetime.signal.aborted) UI.toast(t.value.retentionSaved);
    } catch (cause) { error.value = (cause as Error).message; }
    finally { saving.value = confirming.value = false; }
  }
  onMounted(load);
  onBeforeUnmount(() => lifetime.abort());
  return { draft, error, saving, confirming, load, save };
}
