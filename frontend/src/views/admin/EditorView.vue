<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue";
import { onBeforeRouteLeave, RouterLink, useRoute, useRouter } from "vue-router";
import { postsApi } from "../../admin/api";
import type { Post, PostPayload, Taxonomy } from "../../admin/types";
import { ApiRequestError } from "../../common/api";

const route = useRoute(), router = useRouter(), id = computed(() => route.name === "post-edit" ? Number(route.params.id) : null);
const localDate = (date = new Date(), seconds = false) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, seconds ? 19 : 16);
const form = reactive({ slug: "", title: "", summary: "", cover: "", contentMarkdown: "", date: localDate(), lastMod: null as string | null, sticky: false, comments: true, status: "draft" as "draft" | "published", tags: "", category: "" });
const existing = ref<Post>(), categories = ref<Taxonomy[]>([]), tagOptions = ref<Taxonomy[]>([]), stickyWeight = ref(1), version = ref(0), dirty = ref(false), ready = ref(false), saving = ref(false), error = ref(""), notice = ref(""), preview = ref(""), previewText = ref(""), wordCount = ref(0), previewLoading = ref(false), markdown = ref<HTMLTextAreaElement>();
let previewController: AbortController | undefined, previewSequence = 0, previewTimer: ReturnType<typeof setTimeout> | undefined, originalDate = "", originalDateInput = "";
const title = computed(() => id.value ? "编辑文章" : "新建文章");
function handleError(cause: unknown) { error.value = cause instanceof ApiRequestError ? cause.message : "请求失败，请检查网络后重试。"; }
async function renderPreview() {
  previewController?.abort(); const active = previewController = new AbortController(), current = ++previewSequence;
  previewLoading.value = true;
  try { const data = await postsApi.preview(form.contentMarkdown, active.signal); if (current !== previewSequence) return; preview.value = data.contentHtml; previewText.value = data.contentText; wordCount.value = data.wordCount; }
  catch (cause) { if (current === previewSequence && !(cause instanceof DOMException && cause.name === "AbortError")) { preview.value = ""; previewText.value = cause instanceof ApiRequestError ? cause.message : "预览暂时不可用。"; } }
  finally { if (current === previewSequence) previewLoading.value = false; }
}
watch(() => form.contentMarkdown, () => { clearTimeout(previewTimer); previewTimer = setTimeout(() => void renderPreview(), 300); });
watch(form, () => { if (ready.value) dirty.value = true; }, { deep: true });
function beforeUnload(event: BeforeUnloadEvent) { if (dirty.value) { event.preventDefault(); event.returnValue = ""; } }
onBeforeRouteLeave(() => !dirty.value || saving.value || window.confirm("文章尚未保存，确定离开并放弃修改吗？"));
onMounted(async () => {
  window.addEventListener("beforeunload", beforeUnload);
  try {
    const [taxonomy] = await Promise.all([postsApi.taxonomies(), id.value ? postsApi.get(id.value).then(({ post }) => {
      existing.value = post; version.value = post.version;
      originalDate = post.date; originalDateInput = localDate(new Date(post.date), true);
      stickyWeight.value = post.sticky > 0 ? post.sticky : 1;
      Object.assign(form, { slug: post.slug, title: post.title, summary: post.summary ?? "", cover: post.cover ?? "", contentMarkdown: post.contentMarkdown,
        date: originalDateInput, lastMod: post.lastMod, sticky: post.sticky > 0, comments: post.comments, status: post.status,
        tags: post.tags.map((tag) => tag.name).join("，"), category: post.categories[0]?.name ?? "" });
    }) : Promise.resolve()]);
    categories.value = taxonomy.categories; tagOptions.value = taxonomy.tags;
  } catch (cause) { handleError(cause); }
  await nextTick(); ready.value = true; void renderPreview();
});
onBeforeUnmount(() => { window.removeEventListener("beforeunload", beforeUnload); clearTimeout(previewTimer); previewController?.abort(); previewSequence++; });
function taxonomyInput(options: Taxonomy[], value: string): { name: string; slug?: string } {
  const match = options.find((item) => item.name.toLowerCase() === value.toLowerCase() || item.slug.toLowerCase() === value.toLowerCase());
  return match ? { name: match.name, slug: match.slug } : { name: value };
}
function payload(): PostPayload {
  const tags = [...new Set(form.tags.split(/[,，]/).map((tag) => tag.trim()).filter(Boolean))].map((name) => taxonomyInput(tagOptions.value, name));
  const category = form.category.trim();
  return { slug: form.slug.trim(), title: form.title.trim(), summary: form.summary.trim() || null, cover: form.cover.trim() || null,
    contentMarkdown: form.contentMarkdown, date: existing.value && form.date === originalDateInput ? originalDate : new Date(form.date).toISOString(), lastMod: form.lastMod,
    sticky: form.sticky ? stickyWeight.value : 0, comments: form.comments, tags, categories: category ? [taxonomyInput(categories.value, category)] : [] };
}
async function save(status: "draft" | "published") {
  if (saving.value || !ready.value) return;
  error.value = ""; notice.value = ""; saving.value = true;
  try {
    const data = id.value ? await postsApi.update(id.value, payload(), status, version.value) : await postsApi.create(payload(), status);
    version.value = data.post.version; existing.value = data.post; form.status = data.post.status; form.lastMod = data.post.lastMod;
    originalDate = data.post.date; originalDateInput = localDate(new Date(data.post.date), true); form.date = originalDateInput;
    if (data.post.sticky > 0) stickyWeight.value = data.post.sticky;
    notice.value = status === "published" ? "文章已保存并发布，公开查询已生效。" : "草稿已保存，公开端不可见。";
    await nextTick(); dirty.value = false;
    if (!id.value) { await router.replace(`/admin/posts/${data.post.id}/edit`); return; }
  } catch (cause) { handleError(cause); }
  finally { saving.value = false; }
}
function insert(value: string) {
  const area = markdown.value; if (!area) return;
  const [prefix, suffix = ""] = value.split("|"), start = area.selectionStart, end = area.selectionEnd;
  form.contentMarkdown = form.contentMarkdown.slice(0, start) + prefix + form.contentMarkdown.slice(start, end) + suffix + form.contentMarkdown.slice(end);
  void nextTick(() => { area.focus(); area.setSelectionRange(start + prefix!.length, end + prefix!.length); });
}
</script>
<template>
  <div class="editor-page"><div class="admin-page-head"><div><h1>{{ title }}</h1></div><div class="admin-page-actions"><RouterLink class="btn" to="/admin/posts"><i class="iconfont icon-arrow-left" aria-hidden="true"/>返回列表</RouterLink><button class="btn" type="button" :disabled="saving || !ready" @click="save('draft')">保存草稿</button><button class="btn btn-primary" type="button" :disabled="saving || !ready" @click="save('published')"><i class="iconfont icon-check" />{{ form.status === 'published' ? '发布更新' : '发布文章' }}</button></div></div>
    <form class="admin-content" @submit.prevent="save(form.status)"><div class="editor-layout"><aside class="editor-meta"><section class="admin-card"><div class="admin-card-head"><h2>发布设置</h2><span class="badge" :class="form.status === 'published' ? 'badge-success' : 'badge-warning'">{{ form.status === 'published' ? '已发布' : '草稿' }}</span></div><div class="admin-card-body"><div class="form-group"><label class="form-label" for="post-slug">固定链接<span class="required">*</span></label><input id="post-slug" v-model="form.slug" class="form-control" required maxlength="128" placeholder="post-slug"></div><div class="form-group"><label class="form-label" for="post-category">分类</label><input id="post-category" v-model="form.category" class="form-control" list="post-categories" maxlength="20" placeholder="选择或输入分类"><datalist id="post-categories"><option v-for="category in categories" :key="category.id" :value="category.name" /></datalist></div><div class="form-group"><label class="form-label" for="post-tags">标签</label><input id="post-tags" v-model="form.tags" class="form-control" placeholder="多个标签用逗号分隔"></div><div class="form-group"><label class="form-label" for="post-date">发布日期</label><input id="post-date" v-model="form.date" class="form-control" type="datetime-local" step="1" required></div><div class="switch-field"><strong>置顶文章</strong><label class="switch"><input v-model="form.sticky" type="checkbox" aria-label="置顶文章"><span class="switch-track" /></label></div><div class="switch-field"><strong>允许评论</strong><label class="switch"><input v-model="form.comments" type="checkbox" aria-label="允许评论"><span class="switch-track" /></label></div><div class="switch-field"><strong>保存为草稿</strong><label class="switch"><input :checked="form.status === 'draft'" type="checkbox" aria-label="保存为草稿" @change="form.status = ($event.target as HTMLInputElement).checked ? 'draft' : 'published'"><span class="switch-track" /></label></div></div></section></aside>
      <div class="editor-main"><section class="admin-card"><div class="admin-card-body"><div class="form-grid"><div class="form-group span-2"><label class="form-label" for="post-title">文章标题<span class="required">*</span></label><input id="post-title" v-model="form.title" class="form-control" required maxlength="200"></div><div class="form-group span-2"><label class="form-label" for="post-summary">文章摘要</label><textarea id="post-summary" v-model="form.summary" class="form-textarea summary-input" maxlength="160" /></div><div class="form-group span-2"><label class="form-label" for="post-cover">封面 URL</label><input id="post-cover" v-model="form.cover" class="form-control" maxlength="500" placeholder="https://…"></div></div></div><div class="editor-split"><div class="editor-pane"><div class="editor-pane-head"><span>Markdown 源码</span><div class="editor-tools"><button type="button" title="二级标题" @click="insert('## |')">H2</button><button type="button" title="粗体" @click="insert('**|**')"><strong>B</strong></button><button type="button" title="斜体" @click="insert('*|*')"><em>I</em></button><button type="button" title="行内代码" @click="insert('`|`')">&lt;/&gt;</button><button type="button" title="链接" @click="insert('[|](https://)')" aria-label="链接"><i class="iconfont icon-link" /></button></div></div><textarea id="article-markdown" ref="markdown" v-model="form.contentMarkdown" class="markdown-input" spellcheck="false" aria-label="Markdown 源码" /><div class="editor-statusbar"><span>{{ wordCount }} 字</span><span v-if="id">版本 {{ version }}</span></div></div><div class="editor-pane"><div class="editor-pane-head"><span>实时预览</span><span v-if="previewLoading" class="preview-loading" role="status">正在渲染…</span></div><div class="markdown-preview"><div v-if="preview" class="markdown" v-html="preview" /><p v-else class="preview-empty">{{ previewText || '输入 Markdown 后显示预览。' }}</p></div></div></div></section></div></div></form>
    <div v-if="error" class="editor-message error" role="alert">{{ error }}<span>编辑内容已保留。</span></div><div v-if="notice" class="editor-message success" role="status">{{ notice }}<RouterLink v-if="form.status === 'published' && form.slug" :to="`/posts/${encodeURIComponent(form.slug)}`" target="_blank">查看公开文章</RouterLink></div>
  </div>
</template>
