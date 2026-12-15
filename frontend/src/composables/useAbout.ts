import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';
import { postsApi } from '../admin/api';
import { management } from '../api/management';
import type { AboutForm } from '../common/management';
import { UI, toastError } from '../common/ui';

export function useAbout() {
  const draft=ref<AboutForm>(), saved=ref(''), preview=ref(''), previewError=ref(''), error=ref(''), busy=ref(false);
  const controller=new AbortController();
  const dirty=computed(()=>!!draft.value && saved.value!==JSON.stringify(draft.value));
  function leave(event:BeforeUnloadEvent) { if (dirty.value) {event.preventDefault();event.returnValue='';} }
  onBeforeRouteLeave(()=>!busy.value && (!dirty.value || window.confirm('关于内容尚未保存，确认离开？')));
  watch(()=>draft.value?.contentMarkdown,(text,_,cleanup)=>{
    previewError.value='';
    if (!text) { preview.value=''; return; }
    const active=new AbortController();
    const timer=setTimeout(async()=>{
      try { const data=await postsApi.preview(text,active.signal); if(!active.signal.aborted) preview.value=data.contentHtml; }
      catch(e) { if (!active.signal.aborted) previewError.value=(e as Error).message; }
    },230);
    cleanup(()=>{clearTimeout(timer); active.abort();});
  });
  async function persist(save=false) {
    if (busy.value) return;
    busy.value=true; error.value='';
    try {
      const page=save?await management.saveAbout(draft.value!):await management.about(controller.signal);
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
  return {draft,preview,previewError,error,busy,persist};
}
