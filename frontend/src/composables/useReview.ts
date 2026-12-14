import { ref, reactive, onBeforeUnmount, onMounted } from 'vue';
import { reviewApi } from '../api/review';
import { copyText } from '../utils/clipboard';
import type { ManagedComment } from '../common/comments';
import { useNotice } from './useNotice';
export const pending = ref(0);
let counterRequest = 0;
export async function refreshPending() {
  const current = ++counterRequest;
  try { const result = await reviewApi.pending(); if (current === counterRequest) pending.value = result.pending; }
  catch { if (current === counterRequest) pending.value = 0; }
}
const blank = () => ({author:'',article:'',content:'',status:'',from:'',to:''});
export function useReview() {
  const filters = reactive(blank()), applied = ref(blank());
  const result = reactive({ items:[] as ManagedComment[], page:1,pageSize:10,total:0,hasMore:false });
  const loading = ref(false), busy = ref(false), error = ref(''), selected = ref<number[]>([]);
  const detail = ref<ManagedComment>(), deleting = ref<ManagedComment[]>([]);
  const {notice,notify} = useNotice();
  let current:AbortController|undefined;
  async function load(page=result.page) {
    current?.abort(); const request = current = new AbortController();
    loading.value = true; error.value = '';
    const params = new URLSearchParams({page:String(page),pageSize:String(result.pageSize)});
    for (const [key,value] of Object.entries(applied.value)) {
      if (!value) continue;
      if (key==='from'||key==='to') { const d=new Date(value); if(key==='to') d.setMilliseconds(999); params.set(key,d.toISOString()); }
      else params.set(key,value);
    }
    try {
      const data = await reviewApi.list(params,request.signal);
      if (request.signal.aborted) return;
      if (page>1 && !data.items.length) { await load(Math.max(1,Math.ceil(data.total/result.pageSize))); return; }
      Object.assign(result,data); pending.value = data.pending; counterRequest++; selected.value = [];
    } catch (e) { if (!request.signal.aborted) error.value = (e as Error).message; }
    finally { if (request === current) loading.value = false; }
  }
  function search(reset=false) { if (reset) Object.assign(filters,blank()); applied.value={...filters}; void load(1); }
  async function review(items:ManagedComment[],status:'approved'|'spam'|'deleted') {
    if (busy.value || loading.value) return;
    busy.value=true; error.value='';
    try {
      const res = await reviewApi.review(items,status); pending.value=res.pending; counterRequest++;
      notice.value=''; deleting.value=[]; detail.value=undefined;
      notify(status==='deleted'?`已删除 ${res.updated} 条评论`:status==='spam'?'评论已屏蔽':items[0]?.status==='spam'?'评论已恢复':'评论已通过');
      await load();
    } catch (e) { error.value=(e as Error).message; deleting.value=[]; }
    finally { busy.value=false; }
  }
  async function copy(row:ManagedComment) {
    if (busy.value) return;
    busy.value=true;
    try { await copyText(row.content); notify('评论内容已复制到剪贴板'); } catch { notify('复制失败，请重试'); }
    finally { busy.value=false; }
  }
  onMounted(() => load()); onBeforeUnmount(() => current?.abort());
  return { filters,result,selected,detail,deleting,busy,loading,error,notice,copy,review,search,load };
}
