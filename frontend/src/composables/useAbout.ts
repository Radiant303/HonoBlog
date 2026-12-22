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
    return window.confirm('关于内容尚未保存，确认离开？');
  });

  async function persist(shouldSave = false): Promise<void> {
    const currentDraft = draft.value;
    if (busy.value || (shouldSave && !currentDraft)) return;

    busy.value = true;
    error.value = '';
    try {
      const response = shouldSave && currentDraft
        ? await management.saveAbout(currentDraft)
        : await management.about(controller.signal);
      const { contentHtml, ...page } = response;
      snapshot.value = { contentMarkdown: page.contentMarkdown, contentHtml };
      saved.value = JSON.stringify(page);
      draft.value = page;
      if (shouldSave) UI.toast('关于内容已更新');
    } catch (cause) {
      if (controller.signal.aborted) return;
      if (!shouldSave) {
        error.value = cause instanceof Error ? cause.message : '关于内容加载失败';
      }
      toastError(shouldSave ? '关于内容保存失败' : '关于内容加载失败', cause);
    } finally {
      busy.value = false;
    }
  }

  onMounted(() => {
    window.addEventListener('beforeunload', leave);
    void persist();
  });
  onBeforeUnmount(() => {
    window.removeEventListener('beforeunload', leave);
    controller.abort();
  });

  return { draft, ...preview, error, busy, persist };
}
