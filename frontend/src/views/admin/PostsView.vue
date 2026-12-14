<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref } from "vue";
import { RouterLink } from "vue-router";
import { postsApi, type AdminPostFilters } from "../../admin/api";
import type { Post, Taxonomy } from "../../admin/types";
import { ApiRequestError } from "../../common/api";
import { copyText } from "../../utils/clipboard";
import ConfirmDialog from "../../components/admin/ConfirmDialog.vue";

const blank = () => ({ title: "", content: "", tags: "", category: "", status: "", from: "", to: "" });
const filters = reactive(blank()), result = reactive({ items: [] as Post[], total: 0, page: 1, pageSize: 10, hasMore: false });
const loading = ref(true), error = ref(""), notice = ref(""), selected = ref(new Set<number>()), deleting = ref<Post[]>([]), busy = ref(false), viewOpen = ref(false);
const categories = ref<Taxonomy[]>([]), columns = reactive({ category: true, tags: true, status: true, words: true, updated: true });
let controller: AbortController | undefined, sequence = 0;
const pageCount = computed(() => Math.max(1, Math.ceil(result.total / result.pageSize)));
const selectedPosts = computed(() => result.items.filter((post) => selected.value.has(post.id)));
const allSelected = computed(() => result.items.length > 0 && result.items.every((post) => selected.value.has(post.id)));
function handleError(cause: unknown) {
  if (cause instanceof ApiRequestError && cause.status === 401) { location.assign("/admin/login"); return; }
  error.value = cause instanceof ApiRequestError ? cause.message : "加载失败，请重试。";
}
function query(page = result.page): AdminPostFilters {
  const from = filters.from ? new Date(filters.from).toISOString() : undefined, to = filters.to ? new Date(filters.to).toISOString() : undefined;
  return { page, pageSize: result.pageSize, ...filters, from, to };
}
async function load(page = result.page) {
  controller?.abort(); const active = controller = new AbortController(), current = ++sequence;
  loading.value = true; error.value = "";
  try { const data = await postsApi.list(query(page), active.signal); if (current !== sequence) return; Object.assign(result, data); selected.value = new Set(); }
  catch (cause) { if (current === sequence && !(cause instanceof DOMException && cause.name === "AbortError")) handleError(cause); }
  finally { if (current === sequence) loading.value = false; }
}
function apply() { void load(1); }
function reset() { Object.assign(filters, blank()); void load(1); }
function toggleAll() { selected.value = allSelected.value ? new Set() : new Set(result.items.map((post) => post.id)); }
function toggle(id: number) { const next = new Set(selected.value); if (next.has(id)) next.delete(id); else next.add(id); selected.value = next; }
async function copy(post: Post) {
  try { const data = await postsApi.get(post.id); await copyText(data.post.contentMarkdown); notice.value = "Markdown 正文已复制，未创建副本。"; }
  catch (cause) { handleError(cause); }
  window.setTimeout(() => notice.value = "", 2500);
}
async function confirmDelete() {
  busy.value = true; error.value = "";
  try {
    if (deleting.value.length === 1) { const post = deleting.value[0]!; await postsApi.remove(post.id, post.version); }
    else await postsApi.bulkDelete(deleting.value.map(({ id, version }) => ({ id, version })));
    const count = deleting.value.length, previousPage = result.page;
    notice.value = `已将 ${count} 篇文章移入软删除状态。`; deleting.value = [];
    await load(result.items.length === count && previousPage > 1 ? previousPage - 1 : previousPage);
  } catch (cause) { handleError(cause); }
  finally { busy.value = false; }
}
function format(value: string) { return new Intl.DateTimeFormat("zh-CN", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(value)); }
onMounted(async () => { await load(1); try { categories.value = (await postsApi.taxonomies()).categories; } catch { /* 分类筛选稍后重试。 */ } });
onBeforeUnmount(() => { controller?.abort(); sequence++; });
</script>
<template>
  <div class="table-page article-page"><div class="admin-page-head"><div><h1>文章管理</h1></div><div class="admin-page-actions"><RouterLink class="btn btn-primary" to="/admin/posts/new"><i class="iconfont icon-pen" />新建文章</RouterLink></div></div>
    <div class="admin-content"><section class="admin-card"><form class="toolbar filter-toolbar" role="search" aria-label="文章筛选" @submit.prevent="apply"><div class="filter-main-grid"><label class="search-box grow"><span class="sr-only">搜索文章标题</span><input v-model="filters.title" class="form-control" maxlength="200" placeholder="搜索文章标题…"></label><label class="search-box grow"><span class="sr-only">搜索文章内容</span><input v-model="filters.content" class="form-control" maxlength="200" placeholder="搜索文章内容…"></label><label class="search-box grow"><span class="sr-only">搜索标签</span><input v-model="filters.tags" class="form-control" maxlength="200" placeholder="搜索标签…"></label><select v-model="filters.status" class="form-select" aria-label="筛选发布状态"><option value="">全部状态</option><option value="published">已发布</option><option value="draft">草稿</option></select><select v-model="filters.category" class="form-select" aria-label="筛选分类"><option value="">全部分类</option><option v-for="category in categories" :key="category.id" :value="category.name">{{ category.name }}</option></select><label><span class="sr-only">修改起始时间</span><input v-model="filters.from" class="form-control" type="datetime-local" aria-label="修改起始时间"></label><label><span class="sr-only">修改结束时间</span><input v-model="filters.to" class="form-control" type="datetime-local" aria-label="修改结束时间"></label></div><div class="filter-footer"><button class="btn" type="button" @click="reset">重置</button><button class="btn btn-primary" type="submit" :disabled="loading">搜索</button><div class="view-options"><button class="btn" type="button" :aria-expanded="viewOpen" @click="viewOpen = !viewOpen">查看</button><div class="popover-menu view-menu" :class="{ open: viewOpen }" role="group" aria-label="显示列"><div class="popover-menu-label">显示列</div><label v-for="(visible, key) in columns" :key="key"><input v-model="columns[key]" type="checkbox">{{ { category: '分类', tags: '标签', status: '状态', words: '字数', updated: '最后修改' }[key] }}</label></div></div></div></form>
      <div v-if="selected.size" class="bulk-bar show" role="toolbar" aria-label="批量操作"><button class="bulk-clear" type="button" aria-label="取消选择" @click="selected = new Set()"><i class="iconfont icon-close" /></button><span class="bulk-separator" /><span class="bulk-summary"><strong class="bulk-count">{{ selected.size }}</strong><span>篇文章已选择</span></span><span class="bulk-separator" /><button class="bulk-action danger" type="button" aria-label="删除所选文章" @click="deleting = selectedPosts"><i class="iconfont icon-close" /></button></div>
      <p v-if="error" class="admin-error" role="alert">{{ error }} <button type="button" @click="load()">重试</button></p>
      <div class="table-wrap" :aria-busy="loading"><table class="admin-table"><thead><tr><th class="check-cell"><input type="checkbox" aria-label="选择当前页全部文章" :checked="allSelected" @change="toggleAll"></th><th>文章</th><th v-if="columns.category">分类</th><th v-if="columns.tags">标签</th><th v-if="columns.status">状态</th><th v-if="columns.words">字数</th><th v-if="columns.updated">最后修改</th><th class="table-actions-head">操作</th></tr></thead><tbody><tr v-for="post in result.items" :key="post.id" :class="{ selected: selected.has(post.id) }"><td class="check-cell"><input type="checkbox" :aria-label="`选择 ${post.title}`" :checked="selected.has(post.id)" @change="toggle(post.id)"></td><td class="article-title"><RouterLink class="table-title" :to="`/admin/posts/${post.id}/edit`">{{ post.title }}<i v-if="post.sticky" class="iconfont icon-pushpin sticky-mark" /></RouterLink><div class="table-subtitle">/posts/{{ post.slug }}</div></td><td v-if="columns.category" class="article-category"><div class="tag-chips"><span v-for="item in post.categories" :key="item.id" class="tag-chip">{{ item.name }}</span><span v-if="!post.categories.length">—</span></div></td><td v-if="columns.tags" class="article-tags"><div class="tag-chips"><span v-for="item in post.tags" :key="item.id" class="tag-chip">{{ item.name }}</span><span v-if="!post.tags.length">—</span></div></td><td v-if="columns.status" class="article-status"><span class="badge" :class="post.status === 'published' ? 'badge-success' : 'badge-warning'">{{ post.status === 'published' ? '已发布' : '草稿' }}</span></td><td v-if="columns.words" class="article-words text-secondary">{{ post.wordCount }} 字</td><td v-if="columns.updated" class="article-updated text-secondary">{{ format(post.updatedAt) }}</td><td class="article-actions"><div class="table-actions"><a v-if="post.status === 'published'" class="icon-button" :href="`/posts/${encodeURIComponent(post.slug)}`" target="_blank" rel="noopener" aria-label="查看文章"><i class="iconfont icon-external-link" /></a><RouterLink class="icon-button" :to="`/admin/posts/${post.id}/edit`" aria-label="编辑文章"><i class="iconfont icon-pen" /></RouterLink><details class="row-menu"><summary class="icon-button" :aria-label="`${post.title}更多操作`">•••</summary><div class="popover-menu row-actions-menu open"><button type="button" @click="copy(post)">复制 Markdown</button><button class="menu-destructive" type="button" @click="deleting = [post]">删除文章</button></div></details></div></td></tr><tr v-if="!loading && !result.items.length" class="empty-row"><td colspan="8"><div class="table-empty"><span class="table-empty-icon"><i class="iconfont icon-file-list" /></span><strong>暂无内容</strong><span>没有找到符合筛选条件的文章。</span></div></td></tr></tbody></table><div v-if="loading" class="table-loading" role="status"><span class="admin-loader" />正在读取文章…</div></div></section></div>
    <footer class="table-footer"><span class="page-total">总计：<strong>{{ result.total }}</strong></span><label class="page-size"><span class="page-size-label">每页行数</span><select v-model.number="result.pageSize" @change="load(1)"><option v-for="size in [10,20,30,50,100]" :key="size" :value="size">{{ size }}</option></select></label><div class="pagination" aria-label="分页"><button class="page-button" type="button" aria-label="上一页" :disabled="result.page <= 1 || loading" @click="load(result.page - 1)">‹</button><button v-for="page in pageCount" v-show="page === 1 || page === pageCount || Math.abs(page - result.page) <= 1" :key="page" class="page-button" :class="{ active: page === result.page }" type="button" @click="load(page)">{{ page }}</button><button class="page-button" type="button" aria-label="下一页" :disabled="result.page >= pageCount || loading" @click="load(result.page + 1)">›</button></div></footer>
    <ConfirmDialog v-if="deleting.length" title="确认软删除文章" :text="`将删除 ${deleting.length} 篇文章，公开详情、搜索、RSS 和站点地图将立即不再包含它们。此操作需要二次确认。`" :busy="busy" @cancel="deleting = []" @confirm="confirmDelete" /><div v-if="notice" class="admin-toasts" aria-live="polite"><div class="admin-toast"><i class="iconfont icon-check" />{{ notice }}</div></div>
  </div>
</template>
