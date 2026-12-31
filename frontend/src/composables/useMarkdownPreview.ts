import { adminMessages as t } from "../common/i18n/admin";
import { onBeforeUnmount, onMounted, ref, watch } from "vue";
import type { PreviewResult } from "../workers/markdown";

interface SavedContent {
  contentMarkdown: string;
  contentHtml: string;
  wordCount?: number;
}

export function useMarkdownPreview(source: () => string, saved: () => SavedContent | undefined) {
  const preview = ref(""), previewError = ref(""), wordCount = ref(0), previewLoading = ref(false);
  let worker: Worker | undefined;
  let active: string | undefined;
  let pending: string | undefined;

  function show(result: PreviewResult) {
    previewLoading.value = false;
    previewError.value = result ? "" : t.value.previewFailed;
    if (result) {
      preview.value = result.html;
      wordCount.value = result.wordCount;
    }
  }

  function stopWorker() {
    worker?.terminate();
    worker = undefined;
    active = undefined;
  }

  function startWorker() {
    const instance = new Worker(new URL("../workers/markdown.ts", import.meta.url), { type: "module" });
    worker = instance;
    instance.onmessage = ({ data }: MessageEvent<PreviewResult>) => {
      if (worker !== instance) return;
      const text = active;
      active = undefined;
      if (pending !== undefined) run();
      else if (previewLoading.value && text === source()) show(data);
    };
    instance.onerror = () => {
      if (worker !== instance) return;
      stopWorker();
      if (previewLoading.value) show(null);
    };
    return instance;
  }

  // 连续输入时只排队最新一份源码，正在计算的旧结果不能覆盖新内容。
  function run() {
    if (active !== undefined || pending === undefined) return;
    active = pending;
    pending = undefined;
    try { (worker ?? startWorker()).postMessage(active); }
    catch { stopWorker(); show(null); }
  }
  function update() {
    const text = source(), snapshot = saved();
    pending = undefined;
    if (!text.trim()) return show({ html: "", wordCount: 0 });
    if (snapshot?.contentMarkdown === text && typeof snapshot.contentHtml === "string") {
      return show({ html: snapshot.contentHtml, wordCount: snapshot.wordCount ?? 0 });
    }
    previewError.value = "";
    previewLoading.value = true;
    if (active !== text) pending = text;
    run();
  }

  watch([source, saved], update, { immediate: true });
  onMounted(() => {
    // 趁编辑器读取文章时加载解析器，避免首次键入再等脚本下载。
    if (!worker && typeof Worker !== "undefined") {
      try { startWorker(); } catch { /* 输入时重试。 */ }
    }
  });
  function retryPreview() {
    // 重建线程，避免浏览器复用上次加载失败的模块。
    stopWorker();
    update();
  }
  onBeforeUnmount(stopWorker);
  return { preview, previewLoading, previewError, wordCount, retryPreview };
}
