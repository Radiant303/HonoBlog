import { onBeforeUnmount, onMounted, ref } from "vue";
import { fetchHitokoto } from "../api/hitokoto";
import type { HomeQuote } from "../common/site";

const quoteTimeoutMs = 3000;

export function useHomeQuote(shouldFetch: () => boolean) {
  const quote = ref<HomeQuote | null>(null);
  let controller: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  onMounted(async () => {
    if (!shouldFetch()) return;
    if (typeof AbortController !== "undefined") controller = new AbortController();
    timer = setTimeout(() => controller?.abort(), quoteTimeoutMs);
    try {
      const result = await fetchHitokoto(controller?.signal);
      if (!controller?.signal.aborted) quote.value = result;
    } catch {
      // 一言服务不可用时，首页继续显示本地引言。
    } finally {
      clearTimeout(timer);
    }
  });

  onBeforeUnmount(() => {
    clearTimeout(timer);
    controller?.abort();
  });
  return quote;
}
