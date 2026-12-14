import { onBeforeUnmount, onMounted, ref } from 'vue';
import { management } from '../api/management';
import type { SiteConfiguration } from '../common/management';
import { useNotice } from './useNotice';

export function useGeneralSettings() {
  const draft = ref<SiteConfiguration['settings']>(), oauth = ref<SiteConfiguration['oauth']>();
  const loading = ref(false), saving = ref(false), error = ref('');
  const { notice, notify } = useNotice();
  const controller = new AbortController();
  let version = 0;
  async function load() {
    if (loading.value || draft.value) return;
    loading.value = true; error.value = '';
    try {
      const result = await management.settings(controller.signal);
      draft.value = result.settings;
      oauth.value = result.oauth;
      version = result.version;
    } catch (cause) { error.value = (cause as Error).message; }
    finally { loading.value = false; }
  }
  async function save() {
    if (!draft.value || saving.value) return;
    saving.value = true; error.value = ''; notice.value = '';
    try {
      const result = await management.saveSettings(draft.value, version);
      draft.value = result.settings;
      version = result.version;
      notify('常规设置已保存，公开页面已更新。');
    } catch (cause) { error.value = (cause as Error).message; }
    finally { saving.value = false; }
  }
  onMounted(load);
  onBeforeUnmount(() => controller.abort());
  return { draft, oauth, loading, saving, error, notice, load, save };
}
