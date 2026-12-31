import { adminMessages as t } from "../common/i18n/admin";
import { computed, onBeforeUnmount, reactive, ref, shallowRef, type Ref } from "vue";
import { postsApi } from "../admin/api";
import type { Post, PostPayload, Taxonomy } from "../admin/types";
import { ApiRequestError } from "../common/api";
import { toastError } from "../common/ui";
import { beijingDateTime, parseBeijingDateTime } from "../utils/siteTime";
import { useEditorCategories } from "./useEditorCategories";

function taxonomyInput(options: Taxonomy[], value: string): { name: string; slug?: string } {
  const key = value.toLowerCase();
  const match = options.find((item) => item.name.toLowerCase() === key || item.slug.toLowerCase() === key);
  return match ? { name: match.name, slug: match.slug } : { name: value };
}

export function usePostEditor(id: Ref<number | null>) {
  const form = reactive({
    slug: "", title: "", summary: "", cover: "", contentMarkdown: "", date: beijingDateTime(),
    sticky: false, comments: true, status: "draft" as Post["status"], tags: "", category: "",
  });
  const saved = shallowRef({ ...form });
  const existing = ref<Post>();
  const version = computed(() => existing.value?.version ?? 0);
  const ready = ref(false);
  const error = ref("");
  const dirty = computed(() => {
    const fields = Object.keys(form) as (keyof typeof form)[];
    return ready.value && fields.some((key) => form[key] !== saved.value[key]);
  });
  const tagOptions = ref<Taxonomy[]>([]);
  const stickyWeight = ref(1);
  const { categories, categoryKeys, categoryOptions, deletingCategory, rememberCategories, removeCategory } =
    useEditorCategories(() => form.category, (removed) => {
      const post = existing.value;
      if (post?.categories.some(item => item.id === removed.id)) {
        // 只合并本次关联变更，保留正在编辑的正文和其他未保存字段。
        post.categories = post.categories.filter(item => item.id !== removed.id);
        post.version++;
        saved.value = { ...saved.value, category: post.categories[0]?.name ?? "" };
      }
      if (form.category === removed.name) form.category = saved.value.category;
    });

  const controller = new AbortController();
  onBeforeUnmount(() => controller.abort());

  async function load() {
    const { signal } = controller;
    error.value = "";
    try {
      const [taxonomy, result] = await Promise.all([
        postsApi.taxonomies(signal),
        id.value ? postsApi.get(id.value, signal) : null,
      ]);
      if (signal.aborted) return;
      if (result) {
        const { post } = result;
        existing.value = post;
        stickyWeight.value = post.sticky > 0 ? post.sticky : 1;
        Object.assign(form, {
          slug: post.slug,
          title: post.title,
          summary: post.summary ?? "",
          cover: post.cover ?? "",
          contentMarkdown: post.contentMarkdown,
          date: beijingDateTime(post.date),
          sticky: post.sticky > 0,
          comments: post.comments,
          status: post.status,
          tags: post.tags.map((tag) => tag.name).join("，"),
          category: post.categories[0]?.name ?? "",
        });
      }
      categories.value = taxonomy.categories;
      tagOptions.value = taxonomy.tags;
      saved.value = { ...form };
      ready.value = true;
    } catch (cause) {
      if (signal.aborted) return;
      error.value = cause instanceof ApiRequestError ? cause.message : t.value.requestFailed;
      toastError(t.value.postLoadFailed, cause);
    }
  }

  function postCategories() {
    const category = form.category.trim();
    const selected = existing.value?.categories;
    if (selected?.[0]?.name === category) return selected.map(({ name, slug }) => ({ name, slug }));
    return category ? [taxonomyInput(categories.value, category)] : [];
  }

  function payload(): PostPayload {
    const tagNames = new Set(form.tags.replaceAll("，", ",").split(",").map((tag) => tag.trim()).filter(Boolean));
    return {
      slug: form.slug.trim(),
      title: form.title.trim(),
      summary: form.summary.trim() || null,
      cover: form.cover.trim() || null,
      contentMarkdown: form.contentMarkdown,
      // 控件只显示到秒。发布日期未变时沿用原值，保留毫秒。
      date: existing.value && form.date === saved.value.date ? existing.value.date : parseBeijingDateTime(form.date).toISOString(),
      sticky: form.sticky ? stickyWeight.value : 0,
      comments: form.comments,
      tags: [...tagNames].map((name) => taxonomyInput(tagOptions.value, name)),
      categories: postCategories(),
    };
  }

  async function savePost(status: Post["status"]) {
    error.value = "";
    const { post } = id.value
      ? await postsApi.update(id.value, payload(), status, version.value)
      : await postsApi.create(payload(), status);
    existing.value = post;
    rememberCategories(post.categories);
    form.status = post.status;
    form.category = post.categories[0]?.name ?? "";
    form.date = beijingDateTime(post.date);
    if (post.sticky > 0) stickyWeight.value = post.sticky;
    form.slug = post.slug;
    form.title = post.title;
    saved.value = { ...form };
    return post;
  }

  return {
    form, existing, version, ready, error, dirty, load, savePost,
    categoryKeys, categoryOptions, deletingCategory, removeCategory,
  };
}
