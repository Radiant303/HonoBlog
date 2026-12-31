<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
import { ref, watchPostEffect } from "vue";
import { renderMermaidBlocks } from "../shared/mermaid";
import MarkdownSkeleton from './MarkdownSkeleton.vue';

const props = defineProps<{ html: string; loading: boolean; error: string; pending?: boolean }>();
defineEmits<{ retry: [] }>();
const article = ref<HTMLElement>();

watchPostEffect(() => {
  const container = article.value;
  if (!container) return;
  // 只接收共用渲染器清洗过的 HTML。保留未改动的首尾块，避免每次按键都重载视频和图片。
  const template = document.createElement("template");
  template.innerHTML = props.html;
  const next = template.content;
  const previous = Array.from(container.childNodes);
  let start = 0, end = previous.length;
  while (start < end && next.firstChild && previous[start]!.isEqualNode(next.firstChild)) {
    start++;
    next.firstChild.remove();
  }
  while (end > start && next.lastChild && previous[end - 1]!.isEqualNode(next.lastChild)) {
    end--;
    next.lastChild.remove();
  }
  for (let i = start; i < end; i++) previous[i]!.remove();
  renderMermaidBlocks(next);
  container.insertBefore(next, previous[end] ?? null);
});
</script>

<template>
  <div class="editor-pane">
    <div class="editor-pane-head">
      <span>{{ t.livePreview }}</span>
      <span v-if="loading" class="preview-loading" role="status">{{ t.rendering }}</span>
    </div>
    <div class="markdown-preview" :aria-busy="pending || loading">
      <MarkdownSkeleton v-if="pending || (loading && !html)" />
      <p v-else-if="error" class="admin-error" role="alert">{{ error }} <button type="button" class="btn" @click="$emit('retry')">{{ t.retry }}</button></p>
      <p v-else-if="!html && !loading" class="preview-empty">{{ t.emptyPreview }}</p>
      <article v-show="html" ref="article" class="markdown" />
    </div>
  </div>
</template>

<style scoped>
.preview-loading { animation: reveal 0s .15s both; }
@keyframes reveal { from { opacity: 0; } to { opacity: 1; } }
</style>
