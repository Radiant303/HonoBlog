import { adminMessages as t } from "../common/i18n/admin";
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { postsApi } from '../admin/api';
import type { Post, Taxonomy } from '../admin/types';
import { UI, toastError } from '../common/ui';
import { copyText } from '../utils/clipboard';
import { useAdminTable } from './useAdminTable';

export function useAdminPosts(trash = false) {
  const selected = ref(new Set<number>()), deleting = ref<Post[]>([]), busy = ref(false);
  const categories = ref<Taxonomy[]>([]);
  const action = ref<{ post: Post; kind: 'restore' | 'purge'; slug: string }>();
  const actionError = ref('');
  const lifetime = new AbortController();
  const blank = () => ({ title: '', content: '', tags: '', category: '', status: '', from: '', to: '' });
  const table = useAdminTable({
    blank,
    maxPage: 1000,
    list: (query, signal) => postsApi.list(trash ? { ...query, trash: '1' } : query, signal),
    onLoaded: () => { selected.value = new Set(); },
    errorTitle: trash ? t.value.trashLoadFailed : t.value.postsLoadFailed,
  });
  const { result, loading, error } = table;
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
      UI.toast(kind === 'restore' ? t.value.restored : t.value.purged, { description: post.title });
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
      UI.toast(t.value.postCopied, { description: post.title });
    } catch (cause) { if (!lifetime.signal.aborted) toastError(t.value.copyFailed, cause); }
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
      UI.toast(t.value.trashed, { description: posts.length === 1 ? posts[0]!.title : t.value.postCount(posts.length) });
      deleting.value = [];
      const page = result.items.length === posts.length ? Math.max(1, result.page - 1) : result.page;
      await table.load(page);
      if (error.value) {
        const ids = new Set(posts.map(post => post.id));
        result.items = result.items.filter(post => !ids.has(post.id));
        result.total = Math.max(0, result.total - ids.size);
        selected.value.clear();
      }
    } catch (cause) { toastError(t.value.deleteFailed, cause); }
    finally { busy.value = false; }
  }
  onMounted(async () => {
    try { categories.value = (await postsApi.taxonomies(lifetime.signal)).categories; }
    catch { /* 分类加载失败时，用户仍可浏览文章列表。 */ }
  });
  onBeforeUnmount(() => lifetime.abort());
  return { ...table, categories, selected, deleting, busy, selectedPosts, allSelected, toggleAll, toggle, copy, confirmDelete,
    action, actionError, openAction, confirmAction };
}
