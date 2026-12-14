import { computed, nextTick, onBeforeUnmount, ref, watch, type Ref } from "vue";
import { HttpError, queryString } from "../api/public";
import type { SearchResult } from "../common/types";

export function useSearch(open: Ref<boolean>, input: Ref<HTMLInputElement | null>, close: () => void) {
  const query = ref(""), results = ref<SearchResult[]>([]), error = ref("");
  const loading = ref(false), debouncing = ref(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | undefined;
  let sequence = 0;
  const length = computed(() => Array.from(query.value).length);
  const empty = computed(() => !loading.value && !debouncing.value && !error.value && query.value.trim().length > 0 && results.value.length === 0);
  function cancel() {
    if (timer) clearTimeout(timer);
    timer = undefined;
    controller?.abort();
    controller = undefined;
    sequence++;
    loading.value = false;
    debouncing.value = false;
  }
  async function search(term: string, current: number) {
    const request = new AbortController();
    const minimumLoading = new Promise<void>((resolve) => setTimeout(resolve, 180));
    controller = request;
    loading.value = true; error.value = "";
    try {
      const response = await fetch(`/api/public/search?${queryString({ query: term, page: 1, pageSize: 10, scope: "all" })}`, { signal: request.signal, headers: { accept: "application/json" } });
      const data = await response.json() as { items?: SearchResult[]; message?: string };
      if (current !== sequence) return;
      if (!response.ok) throw new HttpError(response.status, "SEARCH_FAILED", data.message ?? "搜索暂时失败。");
      results.value = data.items ?? [];
    } catch (cause) {
      if (current !== sequence || cause instanceof DOMException && cause.name === "AbortError") return;
      results.value = [];
      error.value = cause instanceof Error ? cause.message : "搜索暂时失败，请重试。";
    } finally {
      if (current === sequence) await minimumLoading;
      if (current === sequence) { loading.value = false; if (controller === request) controller = undefined; }
    }
  }
  watch(query, (value) => {
    const normalized = Array.from(value).slice(0, 64).join("");
    if (value !== normalized) { query.value = normalized; return; }
    cancel();
    results.value = []; error.value = "";
    const term = normalized.trim();
    if (!term) return;
    const current = sequence;
    debouncing.value = true;
    timer = setTimeout(() => { timer = undefined; debouncing.value = false; void search(term, current); }, 350);
  });
  watch(open, async (visible) => {
    if (visible) { await nextTick(); input.value?.focus(); }
    else { cancel(); query.value = ""; results.value = []; error.value = ""; }
  });
  const shortcut = (event: KeyboardEvent) => {
    if (event.isComposing || event.keyCode === 229 || event.repeat) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); if (open.value) close(); else open.value = true; }
  };
  if (typeof window !== "undefined") window.addEventListener("keydown", shortcut);
  onBeforeUnmount(() => { cancel(); window.removeEventListener("keydown", shortcut); });
  return { query, results, loading, debouncing, error, empty, length, retry: () => { const term = query.value.trim(); if (term) { cancel(); const current = sequence; void search(term, current); } } };
}
