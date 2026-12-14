import { onBeforeUnmount, onMounted, ref } from 'vue';
import { management } from '../api/management';
import type { OAuthForm, SiteConfiguration } from '../common/management';
import { useNotice } from './useNotice';

export function useGeneralSettings() {
  const draft = ref<SiteConfiguration['settings']>(), oauth = ref<SiteConfiguration['oauth']>();
  const oauthForm = ref<OAuthForm>({ clientId: '', clientSecret: '', callbackUrl: '' });
  const loading = ref(false), saving = ref(false), oauthSaving = ref(false), error = ref(''), oauthError = ref('');
  const { notice, notify } = useNotice();
  const controller = new AbortController();
  let version = 0;
  function syncOAuth(status: SiteConfiguration['oauth']) {
    oauth.value = status;
    oauthForm.value = { clientId: status.clientId ?? '', clientSecret: '',
      callbackUrl: status.callbackUrl ?? `${typeof location === 'undefined' ? '' : location.origin}/api/auth/github/callback` };
  }
  async function load() {
    if (loading.value || draft.value) return;
    loading.value = true; error.value = '';
    try {
      const result = await management.settings(controller.signal);
      draft.value = result.settings;
      syncOAuth(result.oauth);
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
  async function saveOAuth() {
    if (oauthSaving.value) return;
    oauthSaving.value = true; oauthError.value = ''; notice.value = '';
    try {
      const form = oauthForm.value;
      const result = await management.saveOAuth({ clientId: form.clientId, callbackUrl: form.callbackUrl, ...(form.clientSecret ? { clientSecret: form.clientSecret } : {}) });
      syncOAuth(result);
      notify('GitHub 登录配置已保存到 SQLite。');
    } catch (cause) { oauthError.value = (cause as Error).message; }
    finally { oauthSaving.value = false; }
  }
  onMounted(load);
  onBeforeUnmount(() => controller.abort());
  return { draft, oauth, oauthForm, loading, saving, oauthSaving, error, oauthError, notice, load, save, saveOAuth };
}
