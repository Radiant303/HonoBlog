import { adminMessages as t } from "../common/i18n/admin";
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';
import { useMarkdownPreview } from './useMarkdownPreview';
import { management } from '../api/management';
import type { AboutForm } from '../common/management';
import { UI, toastError } from '../common/ui';

export function useAbout() {
  const draft = ref<AboutForm>();
  const saved = ref('');
  const error = ref('');
  const busy = ref(false);
  const snapshot = shallowRef<{ contentMarkdown: string; contentHtml: string }>();
  const preview = useMarkdownPreview(() => draft.value?.contentMarkdown ?? '', () => snapshot.value);
  const controller = new AbortController();
  const dirty = computed(() => draft.value !== undefined && saved.value !== JSON.stringify(draft.value));

  function leave(event: BeforeUnloadEvent): void {
    if (dirty.value) {
      event.preventDefault();
      event.returnValue = '';
    }
  }

  onBeforeRouteLeave(() => {
    if (!draft.value) return true;
    if (busy.value) return false;
    if (!dirty.value) return true;
    return window.confirm(t.value.leaveAbout);
  });

  function syncSavedPage(response: AboutForm & { contentHtml: string }): void {
    const { contentHtml, ...page } = response;
    snapshot.value = { contentMarkdown: page.contentMarkdown, contentHtml };
    saved.value = JSON.stringify(page);
    draft.value = page;
  }

  async function loadAbout(): Promise<void> {
    if (busy.value) return;

    busy.value = true;
    error.value = '';
    try {
      const response = await management.about(controller.signal);
      syncSavedPage(response);
    } catch (cause) {
      if (controller.signal.aborted) return;
      error.value = cause instanceof Error ? cause.message : t.value.aboutLoadFailed;
      toastError(t.value.aboutLoadFailed, cause);
    } finally {
      busy.value = false;
    }
  }

  async function saveAbout(): Promise<void> {
    const currentDraft = draft.value;
    if (busy.value || !currentDraft) return;

    busy.value = true;
    error.value = '';
    try {
      const response = await management.saveAbout(currentDraft);
      syncSavedPage(response);
      UI.toast(t.value.aboutSaved);
    } catch (cause) {
      if (controller.signal.aborted) return;
      toastError(t.value.aboutSaveFailed, cause);
    } finally {
      busy.value = false;
    }
  }

  onMounted(() => {
    window.addEventListener('beforeunload', leave);
    void loadAbout();
  });
  onBeforeUnmount(() => {
    window.removeEventListener('beforeunload', leave);
    controller.abort();
  });

  return { draft, ...preview, error, busy, loadAbout, saveAbout };
}
