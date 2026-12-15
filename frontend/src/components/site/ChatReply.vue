<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue";
import { toolLabels, type ChatTurn, type ToolStep } from "../../common/chat";

const props = defineProps<{ turn: ChatTurn; busy: boolean; speaking: boolean }>();
const emit = defineEmits<{ copy: []; speak: []; retry: []; edit: []; navigate: []; newChat: [] }>();
const atLimit = computed(() => props.turn.failure?.code === "CONTEXT_EXCEEDED");
const thinkingLabels = { summary: "思考摘要", process: "思考过程", mixed: "思考过程与摘要" };
const thoughtBody = ref<HTMLElement>();
watch(() => props.turn.thinking?.text, () => {
  const el = thoughtBody.value;
  if (el && el.scrollHeight - el.clientHeight - el.scrollTop < 28) {
    void nextTick(() => { el.scrollTop = el.scrollHeight; });
  }
});
const voiceLabel = computed(() => props.speaking ? "停止朗读" : "朗读回复");
const progress = computed(() => {
  if (props.turn.sources) return "正在整理回答…";
  const last = props.turn.tools.at(-1);
  if (!last) return "正在思考…";
  return last.name === "read_post" && last.status === "ok" ? "正在阅读原文…" : "正在查找文章…";
});
function describe(step: ToolStep) {
  if (step.status === "error") return "调用失败";
  if (step.name === "read_post") return step.count ? "已读取原文" : "已读至文末";
  return `本页 ${step.count} ${step.name === "list_tags" ? "个标签" : "篇文章"}`;
}
const parts = computed(() => props.turn.text.split(/(\[[1-9]\d*\])/g).map((text, i) => ({
  text, source: i % 2 ? props.turn.sources?.[Number(text.slice(1, -1)) - 1] : undefined,
})));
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
      <summary>{{ turn.tools.map(step => toolLabels[step.name] + (step.status === 'error' ? '（失败）' : '')).join(' → ') }}</summary>
      <p v-for="(step, i) in turn.tools" :key="i">{{ toolLabels[step.name] }} · {{ describe(step) }}</p>
    </details>
    <template v-if="atLimit">
      <p class="bc-text">{{ turn.failure?.message }}</p>
      <button type="button" class="bc-new-chat" @click="emit('newChat')">新建会话</button>
    </template>
    <div v-else-if="turn.failure" class="bc-failure" role="alert">
      {{ turn.failure.message }}
      <button v-if="turn.failure.retryable" type="button" class="bc-retry" :disabled="busy" @click="emit('retry')">重试</button>
      <button v-else type="button" class="bc-retry" :disabled="busy" @click="emit('edit')">修改问题</button>
    </div>
    <span v-else-if="!turn.status && !turn.text && !turn.thinking?.text.trim()" class="bc-progress" role="status">{{ progress }}</span>
    <span v-else-if="turn.status === 'insufficient' || turn.status === 'clarify'" class="bc-hint">
      {{ turn.status === 'clarify' ? '需要补充信息' : '依据不足' }}
    </span>
    <p v-if="turn.text" class="bc-text"><template v-for="(part, i) in parts" :key="i"><a
      v-if="part.source" :href="part.source.url" :aria-label="`来源 ${part.source.index}：${part.source.title}`"
      @click.exact="emit('navigate')">{{ part.text }}</a><template v-else>{{ part.text }}</template></template></p>
    <ol v-if="turn.text && turn.sources?.length" class="bc-sources" aria-label="来源">
      <li v-for="source in turn.sources" :key="source.index">
        <a :href="source.url" @click.exact="emit('navigate')">[{{ source.index }}] {{ source.title }}</a>
        <blockquote v-if="source.quote">{{ source.quote }}</blockquote>
      </li>
    </ol>
    <div v-if="turn.status" class="bc-tools">
      <button type="button" class="bc-icon" :title="voiceLabel" :aria-label="voiceLabel" :aria-pressed="speaking" @click="emit('speak')">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 4 6 9H2v6h4l5 5ZM15 8q4 4 0 8m3-11q7 7 0 14"/></svg>
      </button>
      <button type="button" class="bc-icon" title="复制回复" aria-label="复制回复" @click="emit('copy')">
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v10h2"/></svg>
      </button>
    </div>
  </div>
</template>
