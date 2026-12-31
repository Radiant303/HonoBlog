<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
import { UI, toastError } from "../../common/ui";
import AdminModal from "../../components/admin/AdminModal.vue";
import AdminSelect from "../../components/admin/AdminSelect.vue";
import TimeRange from "../../components/admin/TimeRange.vue";
import MarkdownPreview from "../../components/admin/MarkdownPreview.vue";
import { useMarkdownPreview } from "../../composables/useMarkdownPreview";
import AdminSkeleton from "../../components/admin/AdminSkeleton.vue";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { onBeforeRouteLeave, onBeforeRouteUpdate, RouterLink, useRoute, useRouter } from "vue-router";
import { usePostEditor } from "../../composables/usePostEditor";
import { isPostSlug } from "@honoblog/markdown/characters";

const route = useRoute();
const router = useRouter();
const id = computed(() => route.name === "post-edit" ? Number(route.params.id) : null);
const title = computed(() => id.value ? t.value.editPost : t.value.newPost);
const saving = ref(false);
const markdown = ref<HTMLTextAreaElement>();
const {
  form, existing, version, ready, error, dirty, load, savePost,
  categoryKeys, categoryOptions, deletingCategory, removeCategory,
} = usePostEditor(id);
const { preview, previewLoading, previewError, wordCount, retryPreview } = useMarkdownPreview(
  () => form.contentMarkdown, () => existing.value,
);

const showValidation = ref(false), slugInput = ref<HTMLInputElement>(), titleInput = ref<HTMLInputElement>();
const slugError = computed(() => {
  const slug = form.slug.trim().normalize("NFKC").toLowerCase();
  if (!slug) return t.value.missingSlug;
  return isPostSlug(slug) ? "" : t.value.slugRules;
});
const titleError = computed(() => form.title.trim() ? "" : t.value.missingTitle);
const validationMessage = computed(() => {
  if (!form.slug.trim() && !form.title.trim()) return t.value.missingBoth;
  if (form.slug.trim() && slugError.value) return t.value.invalidSlug;
  return slugError.value || titleError.value;
});
let validationToast: number | undefined;
function clearValidationToast() {
  if (validationToast !== undefined) UI.dismissToast(validationToast);
  validationToast = undefined;
}
watch(validationMessage, clearValidationToast);
function validate() {
  showValidation.value = true;
  clearValidationToast();
  if (!validationMessage.value) return true;
  validationToast = UI.toast(validationMessage.value, { type: "warning" });
  void nextTick(() => {
    const field = slugError.value ? slugInput.value : titleInput.value;
    field?.focus({ preventScroll: true });
    field?.scrollIntoView?.({ block: "center" });
  });
  return false;
}

function beforeUnload(event: BeforeUnloadEvent) {
  if (dirty.value) { event.preventDefault(); event.returnValue = ""; }
}
const leaveDecision = shallowRef<(discard: boolean) => void>();
function confirmLeave() {
  if (!dirty.value) return true;
  if (saving.value || leaveDecision.value) return false;
  return new Promise<boolean>(resolve => { leaveDecision.value = resolve; });
}
function finishLeave(discard: boolean) {
  leaveDecision.value?.(discard);
  leaveDecision.value = undefined;
}
onBeforeRouteLeave(confirmLeave);
onBeforeRouteUpdate((to, from) => to.path === from.path || confirmLeave());
onMounted(() => {
  window.addEventListener("beforeunload", beforeUnload);
  void load();
});
onBeforeUnmount(() => { clearValidationToast(); finishLeave(false); window.removeEventListener("beforeunload", beforeUnload); });

async function save(status: "draft" | "published") {
  if (saving.value || deletingCategory.value || !ready.value || !validate()) return;
  saving.value = true;
  try {
    const post = await savePost(status);
    showValidation.value = false;
    UI.toast(status === "published" ? t.value.publishedToast : t.value.draftSaved);
    if (!id.value) await router.replace(`/admin/posts/${post.id}/edit`);
  } catch (cause) {
    toastError(status === "published" ? t.value.publishFailed : t.value.draftFailed, cause);
  } finally {
    saving.value = false;
  }
}

function insert(value: string) {
  const area = markdown.value; if (!area) return;
  const [prefix, suffix = ""] = value.split("|"), start = area.selectionStart, end = area.selectionEnd;
  form.contentMarkdown = form.contentMarkdown.slice(0, start) + prefix + form.contentMarkdown.slice(start, end) + suffix + form.contentMarkdown.slice(end);
  void nextTick(() => { area.focus(); area.setSelectionRange(start + prefix!.length, end + prefix!.length); });
}
</script>
<template>
  <div class="editor-page"><div class="admin-page-head"><div><h1>{{ title }}</h1></div><div class="admin-page-actions"><a v-if="existing?.status === 'published'" class="btn" :href="'/posts/' + encodeURIComponent(existing.slug)" target="_blank" rel="noopener">{{ t.viewPublic }}</a><RouterLink class="btn" to="/admin/posts"><i class="iconfont icon-arrow-left" aria-hidden="true"/>{{ t.backList }}</RouterLink><button class="btn" type="button" :disabled="saving || deletingCategory || !ready" @click="save('draft')">{{ t.saveDraft }}</button><button class="btn btn-primary" type="button" :disabled="saving || deletingCategory || !ready" @click="save('published')"><i class="iconfont icon-check" aria-hidden="true" />{{ form.status === 'published' ? t.update : t.publish }}</button></div></div>
    <form class="admin-content" novalidate @submit.prevent="save(form.status)">
      <p v-if="error" class="admin-error" role="alert">{{ error }} <button class="btn" type="button" @click="load">{{ t.retry }}</button></p>
      <AdminSkeleton v-else-if="!ready" kind="editor" :label="t.loadingPost" />
      <div v-else class="editor-layout" :inert="saving" :aria-busy="saving"><aside class="editor-meta"><section class="admin-card"><div class="admin-card-head"><h2>{{ t.publishSettings }}</h2><span class="badge" :class="form.status === 'published' ? 'badge-success' : 'badge-warning'">{{ form.status === 'published' ? t.published : t.draft }}</span></div><div class="admin-card-body"><div class="form-group"><label class="form-label" for="post-slug">{{ t.slug }}<span class="required">*</span></label>
        <input id="post-slug" ref="slugInput" v-model="form.slug" class="form-control" required maxlength="128" placeholder="post-slug"
          :aria-invalid="showValidation && !!slugError" :aria-describedby="showValidation && slugError ? 'slug-error' : undefined">
        <span v-if="showValidation && slugError" id="slug-error" class="field-error">{{ slugError }}</span>
      </div><div class="form-group"><label class="form-label" for="post-category">{{ t.category }}</label>
        <AdminSelect id="post-category" :label="t.category" v-model="form.category" :options="categoryOptions"
          :context-keys="categoryKeys" :disabled="deletingCategory" @remove="removeCategory"
          :search-label="t.searchCategory" create :placeholder="t.pickCategory" />
      </div><div class="form-group"><label class="form-label" for="post-tags">{{ t.tags }}</label><input id="post-tags" v-model="form.tags" class="form-control" :placeholder="t.tagHint"></div><div class="form-group"><label class="form-label" for="post-date">{{ t.date }}</label><TimeRange single id="post-date" :label="t.date" v-model:from="form.date" /></div><div class="switch-field"><strong>{{ t.pin }}</strong><label class="switch"><input v-model="form.sticky" type="checkbox" :aria-label="t.pin"><span class="switch-track" /></label></div><div class="switch-field"><strong>{{ t.allowComments }}</strong><label class="switch"><input v-model="form.comments" type="checkbox" :aria-label="t.allowComments"><span class="switch-track" /></label></div><div class="switch-field"><strong>{{ t.saveDraft }}</strong><label class="switch"><input :checked="form.status === 'draft'" type="checkbox" :aria-label="t.saveDraft" @change="form.status = ($event.target as HTMLInputElement).checked ? 'draft' : 'published'"><span class="switch-track" /></label></div></div></section></aside>
      <div class="editor-main"><section class="admin-card"><div class="admin-card-body"><div class="form-grid"><div class="form-group span-2"><label class="form-label" for="post-title">{{ t.title }}<span class="required">*</span></label>
        <input id="post-title" ref="titleInput" v-model="form.title" class="form-control" required maxlength="200"
          :aria-invalid="showValidation && !!titleError" :aria-describedby="showValidation && titleError ? 'title-error' : undefined">
        <span v-if="showValidation && titleError" id="title-error" class="field-error">{{ titleError }}</span>
      </div><div class="form-group span-2"><label class="form-label" for="post-summary">{{ t.summary }}</label><textarea id="post-summary" v-model="form.summary" class="form-textarea summary-input" maxlength="160" /></div><div class="form-group span-2"><label class="form-label" for="post-cover">{{ t.coverUrl }}</label><input id="post-cover" v-model="form.cover" class="form-control" maxlength="500" placeholder="https://…"></div></div></div><div class="editor-split"><div class="editor-pane"><div class="editor-pane-head"><span>{{ t.markdown }}</span><div class="editor-tools"><button type="button" :title="t.h2" @click="insert('## |')">H2</button><button type="button" :title="t.bold" @click="insert('**|**')"><strong>B</strong></button><button type="button" :title="t.italic" @click="insert('*|*')"><em>I</em></button><button type="button" :title="t.inlineCode" @click="insert('`|`')">&lt;/&gt;</button><button type="button" :title="t.link" @click="insert('[|](https://)')" :aria-label="t.link"><i class="iconfont icon-link" /></button></div></div><textarea id="article-markdown" ref="markdown" v-model="form.contentMarkdown" class="markdown-input" spellcheck="false" :aria-label="t.markdown" /><div class="editor-statusbar"><span>{{ t.wordCount(wordCount) }}</span><span v-if="id">{{ t.version }} {{ version }}</span></div></div>
        <MarkdownPreview :html="preview" :loading="previewLoading" :error="previewError" @retry="retryPreview" />
      </div></section></div></div></form>
    <AdminModal v-if="leaveDecision" :title="t.discardTitle" alert @close="finishLeave(false)">
      <p>{{ showValidation && validationMessage ? validationMessage + t.fullStop : '' }}{{ t.discardWarning }}</p>
      <template #footer>
        <button type="button" class="btn" autofocus @click="finishLeave(false)">{{ t.continue }}</button>
        <button type="button" class="btn btn-danger" @click="finishLeave(true)">{{ t.discard }}</button>
      </template>
    </AdminModal>
  </div>
</template>
<style scoped>
.form-control[aria-invalid="true"] { border-color: rgb(var(--color-danger)); }
.form-control[aria-invalid="true"]:focus { box-shadow: inset 0 0 0 3px rgb(var(--color-danger) / .15); }
.field-error { display: block; margin-top: 5px; font-size: 12px; color: rgb(var(--color-danger)); }
@media (max-width: 600px) {
  .admin-page-head { padding-top: 28px; flex-shrink: 0; }
}
</style>
