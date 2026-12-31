import { onBeforeUnmount, onMounted, ref } from 'vue';
import { adminLocale, adminMessages as t } from '../common/i18n/admin';
import { resolveLocale } from '../common/i18n';
import { management } from '../api/management';
import { ApiRequestError } from '../common/api';
import type { OAuthForm, SiteConfiguration } from '../common/management';
import { UI, toastError } from '../common/ui';

export function useGeneralSettings() {
  const draft = ref<SiteConfiguration['settings']>(), oauth = ref<SiteConfiguration['oauth']>();
  const oauthForm = ref<OAuthForm>({ clientId: '', clientSecret: '', callbackUrl: '' });
  const saving = ref(false), oauthSaving = ref(false), error = ref('');
  let controller: AbortController | undefined;
  let version = 0;
  function syncOAuth(status: SiteConfiguration['oauth']) {
    oauth.value = status;
    oauthForm.value = { clientId: status.clientId ?? '', clientSecret: '',
      callbackUrl: status.callbackUrl ?? `${typeof location === 'undefined' ? '' : location.origin}/api/auth/github/callback` };
  }
  async function load() {
    if (controller || draft.value) return;
    const active = controller = new AbortController();
    const timer = setTimeout(() => active.abort(), 15_000);
    error.value = '';
    try {
      const result = await management.settings(active.signal).catch(cause => {
        if (active.signal.aborted || !(cause instanceof ApiRequestError) || cause.code !== 'INVALID_SETTINGS') throw cause;
        return management.settings(active.signal);
      });
      if (controller !== active) return;
      syncOAuth(result.oauth);
      version = result.version;
      draft.value = result.settings;
      adminLocale.value = resolveLocale(result.settings.language);
    } catch (cause) {
      if (controller !== active) return;
      error.value = active.signal.aborted ? t.value.settingsTimeout : (cause as Error).message || t.value.settingsLoadFailed;
    } finally {
      clearTimeout(timer);
      if (controller === active) controller = undefined;
    }
  }
  async function save() {
    if (!draft.value || saving.value) return;
    saving.value = true; error.value = '';
    try {
      const result = await management.saveSettings(draft.value, version);
      draft.value = result.settings;
      adminLocale.value = resolveLocale(result.settings.language);
      version = result.version;
      UI.toast(t.value.settingsSaved);
    } catch (cause) { toastError(t.value.settingsSaveFailed, cause); }
    finally { saving.value = false; }
  }
  async function saveOAuth() {
    if (!oauth.value || oauthSaving.value) return;
    oauthSaving.value = true;
    try {
      const form = oauthForm.value;
      const result = await management.saveOAuth({ clientId: form.clientId, callbackUrl: form.callbackUrl, ...(form.clientSecret ? { clientSecret: form.clientSecret } : {}) });
      syncOAuth(result);
      UI.toast(t.value.oauthSaved);
    } catch (cause) { toastError(t.value.oauthSaveFailed, cause); }
    finally { oauthSaving.value = false; }
  }
  onMounted(load);
  onBeforeUnmount(() => { controller?.abort(); controller = undefined; });
  return { draft, oauth, oauthForm, saving, oauthSaving, error, load, save, saveOAuth };
}
