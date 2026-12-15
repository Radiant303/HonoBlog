import { onBeforeUnmount, onMounted, ref } from 'vue';
import { management } from '../api/management';
import type { OAuthForm, SiteConfiguration } from '../common/management';
import { UI, toastError } from '../common/ui';

export function useGeneralSettings() {
  const draft = ref<SiteConfiguration['settings']>(), oauth = ref<SiteConfiguration['oauth']>();
  const oauthForm = ref<OAuthForm>({ clientId: '', clientSecret: '', callbackUrl: '' });
  const loading = ref(false), saving = ref(false), oauthSaving = ref(false), error = ref('');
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
    } catch (cause) {
      if (controller.signal.aborted) return;
      error.value = (cause as Error).message;
      toastError('站点设置加载失败', cause);
    }
    finally { loading.value = false; }
  }
  async function save() {
    if (!draft.value || saving.value) return;
    saving.value = true; error.value = '';
    try {
      const result = await management.saveSettings(draft.value, version);
      draft.value = result.settings;
      version = result.version;
      UI.toast('常规设置已保存');
    } catch (cause) { toastError('站点设置保存失败', cause); }
    finally { saving.value = false; }
  }
  async function saveOAuth() {
    if (oauthSaving.value) return;
    oauthSaving.value = true;
    try {
      const form = oauthForm.value;
      const result = await management.saveOAuth({ clientId: form.clientId, callbackUrl: form.callbackUrl, ...(form.clientSecret ? { clientSecret: form.clientSecret } : {}) });
      syncOAuth(result);
      UI.toast('GitHub 登录配置已保存');
    } catch (cause) { toastError('登录配置保存失败', cause); }
    finally { oauthSaving.value = false; }
  }
  onMounted(load);
  onBeforeUnmount(() => controller.abort());
  return { draft, oauth, oauthForm, loading, saving, oauthSaving, error, load, save, saveOAuth };
}
