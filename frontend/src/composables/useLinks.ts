import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { management } from '../api/management';
import type { LinkDraft, LinkKind, LinkRecord } from '../common/management';
import { UI, toastError } from '../common/ui';

export function useLinks(kind:LinkKind) {
  const label=kind==='projects'?'项目':'友链', imageLabel=kind==='projects'?'封面':'头像';
  const records=ref<LinkRecord[]>([]), page=ref(1), more=ref(false), loading=ref(true), error=ref('');
  const editing=ref<LinkDraft>(), id=ref(0), removing=ref<LinkRecord>(), busy=ref(false);
  const preview=computed(()=>/^https?:\/\/|^\/(?!\/)/i.test(editing.value?.image??'')?editing.value?.image:'');
  let request:AbortController|undefined;
  let requestedPage = 1;
  async function load(n=requestedPage) {
    requestedPage = n;
    request?.abort(); const active=request=new AbortController(); loading.value=true; error.value='';
    try {
      const res=await management.list(kind,n,active.signal);
      if (active.signal.aborted) return;
      if (n>1 && !res.items.length) return void load(n-1);
      records.value=res.items; page.value=n; more.value=res.hasMore;
    } catch (e) { if (!active.signal.aborted) { error.value=(e as Error).message; toastError(label+'列表加载失败', e); } }
    finally { if (active===request) loading.value=false; }
  }
  function edit(row?:LinkRecord) {
    id.value=row?.id??0;
    editing.value={ title:row?.title??'',image:row?.image??'',description:row?.description??'',link:row?.link??'',
      sortOrder:row?.sortOrder??0,visible:row?.visible??true,version:row?.version };
  }
  async function commit(row?:LinkRecord,remove=false) {
    if (busy.value) return;
    busy.value=true; error.value='';
    try {
      if (row) await management.change(kind,row,remove);
      else await management.saveLink(kind,id.value,editing.value!);
      UI.toast(label+(remove?'已删除':row?row.visible?'已隐藏':'已展示':id.value?'已更新':'已添加'), { description: row?.title ?? editing.value?.title });
      editing.value=undefined; removing.value=undefined;
      await load(!row && !id.value?1:page.value);
    } catch (e) {
      toastError(label+(remove?'删除失败':'保存失败'), e);
      removing.value=undefined;
    } finally { busy.value=false; }
  }
  onMounted(()=>load()); onBeforeUnmount(()=>request?.abort());
  return {label,imageLabel,records,page,more,loading,error,editing,id,removing,busy,preview,load,edit,commit};
}
