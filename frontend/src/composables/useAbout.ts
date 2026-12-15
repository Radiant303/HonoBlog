import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';
import { useMarkdownPreview } from './useMarkdownPreview';
import { management } from '../api/management';
import type { AboutForm } from '../common/management';
import { UI, toastError } from '../common/ui';

export function useAbout() {
  const draft=ref<AboutForm>(), saved=ref(''), error=ref(''), busy=ref(false);
  const snapshot = shallowRef<{ contentMarkdown: string; contentHtml: string }>();
  const preview = useMarkdownPreview(() => draft.value?.contentMarkdown ?? '', () => snapshot.value);
  const controller=new AbortController();
  const dirty=computed(()=>!!draft.value && saved.value!==JSON.stringify(draft.value));
  function leave(event:BeforeUnloadEvent) { if (dirty.value) {event.preventDefault();event.returnValue='';} }
  onBeforeRouteLeave(()=>!draft.value || (!busy.value && (!dirty.value || window.confirm('关于内容尚未保存，确认离开？'))));
  async function persist(save=false) {
    if (busy.value || (save && !draft.value)) return;
    busy.value=true; error.value='';
    try {
      const { contentHtml, ...page } = save?await management.saveAbout(draft.value!):await management.about(controller.signal);
      snapshot.value = { contentMarkdown: page.contentMarkdown, contentHtml };
      saved.value=JSON.stringify(page); draft.value=page;
      if(save) UI.toast('关于内容已更新');
    } catch(e) {
      if (controller.signal.aborted) return;
      if (!save) error.value=(e as Error).message;
      toastError(save ? '关于内容保存失败' : '关于内容加载失败', e);
    } finally { busy.value=false; }
  }
  onMounted(()=>{window.addEventListener('beforeunload',leave); void persist();});
  onBeforeUnmount(()=>{window.removeEventListener('beforeunload',leave); controller.abort();});
  return {draft,...preview,error,busy,persist};
}
