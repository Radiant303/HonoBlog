import { browserMessages } from "../common/i18n";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { searchPublicPosts } from "../api/public";
import type { SearchResult } from "../common/types";

export function useSearch() {
  const open = ref(false);
  const query = ref("");
  const results = ref<SearchResult[]>([]);
  const error = ref("");
  const loading = ref(false);
  const debouncing = ref(false);
  const length = computed(() => Array.from(query.value).length);
  const empty = computed(() => {
    return !loading.value && !debouncing.value && error.value === "" &&
      query.value.trim().length > 0 && results.value.length === 0;
  });

  let timer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | undefined;
  let sequence = 0;

  function cancel(): void {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
    controller?.abort();
    controller = undefined;
    sequence++;
    loading.value = false;
    debouncing.value = false;
  }

  async function search(term: string, current: number): Promise<void> {
    const request = new AbortController();
    // 保留最短加载时间，避免结果过快返回造成闪烁。
    const minimumLoading = new Promise<void>((resolve) => setTimeout(resolve, 180));
    controller = request;
    loading.value = true;
    error.value = "";

    try {
      const items = await searchPublicPosts(term, request.signal);
      if (current !== sequence) return;
      results.value = items;
    } catch (cause) {
      if (current !== sequence || (cause instanceof DOMException && cause.name === "AbortError")) return;
      results.value = [];
      error.value = cause instanceof Error ? cause.message : browserMessages().searchRetry;
    } finally {
      if (current === sequence) await minimumLoading;
      // 等待最短加载时间期间序列号可能已变化，结束后必须重新确认请求仍有效。
      if (current === sequence) {
        loading.value = false;
        if (controller === request) controller = undefined;
      }
    }
  }

  watch(query, (value) => {
    const normalized = Array.from(value).slice(0, 64).join("");
    if (value !== normalized) {
      query.value = normalized;
      return;
    }
    cancel();
    results.value = [];
    error.value = "";
    const term = normalized.trim();
    if (term === "") return;

    const currentSequence = sequence;
    debouncing.value = true;
    timer = setTimeout(() => {
      timer = undefined;
      debouncing.value = false;
      void search(term, currentSequence);
    }, 350);
  });

  watch(open, (visible) => {
    if (visible) return;
    cancel();
    query.value = "";
    results.value = [];
    error.value = "";
  });

  function show() {
    open.value = true;
  }

  function shortcut(event: KeyboardEvent): void {
    if (event.isComposing || event.keyCode === 229 || event.repeat) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      open.value = !open.value;
    }
  }

  function retry(): void {
    const term = query.value.trim();
    if (term === "") return;
    cancel();
    const currentSequence = sequence;
    void search(term, currentSequence);
  }

  onMounted(() => {
    window.addEventListener("keydown", shortcut);
    window.addEventListener("site-search-open", show);
  });
  onBeforeUnmount(() => {
    cancel();
    window.removeEventListener("keydown", shortcut);
    window.removeEventListener("site-search-open", show);
  });

  return { open, query, results, loading, debouncing, error, empty, length, retry };
}
