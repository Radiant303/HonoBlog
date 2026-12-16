import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
import { UI, toastError } from '../common/ui';
import { commentsApi } from '../api/comments';
import type { Comment, Comments, Order } from '../common/comments';
import { ApiRequestError } from '../common/api';

type ListAction = 'refresh' | 'more' | 'sort' | 'silent';
interface CommentListRequest {
  action: ListAction;
  sort: Order;
  controller: AbortController;
  likes: Map<number, Pick<Comment, 'liked' | 'likes'>>;
}

export function useComments(path: string) {
  const root = ref<HTMLElement>(), input = ref<HTMLTextAreaElement>(), data = ref<Comments>();
  const order = ref<Order>('desc'), draft = ref(''), preview = ref(false), reply = ref<Pick<Comment,'id'|'author'>>();
  const submitting = ref(false), authBusy = ref(false), unavailable = ref(false);
  const listRequest = shallowRef<CommentListRequest>();
  const listAction = computed(() => listRequest.value?.action === 'sort' ? listRequest.value.sort : listRequest.value?.action);
  const likingIds = ref(new Set<number>());
  const key = `blog-comment-draft:${path}`, controller = new AbortController();
  const byId = computed(() => new Map(data.value?.items.map(item => [item.id, item])));
  const threads = computed(() => {
    const groups = new Map<number, { item: Comment; parent?: Comment }[]>();
    for (const item of byId.value.values()) {
      if (!groups.has(item.rootId)) groups.set(item.rootId, []);
      groups.get(item.rootId)!.push({ item, parent: item.parentId ? byId.value.get(item.parentId) : undefined });
    }
    const result = [...groups.values()];
    if (order.value === 'hot') {
      result.sort((a, b) => {
        const left = a[0]!.item, right = b[0]!.item;
        return right.likes - left.likes || right.createdAt.localeCompare(left.createdAt) || right.id - left.id;
      });
    }
    return result;
  });
  async function load(action: ListAction = 'silent', sort = listRequest.value?.sort ?? order.value) {
    const previous = listRequest.value;
    if (controller.signal.aborted || (action !== 'silent' && previous?.action === action && previous.sort === sort)) return;
    const page = action === 'more' && data.value ? data.value.page + 1 : 1;
    // 发布、退出后静默更新列表，沿用用户最新选择的排序，旧响应不能覆盖新列表。
    previous?.controller.abort();
    const request: CommentListRequest = { action, sort, controller: new AbortController(), likes: new Map() };
    const { signal } = request.controller;
    listRequest.value = request;
    try {
      const next = await commentsApi.list(path, sort, page, signal);
      if (signal.aborted) return;
      // 列表响应可能早于点赞写入生成，保留请求期间已确认的结果。
      if (next.viewer?.login === data.value?.viewer?.login) {
        for (const item of next.items) {
          const change = request.likes.get(item.id);
          if (change) Object.assign(item, change);
        }
      }
      if (page > 1 && data.value) next.items = [...new Map([...data.value.items,...next.items].map(row => [row.id,row])).values()];
      data.value = next; unavailable.value = false; order.value = sort;
    } catch (error) {
      if (signal.aborted) return;
      if (error instanceof ApiRequestError && error.status === 404) { data.value = undefined; unavailable.value = true; }
      if (!unavailable.value) toastError('评论加载失败',error);
    } finally {
      if (listRequest.value === request) listRequest.value = undefined;
    }
  }
  async function login() {
    if (authBusy.value || submitting.value || !data.value) return;
    if (data.value?.needsSetup) { UI.toast('站点尚未初始化',{type:'warning',description:'请联系管理员'}); return; }
    authBusy.value = true;
    try {
      const { authorizationUrl } = await commentsApi.login(path);
      if (controller.signal.aborted) return;
      if (draft.value || reply.value) {
        try { sessionStorage.setItem(key,JSON.stringify({ value:draft.value, reply:reply.value, time:Date.now() })); }
        catch { UI.toast('评论草稿暂存失败',{type:'error',description:'请复制内容再登录'}); return; }
      }
      location.assign(authorizationUrl);
    } catch (error) { toastError('评论登录失败',error); } finally { authBusy.value = false; }
  }
  async function logout() {
    if (authBusy.value || submitting.value) return;
    authBusy.value = true;
    try {
      await commentsApi.logout();
      if (controller.signal.aborted) return;
      if (data.value) {
        data.value.viewer = null;
        for (const item of data.value.items) item.liked = false;
      }
    }
    catch (error) { toastError('退出登录失败',error); return; }
    finally { authBusy.value = false; }
    await load();
  }
  async function submit() {
    if (submitting.value || authBusy.value || !data.value) return;
    if (!data.value.viewer && data.value.requireLogin) return login();
    if (!draft.value.trim()) { UI.toast('评论内容不能为空',{type:'warning'}); input.value?.focus(); return; }
    submitting.value = true;
    try {
      const { status } = await commentsApi.submit(path,draft.value.trim(),reply.value?.id ?? null);
      if (controller.signal.aborted) return;
      draft.value = ''; preview.value = false; reply.value = undefined;
      if (status === 'pending') { UI.toast('评论已提交',{type:'warning',description:'等待审核'}); return; }
      UI.toast('评论已发布');
    } catch (error) {
      if (controller.signal.aborted) return;
      if (error instanceof ApiRequestError && error.status === 401 && data.value) {
        listRequest.value?.controller.abort();
        data.value.viewer = null; data.value.requireLogin = true;
      }
      toastError('评论提交失败',error);
      return;
    } finally { submitting.value = false; }
    await load();
  }
  async function like(id: number) {
    const row = byId.value.get(id);
    if (!row || authBusy.value || likingIds.value.has(id) || controller.signal.aborted) return;
    const liked = !row.liked, viewer = data.value?.viewer?.login;
    likingIds.value.add(id);
    try {
      const result = await commentsApi.like(id, liked, controller.signal);
      if (controller.signal.aborted || viewer !== data.value?.viewer?.login) return;
      const current = byId.value.get(id);
      if (current) Object.assign(current, result);
      listRequest.value?.likes.set(id, result);
    } catch (error) {
      if (!controller.signal.aborted) toastError(liked ? '评论点赞失败' : '取消点赞失败', error);
    } finally { likingIds.value.delete(id); }
  }
  function respond(item?: Comment) {
    if (submitting.value || authBusy.value) return;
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
  onBeforeUnmount(() => { observer?.disconnect(); listRequest.value?.controller.abort(); controller.abort(); });
  return { root, input, data, order, draft, preview, reply, submitting, authBusy, listAction, likingIds,
    threads, unavailable, load, login, logout, submit, like, respond };
}
