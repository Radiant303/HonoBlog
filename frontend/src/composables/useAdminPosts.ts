import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { postsApi } from '../admin/api';
import type { Post, Taxonomy } from '../admin/types';
import { ApiRequestError } from '../common/api';
import { UI, toastError } from '../common/ui';
import { copyText } from '../utils/clipboard';
import { useAdminTable } from './useAdminTable';

export function useAdminPosts() {
  const selected = ref(new Set<number>()), deleting = ref<Post[]>([]), busy = ref(false);
  const categories = ref<Taxonomy[]>([]);
  const action = ref<{ post: Post; kind: 'restore' | 'purge'; slug: string }>();
  const actionError = ref('');
  const lifetime = new AbortController();
  const blank = () => ({ title: '', content: '', tags: '', category: '', status: '', from: '', to: '', trash: '' });
  const table = useAdminTable({
    blank,
    list: async (query, signal) => {
      try { return await postsApi.list(query, signal); }
      catch (cause) {
        if (!signal.aborted && cause instanceof ApiRequestError && cause.status === 401) location.assign('/admin/login');
        throw cause;
      }
    },
    onLoaded: () => { selected.value = new Set(); },
    errorTitle: '文章列表加载失败',
  });
  const { result, loading, error } = table;
  const trash = computed(() => table.applied.value.trash === '1');
  function search(reset = false, inTrash = trash.value) {
    if (reset) Object.assign(table.filters, blank());
    table.filters.trash = inTrash ? '1' : '';
    return table.search();
  }
  function switchTrash() {
    return search(true, !trash.value);
  }
  function openAction(post: Post, kind: 'restore' | 'purge') {
    actionError.value = '';
    action.value = { post, kind, slug: post.slug };
  }
  async function confirmAction() {
    if (!action.value || busy.value || loading.value) return;
    const { post, kind, slug } = action.value;
    busy.value = true;
    try {
      if (kind === 'restore') await postsApi.restore(post, slug);
      else await postsApi.purge(post);
      if (lifetime.signal.aborted) return;
      UI.toast(kind === 'restore' ? '文章已恢复为草稿' : '文章已彻底删除', { description: post.title });
      action.value = undefined;
      result.items = result.items.filter(item => item.id !== post.id);
      result.total--;
      await table.load(result.page);
    } catch (cause) {
      actionError.value = (cause as Error).message;
    } finally { busy.value = false; }
  }
  const selectedPosts = computed(() => result.items.filter(post => selected.value.has(post.id)));
  const allSelected = computed(() => result.items.length > 0 && result.items.every(post => selected.value.has(post.id)));
  function toggleAll() {
    if (!loading.value) selected.value = allSelected.value ? new Set() : new Set(result.items.map(post => post.id));
  }
  function toggle(id: number) {
    if (loading.value) return;
    if (selected.value.has(id)) selected.value.delete(id);
    else selected.value.add(id);
  }
  async function copy(post: Post) {
    if (loading.value) return;
    try {
      const data = await postsApi.get(post.id, lifetime.signal);
      if (lifetime.signal.aborted) return;
      await copyText(data.post.contentMarkdown);
      UI.toast('文章正文已复制', { description: post.title });
    } catch (cause) { if (!lifetime.signal.aborted) toastError('文章复制失败', cause); }
  }
  async function confirmDelete() {
    if (busy.value || loading.value) return;
    busy.value = true;
    error.value = '';
    try {
      const posts = deleting.value;
      if (posts.length === 1) await postsApi.remove(posts[0]!.id, posts[0]!.version);
      else await postsApi.bulkDelete(posts.map(({ id, version }) => ({ id, version })));
      if (lifetime.signal.aborted) return;
      UI.toast('文章已移入回收站', { description: posts.length === 1 ? posts[0]!.title : `共 ${posts.length} 篇文章` });
      deleting.value = [];
      const page = result.items.length === posts.length ? Math.max(1, result.page - 1) : result.page;
      await table.load(page);
      if (error.value) {
        const ids = new Set(posts.map(post => post.id));
        result.items = result.items.filter(post => !ids.has(post.id));
        result.total = Math.max(0, result.total - ids.size);
        selected.value.clear();
      }
    } catch (cause) { toastError('文章删除失败', cause); }
    finally { busy.value = false; }
  }
  onMounted(async () => {
    try { categories.value = (await postsApi.taxonomies(lifetime.signal)).categories; }
    catch { /* 分类筛选稍后重试。 */ }
  });
  onBeforeUnmount(() => lifetime.abort());
  return { ...table, categories, selected, deleting, busy, selectedPosts, allSelected, toggleAll, toggle, copy, confirmDelete,
    trash, search, switchTrash, action, actionError, openAction, confirmAction };
}
