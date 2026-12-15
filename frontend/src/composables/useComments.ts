import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { UI, toastError } from '../common/ui';
import { commentsApi } from '../api/comments';
import type { Comment, Comments, Order } from '../common/comments';
import { ApiRequestError } from '../common/api';

export function useComments(path: string) {
  const root = ref<HTMLElement>(), input = ref<HTMLTextAreaElement>(), data = ref<Comments>();
  const order = ref<Order>('desc'), draft = ref(''), preview = ref(false), reply = ref<Pick<Comment,'id'|'author'>>();
  const busy = ref(false), loading = ref(false), unavailable = ref(false);
  const key = `blog-comment-draft:${path}`, controller = new AbortController();
  const threads = computed(() => {
    const rows = data.value?.items ?? [], byId = new Map(rows.map(item => [item.id,item]));
    const groups = new Map<number, (Comment & { parent?: Pick<Comment, 'author' | 'profileUrl'> })[]>();
    for (const item of rows) {
      if (!groups.has(item.rootId)) groups.set(item.rootId,[]);
      groups.get(item.rootId)!.push({ ...item, parent:item.parentId ? byId.get(item.parentId) : undefined });
    }
    return [...groups.values()];
  });
  async function load(page = 1, sort = order.value) {
    if (loading.value || busy.value || controller.signal.aborted) return;
    loading.value = true;
    try {
      const next = await commentsApi.list(path,sort,page,controller.signal);
      if (page > 1 && data.value) next.items = [...new Map([...data.value.items,...next.items].map(row => [row.id,row])).values()];
      data.value = next; unavailable.value = false; order.value = sort;
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 404) { data.value = undefined; unavailable.value = true; }
      if (!controller.signal.aborted && !unavailable.value) toastError('评论加载失败',error);
    } finally { loading.value = false; }
  }
  async function login() {
    if (busy.value || loading.value) return;
    if (data.value?.needsSetup) { UI.toast('站点尚未初始化',{type:'warning',description:'请联系管理员'}); return; }
    busy.value = true;
    try {
      const { authorizationUrl } = await commentsApi.login(path);
      if (controller.signal.aborted) return;
      if (draft.value || reply.value) {
        try { sessionStorage.setItem(key,JSON.stringify({ value:draft.value, reply:reply.value, time:Date.now() })); }
        catch { UI.toast('评论草稿暂存失败',{type:'error',description:'请复制内容再登录'}); return; }
      }
      location.assign(authorizationUrl);
    } catch (error) { toastError('评论登录失败',error); } finally { busy.value = false; }
  }
  async function logout() {
    if (busy.value || loading.value) return;
    busy.value = true;
    try { await commentsApi.logout(); data.value = undefined; busy.value = false; await load(); }
    catch (error) { toastError('退出登录失败',error); } finally { busy.value = false; }
  }
  async function submit() {
    if (busy.value || loading.value || !data.value) return;
    if (!data.value.viewer && data.value.requireLogin) return login();
    if (!draft.value.trim()) { UI.toast('评论内容不能为空',{type:'warning'}); input.value?.focus(); return; }
    busy.value = true;
    try {
      const { status } = await commentsApi.submit(path,draft.value.trim(),reply.value?.id ?? null);
      draft.value = ''; preview.value = false; reply.value = undefined;
      if (status === 'pending') UI.toast('评论已提交',{type:'warning',description:'等待审核'});
      else { UI.toast('评论已发布'); busy.value = false; await load(); }
    } catch (error) {
      if (error instanceof ApiRequestError && error.status === 401) { data.value.viewer = null; data.value.requireLogin = true; }
      toastError('评论提交失败',error);
    } finally { busy.value = false; }
  }
  async function like(item: Comment) {
    const row = data.value?.items.find(c => c.id === item.id);
    if (!row || busy.value || loading.value) return;
    busy.value = true;
    try {
      Object.assign(row,await commentsApi.like(row.id,!row.liked));
      if (order.value === 'hot' && !row.parentId) { busy.value = false; await load(); }
    } catch (error) { toastError(row.liked?'取消点赞失败':'评论点赞失败',error); } finally { busy.value = false; }
  }
  function respond(item?: Comment) {
    if (busy.value) return;
    reply.value = item && { id:item.id, author:item.author };
    input.value?.focus(); input.value?.scrollIntoView?.({ block:'center' });
  }
  let observer: IntersectionObserver | undefined;
  onMounted(() => {
    try {
      const raw = sessionStorage.getItem(key); sessionStorage.removeItem(key);
      const saved = raw && JSON.parse(raw);
      if (saved && typeof saved.value === 'string' && Date.now()-saved.time < 900000) { draft.value = saved.value; reply.value = saved.reply; }
    } catch { /* Storage can be unavailable. */ }
    if (location.hash === '#comments' || !window.IntersectionObserver) { void load(); return; }
    observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) { observer?.disconnect(); void load(); }
    }, {rootMargin:'100px'});
    if (root.value) observer.observe(root.value);
  });
  onBeforeUnmount(() => { observer?.disconnect(); controller.abort(); });
  return { root,input,data,order,draft,preview,reply,busy,loading,threads,unavailable,load,login,logout,submit,like,respond };
}
