import { computed, nextTick, onBeforeUnmount, ref, watch, type Ref } from "vue";
import { HttpError, queryString } from "../api/public";
import type { SearchResult } from "../common/types";

export function useSearch(open: Ref<boolean>, input: Ref<HTMLInputElement | null>, close: () => void) {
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
      const url = `/api/public/search?${queryString({ query: term, page: 1, pageSize: 10, scope: "all" })}`;
      const response = await fetch(url, { signal: request.signal, headers: { accept: "application/json" } });
      const data = await response.json() as { items?: SearchResult[]; message?: string };
      if (current !== sequence) return;
      if (!response.ok) throw new HttpError(response.status, "SEARCH_FAILED", data.message ?? "搜索暂时失败。");
      results.value = data.items ?? [];
    } catch (cause) {
      if (current !== sequence || (cause instanceof DOMException && cause.name === "AbortError")) return;
      results.value = [];
      error.value = cause instanceof Error ? cause.message : "搜索暂时失败，请重试。";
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

  watch(open, async (visible) => {
    if (visible) {
      await nextTick();
      input.value?.focus();
    } else {
      cancel();
      query.value = "";
      results.value = [];
      error.value = "";
    }
  });

  function shortcut(event: KeyboardEvent): void {
    if (event.isComposing || event.keyCode === 229 || event.repeat) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
      event.preventDefault();
      if (open.value) close();
      else open.value = true;
    }
  }

  function retry(): void {
    const term = query.value.trim();
    if (term === "") return;
    cancel();
    const currentSequence = sequence;
    void search(term, currentSequence);
  }

  if (typeof window !== "undefined") window.addEventListener("keydown", shortcut);
  onBeforeUnmount(() => {
    cancel();
    window.removeEventListener("keydown", shortcut);
  });

  return { query, results, loading, debouncing, error, empty, length, retry };
}
