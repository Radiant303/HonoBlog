import { ref, reactive, onBeforeUnmount, onMounted } from 'vue';
import { reviewApi } from '../api/review';
import { copyText } from '../utils/clipboard';
import type { ManagedComment } from '../common/comments';
import { UI, toastError } from '../common/ui';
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
    } catch (e) { if (!request.signal.aborted) { error.value=(e as Error).message; toastError('评论列表加载失败',e); } }
    finally { if (request === current) loading.value = false; }
  }
  function search(reset=false) { if (reset) Object.assign(filters,blank()); applied.value={...filters}; void load(1); }
  async function review(items:ManagedComment[],status:'approved'|'spam'|'deleted') {
    if (busy.value || loading.value) return;
    busy.value=true; error.value='';
    try {
      const res = await reviewApi.review(items,status); pending.value=res.pending; counterRequest++;
      deleting.value=[]; detail.value=undefined;
      UI.toast(status==='deleted'?'评论已删除':status==='spam'?'评论已屏蔽':items[0]?.status==='spam'?'评论已恢复':'评论已通过', {description: res.updated>1 ? '共 '+res.updated+' 条评论' : undefined});
      await load();
    } catch (e) { toastError(status==='deleted'?'评论删除失败':'评论审核失败',e); deleting.value=[]; }
    finally { busy.value=false; }
  }
  async function copy(row:ManagedComment) {
    if (busy.value) return;
    busy.value=true;
    try { await copyText(row.content); UI.toast('评论内容已复制'); } catch (cause) { toastError('评论复制失败', cause); }
    finally { busy.value=false; }
  }
  onMounted(() => load()); onBeforeUnmount(() => current?.abort());
  return { filters,result,selected,detail,deleting,busy,loading,error,copy,review,search,load };
}
