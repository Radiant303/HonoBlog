<script setup lang="ts">
import { useMessages } from "../../common/i18n";
import { computed, nextTick, ref, watch } from "vue";
import { toolLabels, type ChatTurn, type ToolStep } from "../../common/chat";
import ChatMarkdown from "./ChatMarkdown";

const t = useMessages();

const props = defineProps<{ turn: ChatTurn; busy: boolean; speaking: boolean }>();
const emit = defineEmits<{ copy: []; speak: [text: string]; retry: []; edit: []; navigate: []; newChat: [] }>();
const body = ref<HTMLElement>();
const atLimit = computed(() => props.turn.failure?.code === "CONTEXT_EXCEEDED");
const thinkingLabels = computed(() => ({ summary: t.value.summary, process: t.value.reasoning, mixed: t.value.reasoningSummary }));
const thoughtBody = ref<HTMLElement>();
watch(() => props.turn.thinking?.text, () => {
  const el = thoughtBody.value;
  if (el && el.scrollHeight - el.clientHeight - el.scrollTop < 28) {
    void nextTick(() => { el.scrollTop = el.scrollHeight; });
  }
});
const voiceLabel = computed(() => props.speaking ? t.value.stopReading : t.value.readAloud);
const progress = computed(() => {
  const last = props.turn.tools.at(-1);
  if (!last) return t.value.thinking;
  return last.name === "read_post" && last.status === "ok" ? t.value.reading : t.value.finding;
});
function describe(step: ToolStep) {
  if (step.status === "error") return t.value.toolError;
  if (step.name === "read_post") return step.count ? t.value.read : t.value.endOfPost;
  return step.name === "list_tags" ? t.value.toolTags(step.count) : t.value.toolPosts(step.count);
}
</script>

<template>
  <div class="bc-answer" :data-status="turn.status ?? turn.failure?.code ?? 'pending'">
    <details v-if="turn.thinking?.text.trim()" class="bc-thinking" :open="!turn.status" aria-live="off">
      <summary>
        <span :class="{ 'bc-progress': !turn.status }">{{ thinkingLabels[turn.thinking.kind] }}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6" /></svg>
      </summary>
      <div ref="thoughtBody" class="bc-thought-body" tabindex="0">{{ turn.thinking.text }}</div>
    </details>
    <details v-if="turn.tools.length && !atLimit" class="bc-tool">
      <summary>{{ turn.tools.map(step => t[toolLabels[step.name]] + (step.status === 'error' ? t.failed : '')).join(' → ') }}</summary>
      <p v-for="(step, i) in turn.tools" :key="i">{{ t[toolLabels[step.name]] }} · {{ describe(step) }}</p>
    </details>
    <template v-if="atLimit">
      <p class="bc-text">{{ turn.failure?.message }}</p>
      <button type="button" class="bc-new-chat" @click="emit('newChat')">{{ t.startChat }}</button>
    </template>
    <div v-else-if="turn.failure" class="bc-failure" role="alert">
      {{ turn.failure.message }}
      <button v-if="turn.failure.retryable" type="button" class="bc-retry" :disabled="busy" @click="emit('retry')">{{ t.retry }}</button>
      <button v-else type="button" class="bc-retry" :disabled="busy" @click="emit('edit')">
        {{ turn.failure.code === 'DAILY_QUOTA_EXCEEDED' ? t.restoreQuestion : t.editQuestion }}
      </button>
    </div>
    <span v-else-if="!turn.status && !turn.text && !turn.thinking?.text.trim()" class="bc-progress" role="status">{{ progress }}</span>
    <div v-if="turn.text" ref="body" class="bc-text bc-markdown">
      <ChatMarkdown :text="turn.text" :links="turn.links" @navigate="emit('navigate')" />
    </div>
    <div v-if="turn.status" class="bc-tools">
      <button type="button" class="bc-icon" :title="voiceLabel" :aria-label="voiceLabel" :aria-pressed="speaking" @click="emit('speak', body?.innerText.trim() || turn.text)">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 4 6 9H2v6h4l5 5ZM15 8q4 4 0 8m3-11q7 7 0 14"/></svg>
      </button>
      <button type="button" class="bc-icon" :title="t.copyReply" :aria-label="t.copyReply" @click="emit('copy')">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v10h2"/></svg>
      </button>
    </div>
  </div>
</template>
