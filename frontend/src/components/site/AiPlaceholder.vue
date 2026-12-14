<script setup lang="ts">
import { nextTick, ref } from "vue";
const props = defineProps<{ slug?: string }>();
const open = ref(false), closeButton = ref<HTMLButtonElement | null>(null);
async function toggle() {
  open.value = !open.value;
  if (open.value) { await nextTick(); closeButton.value?.focus(); }
}
</script>

<template>
  <div id="ai-assistant" class="blog-chat" data-ai-mount :data-post-slug="props.slug" @keydown.esc="open = false">
    <button class="bc-launch" type="button" aria-label="打开 AI 对话" :aria-expanded="open" aria-controls="bc-panel" aria-haspopup="dialog" @click="toggle">
      <svg class="bc-launch-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path class="bc-launch-bubble" d="M12 3H8a6 6 0 0 0-6 6v4a6 6 0 0 0 4 5.66V22l5-3h5a6 6 0 0 0 6-6v-1"/>
        <path class="bc-launch-trace" pathLength="1" d="M12 3H8a6 6 0 0 0-6 6v4a6 6 0 0 0 4 5.66V22l5-3h5a6 6 0 0 0 6-6v-1"/>
        <path class="bc-launch-spark" d="M18 1c.6 3.7 1.3 4.4 5 5-3.7.6-4.4 1.3-5 5-.6-3.7-1.3-4.4-5-5 3.7-.6 4.4-1.3 5-5Z"/>
        <path class="bc-launch-eye" d="M7 11v1"/>
        <path class="bc-launch-eye" d="M12 11v1"/>
        <path class="bc-launch-smile" d="M8.5 14c.9.8 2.1.8 3 0"/>
      </svg>
    </button>
    <section v-if="open" id="bc-panel" class="bc-panel" role="dialog" aria-labelledby="bc-title">
      <div class="bc-head"><svg class="bc-spark" viewBox="0 0 24 24" aria-hidden="true"><path d="M10 3c1.2 7.3 2.7 8.8 10 10-7.3 1.2-8.8 2.7-10 10C8.8 15.7 7.3 14.2 0 13 7.3 11.8 8.8 10.3 10 3Z"/><path d="M19 0v7m-3.5-3.5h7"/></svg><h2 id="bc-title">博客助手</h2><button type="button" class="bc-icon" aria-label="新对话" disabled>＋</button><button ref="closeButton" type="button" class="bc-icon" aria-label="关闭 AI 对话" @click="open = false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></div>
      <div class="bc-thread"><div class="bc-intro"><svg class="bc-art" viewBox="0 0 84 68" aria-hidden="true"><path class="bc-tint" d="M17 45c0-16 11-27 27-27s29 10 29 26c0 11-9 16-28 16S17 55 17 45Z"/><path d="M11 41C10 32 15 20 26 16q2-5 9-4 5-4 11 0 7-1 9 4c10 4 16 15 15 25-1 9-11 13-30 13S12 50 11 41Z"/><path d="M26 16q-3 3-3 8m12-12q-4 4-4 9m15-9q4 4 4 9m5-5q3 3 3 8M30 34v3m21-3v3m-14 1q3.5 4 7 0"/><path class="bc-glint" d="M68 3c.8 6 2 7.2 8 8-6 .8-7.2 2-8 8-.8-6-2-7.2-8-8 6-.8 7.2-2 8-8ZM8 17v8m-4-4h8m58 32v9m-4.5-4.5h9"/></svg><h3>想了解些什么？</h3></div></div>
      <div class="bc-foot"><div class="bc-note" role="status">对话服务将在后续阶段接通</div><form class="bc-composer"><textarea aria-label="输入消息" rows="1" maxlength="2000" placeholder="输入消息…" disabled></textarea><button class="bc-send" type="submit" aria-label="发送消息" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V4m-7 7 7-7 7 7"/><rect x="6" y="6" width="12" height="12" rx="2"/></svg></button></form><p>AI 回答仅供参考，请勿输入敏感信息</p></div>
    </section>
  </div>
</template>
