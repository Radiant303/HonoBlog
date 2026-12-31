import { adminMessages as t } from "../common/i18n/admin";
import { computed, ref } from "vue";
import { postsApi } from "../admin/api";
import type { Taxonomy } from "../admin/types";
import { UI, toastError } from "../common/ui";

export function useEditorCategories(current: () => string, onRemoved: (category: Taxonomy) => void) {
  const categories = ref<Taxonomy[]>([]);
  const deletingCategory = ref(false);
  const categoryKeys = computed(() => new Set(categories.value.map(item => item.name)));
  const categoryOptions = computed(() => {
    const names = new Set(categoryKeys.value);
    if (current()) names.add(current());
    return Object.fromEntries([...names].map(name => [name, name]));
  });

  function rememberCategories(items: Taxonomy[]) {
    for (const item of items) {
      if (!categoryKeys.value.has(item.name)) categories.value.push(item);
    }
  }

  async function removeCategory(name: string) {
    const category = categories.value.find(item => item.name === name);
    if (!category || deletingCategory.value) return;
    deletingCategory.value = true;
    try {
      await postsApi.deleteCategory(category.id);
      categories.value = categories.value.filter(item => item.id !== category.id);
      onRemoved(category);
      UI.toast(t.value.categoryDeleted);
    } catch (cause) {
      toastError(t.value.categoryDeleteFailed, cause);
    } finally {
      deletingCategory.value = false;
    }
  }

  return { categories, categoryKeys, categoryOptions, deletingCategory, rememberCategories, removeCategory };
}
