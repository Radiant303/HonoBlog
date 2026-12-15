import { ref, reactive, onBeforeUnmount, onMounted } from 'vue';
import { reviewApi } from '../api/review';
import { copyText } from '../utils/clipboard';
import type { ManagedComment } from '../common/comments';
import { ApiRequestError } from '../common/api';
import { UI, toastError } from '../common/ui';
export const pending = ref(0);
let counterRequest = 0;
export async function refreshPending() {
  const current = ++counterRequest;
  try { const result = await reviewApi.pending(); if (current === counterRequest) pending.value = result.pending; }
  catch { if (current === counterRequest) pending.value = 0; }
}
const blank = () => ({author:'',article:'',content:'',status:'',from:'',to:''});
type ReviewStatus = ManagedComment['status'] | 'deleted';
export function useReview() {
  const filters = reactive(blank()), applied = ref(blank());
  const result = reactive({ items:[] as ManagedComment[], page:1,pageSize:10,total:0,hasMore:false });
  const loading = ref(false), busy = ref(false), error = ref(''), selected = ref<number[]>([]);
  const detail = ref<ManagedComment>(), deleting = ref<ManagedComment[]>([]);
  let current:AbortController|undefined;
  let requestedPage = 1;
  async function load(page=result.page, keepRows=false) {
    current?.abort(); const request = current = new AbortController();
    requestedPage = page;
    loading.value = !keepRows; error.value = '';
    const params = new URLSearchParams({page:String(page),pageSize:String(result.pageSize)});
    for (const [key,value] of Object.entries(applied.value)) {
      if (!value) continue;
      if (key==='from'||key==='to') { const d=new Date(value); if(key==='to') d.setMilliseconds(999); params.set(key,d.toISOString()); }
      else params.set(key,value);
    }
    try {
      const data = await reviewApi.list(params,request.signal);
      if (request.signal.aborted) return;
      if (page>1 && !data.items.length) { await load(Math.max(1,Math.ceil(data.total/result.pageSize)),keepRows); return; }
      Object.assign(result,data); pending.value = data.pending; counterRequest++;
      selected.value = keepRows ? selected.value.filter(id => data.items.some(row => row.id === id)) : [];
      if (detail.value) detail.value = result.items.find(row => row.id === detail.value?.id);
    } catch (e) { if (!request.signal.aborted) { error.value=(e as Error).message; toastError('评论列表加载失败',e); } }
    finally { if (request === current) loading.value = false; }
  }
  function search(reset=false) { if (reset) Object.assign(filters,blank()); applied.value={...filters}; void load(1); }
  async function applyReview(items: ManagedComment[], status: ReviewStatus) {
    const ids = new Set(items.map(item => item.id));
    const remove = status === 'deleted' || (applied.value.status !== '' && applied.value.status !== status);
    if (remove) {
      const total = result.total - ids.size;
      const page = Math.min(result.page, Math.max(1, Math.ceil(total / result.pageSize)));
      // 补行或退回上一页时保留现有行，避免滚动跳动或短暂显示空表。
      if (result.hasMore || page !== result.page) {
        await load(page, true);
        if (!error.value) return;
        // 补位失败也要保留服务端已确认的审核结果。
      }
      result.items = result.items.filter(row => !ids.has(row.id));
      result.total = total;
      result.hasMore = total > result.page * result.pageSize;
      selected.value = selected.value.filter(id => !ids.has(id));
      if (detail.value && ids.has(detail.value.id)) detail.value = undefined;
    }
    for (const row of result.items) {
      if (ids.has(row.id) && status !== 'deleted') {
        row.status = status;
        row.version++;
      }
      if (row.parentId && ids.has(row.parentId)) {
        if (status === 'deleted') {
          row.parentAuthor = row.parentExcerpt = row.parentStatus = null;
        } else row.parentStatus = status;
      }
    }
  }
  async function review(items:ManagedComment[],status:ReviewStatus) {
    if (busy.value || loading.value) return;
    const source = current;
    busy.value=true; error.value='';
    try {
      const res = await reviewApi.review(items,status); pending.value=res.pending; counterRequest++;
      deleting.value=[];
      UI.toast(status==='deleted'?'评论已删除':status==='spam'?'评论已屏蔽':items[0]?.status==='spam'?'评论已恢复':'评论已通过', {description: res.updated>1 ? '共 '+res.updated+' 条评论' : undefined});
      if (current?.signal.aborted) return;
      // 审核期间如已切换筛选或页码，不把旧页的变更套到新结果上。
      if (current !== source) await load(requestedPage, !loading.value);
      else await applyReview(items, status);
    } catch (e) {
      toastError(status==='deleted'?'评论删除失败':'评论审核失败',e);
      deleting.value=[];
      if (e instanceof ApiRequestError && e.status === 409 && current === source && !current?.signal.aborted) {
        await load(result.page, true);
      }
    }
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
