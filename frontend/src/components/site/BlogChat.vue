<script setup lang="ts">
import { useMessages } from "../../common/i18n";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { UI } from "../../common/ui";
import type { ChatTurn } from "../../common/chat";
import { copyText } from "../../utils/clipboard";
import ChatReply from "./ChatReply.vue";

const t = useMessages();

const props = defineProps<{ slug?: string; turns: ChatTurn[]; busy: boolean }>();
const emit = defineEmits<{ send: [question: string]; stop: []; reset: [] }>();
const root = ref<HTMLElement>(), thread = ref<HTMLElement>(), input = ref<HTMLTextAreaElement>();
const launcher = ref<HTMLButtonElement>(), closeButton = ref<HTMLButtonElement>();
const open = ref(false), draft = ref(""), composing = ref(false);
const tooLong = computed(() => Array.from(draft.value.trim()).length > 2000);
const atLimit = computed(() => props.turns.at(-1)?.failure?.code === "CONTEXT_EXCEEDED");
const canSend = computed(() => !atLimit.value && !composing.value && !tooLong.value && !!draft.value.trim() && !props.busy);
const sendLabel = computed(() => props.busy ? t.value.stop : t.value.send);
const speaking = ref<number>();
let utterance: SpeechSynthesisUtterance | undefined;
let action = 0;

async function copy(text: string) {
  const id = ++action;
  try {
    await copyText(text);
    if (id === action) UI.toast(t.value.copiedReply);
  } catch {
    if (id === action) UI.toast(t.value.copyReplyFailed, {type:"error",description:t.value.copyManually});
  }
}
function silence() {
  if (!utterance) return;
  utterance = undefined;
  speaking.value = undefined;
  window.speechSynthesis.cancel();
}
function speak(turn: ChatTurn, text: string) {
  const playing = speaking.value === turn.id;
  silence();
  if (playing) return;
  if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) return UI.toast(t.value.unsupportedSpeech, {type:"warning"});
  const voice = new SpeechSynthesisUtterance(text);
  voice.lang = document.documentElement.lang || "zh-CN";
  voice.onend = voice.onerror = (event: SpeechSynthesisEvent) => {
    if (utterance !== voice) return;
    speaking.value = undefined;
    utterance = undefined;
    if (event.type === "error") UI.toast(t.value.speechFailed, {type:"error",description:t.value.checkVoice});
  };
  utterance = voice;
  speaking.value = turn.id;
  try { window.speechSynthesis.speak(voice); }
  catch { silence(); UI.toast(t.value.speechFailed, {type:"error",description:t.value.checkVoice}); }
}
function clearActions() { action++; silence(); }

function fit() {
  if (!open.value || !root.value) return;
  const viewport = window.visualViewport;
  const height = viewport?.height || window.innerHeight;
  root.value.style.marginBottom = `${Math.max(0, window.innerHeight - height - (viewport?.offsetTop ?? 0))}px`;
  root.value.style.setProperty("--bc-height", `${height}px`);
  root.value.classList.toggle("bc-compact", height <= 490);
  resizeInput();
}
function resizeInput() {
  const field = input.value;
  if (!field || !open.value) return;
  field.style.height = "auto";
  field.style.height = `${Math.max(32, Math.min(field.scrollHeight, 98))}px`;
}
function scrollToEnd() {
  if (open.value && thread.value) thread.value.scrollTop = thread.value.scrollHeight;
}
watch(draft, resizeInput, { flush: "post" });
watch(() => {
  const last = props.turns.at(-1);
  return [last?.id, last?.tools.length, last?.thinking?.text, last?.text, last?.status, last?.failure];
}, ([id], [previous]) => {
  const el = thread.value;
  if (el && (id !== previous || el.scrollHeight - el.scrollTop - el.clientHeight < 48)) void nextTick(scrollToEnd);
});
async function show() {
  open.value = true;
  await nextTick();
  if (!open.value) return;
  fit();
  const target = window.matchMedia("(pointer: fine)").matches ? input : closeButton;
  target.value?.focus({ preventScroll: true });
  scrollToEnd();
}
function close(restore = true) {
  if (!open.value) return;
  clearActions();
  if (restore) launcher.value?.focus({ preventScroll: true });
  open.value = false;
  composing.value = false;
  root.value?.style.removeProperty("margin-bottom");
}
function outside(event: PointerEvent) {
  if (!root.value?.contains(event.target as Node)) close(false);
}
function shortcut(event: KeyboardEvent) {
  if (!open.value || event.isComposing || event.keyCode === 229 || composing.value) return;
  if (event.key === "Escape" || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k")) close();
}
function reset() {
  clearActions();
  draft.value = "";
  composing.value = false;
  emit("reset");
  input.value?.focus({ preventScroll: true });
}
function newChat(question: string) {
  const pending = draft.value || question;
  reset();
  draft.value = pending;
}
function edit(question: string) {
  draft.value = question;
  input.value?.focus({ preventScroll: true });
}
function send(retry?: string) {
  if (props.busy || atLimit.value || (!retry && !canSend.value)) return;
  clearActions();
  emit("send", retry ?? draft.value.trim());
  if (!retry) draft.value = "";
  input.value?.focus({ preventScroll: true });
}
function enter(event: KeyboardEvent) {
  if (event.shiftKey || event.isComposing || event.keyCode === 229 || composing.value) return;
  event.preventDefault();
  if (!event.repeat) send();
}
function pageHide() { close(false); draft.value = ""; }
onMounted(() => {
  document.addEventListener("keydown", shortcut, true);
  document.addEventListener("pointerdown", outside);
  window.addEventListener("pagehide", pageHide);
  window.addEventListener("resize", fit);
  window.visualViewport?.addEventListener("resize", fit);
  window.visualViewport?.addEventListener("scroll", fit);
});
onBeforeUnmount(() => {
  clearActions();
  document.removeEventListener("keydown", shortcut, true);
  document.removeEventListener("pointerdown", outside);
  window.removeEventListener("pagehide", pageHide);
  window.removeEventListener("resize", fit);
  window.visualViewport?.removeEventListener("resize", fit);
  window.visualViewport?.removeEventListener("scroll", fit);
});
</script>

<template>
  <div ref="root" id="ai-assistant" class="blog-chat" data-ai-mount :data-post-slug="slug">
    <button ref="launcher" class="bc-launch" type="button" :aria-label="open ? t.collapseChat : t.openChat"
      :aria-expanded="open" aria-controls="bc-panel" aria-haspopup="dialog" @click="open ? close() : show()">
      <svg class="bc-launch-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path class="bc-launch-bubble" d="M12 3H8a6 6 0 0 0-6 6v4a6 6 0 0 0 4 5.66V22l5-3h5a6 6 0 0 0 6-6v-1"/>
        <path class="bc-launch-trace" pathLength="1" d="M12 3H8a6 6 0 0 0-6 6v4a6 6 0 0 0 4 5.66V22l5-3h5a6 6 0 0 0 6-6v-1"/>
        <path class="bc-launch-spark" d="M18 1c.6 3.7 1.3 4.4 5 5-3.7.6-4.4 1.3-5 5-.6-3.7-1.3-4.4-5-5 3.7-.6 4.4-1.3 5-5Z"/>
        <path class="bc-launch-eye" d="M7 11v1"/>
        <path class="bc-launch-eye" d="M12 11v1"/>
        <path class="bc-launch-smile" d="M8.5 14c.9.8 2.1.8 3 0"/>
      </svg>
    </button>
    <Transition>
    <section v-show="open" id="bc-panel" class="bc-panel" role="dialog" aria-labelledby="bc-title" :inert="!open">
      <div class="bc-head">
        <h2 id="bc-title">{{ t.assistant }}</h2>
        <button type="button" class="bc-icon bc-new" :aria-label="t.newChat" :title="t.newChat" :disabled="!turns.length && !draft" @click="reset">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5H6a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3v-6"/><path d="m16.5 4.5 3 3M10 14l.8-3.8L18 3a2.1 2.1 0 0 1 3 3l-7.2 7.2Z"/></svg>
        </button>
        <button ref="closeButton" type="button" class="bc-icon bc-close" :aria-label="t.closeChat" :title="t.close" @click="close()">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>
        </button>
      </div>
      <div ref="thread" class="bc-thread" :tabindex="turns.length ? 0 : undefined">
        <div v-if="!turns.length" class="bc-intro">
          <svg class="bc-art" viewBox="0 0 84 68" aria-hidden="true">
            <path class="bc-tint" d="M17 45c0-16 11-27 27-27s29 10 29 26c0 11-9 16-28 16S17 55 17 45Z"/>
            <path d="M11 41C10 32 15 20 26 16q2-5 9-4 5-4 11 0 7-1 9 4c10 4 16 15 15 25-1 9-11 13-30 13S12 50 11 41Z"/>
            <path d="M26 16q-3 3-3 8m12-12q-4 4-4 9m15-9q4 4 4 9m5-5q3 3 3 8M30 34v3m21-3v3m-14 1q3.5 4 7 0"/>
            <path class="bc-glint" d="M68 3c.8 6 2 7.2 8 8-6 .8-7.2 2-8 8-.8-6-2-7.2-8-8 6-.8 7.2-2 8-8ZM8 17v8m-4-4h8m58 32v9m-4.5-4.5h9"/>
          </svg>
          <h3>{{ t.prompt }}</h3>
        </div>
        <div class="bc-log" role="log" :aria-label="t.history" aria-live="polite" aria-relevant="additions text">
          <template v-for="turn in turns" :key="turn.id">
            <div class="bc-user">{{ turn.question }}</div>
            <ChatReply :turn="turn" :busy="busy || atLimit" :speaking="speaking === turn.id" @copy="copy(turn.text)" @new-chat="newChat(turn.question)"
              @speak="speak(turn, $event)" @retry="send(turn.question)" @edit="edit(turn.question)" @navigate="close()" />
          </template>
        </div>
      </div>
      <div class="bc-foot">
        <div class="bc-note" role="status">{{ tooLong ? t.questionLimit : '' }}</div>
        <form class="bc-composer" @submit.prevent="send()">
          <textarea ref="input" v-model="draft" :aria-label="t.message" rows="1" :readonly="atLimit"
            :placeholder="atLimit ? t.startNew : t.placeholder" autocomplete="off"
            :aria-invalid="tooLong" @keydown.enter="enter" @compositionstart="composing = true" @compositionend="composing = false"></textarea>
          <button class="bc-send" :class="{ 'bc-busy': busy }" type="button" :aria-label="sendLabel" :title="sendLabel"
            :disabled="!busy && !canSend" @click="$event.detail < 2 && (busy ? emit('stop') : send())">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V4m-7 7 7-7 7 7"/><rect x="6" y="6" width="12" height="12" rx="2"/></svg>
          </button>
        </form>
        <p>{{ t.disclaimer }}</p>
      </div>
    </section>
    </Transition>
  </div>
</template>
