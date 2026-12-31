<script setup lang="ts">
import { useMessages } from "../../common/i18n";
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { UI, type ToastMessage } from '../../common/ui';

const t = useMessages();

interface Item extends ToastMessage {
  height: number;
  remaining: number;
  started: number;
  timer?: ReturnType<typeof setTimeout>;
}
const stack = ref<HTMLElement>();
const items = ref<Item[]>([]);
const hovering = ref(false), focused = ref(false), hidden = ref(false);
const swipe = ref<{ id: number; start: number; time: number; offset: number }>();
const expanded = computed(() => hovering.value || focused.value);
const paused = computed(() => expanded.value || hidden.value || swipe.value !== undefined);
const visible = computed(() => items.value.slice(0, 3));
const offsets = computed(() => visible.value.map((_, i) =>
  i * 14 + (expanded.value ? visible.value.slice(0, i).reduce((sum, item) => sum + item.height, 0) : 0)));
const height = computed(() => {
  const lastIndex = visible.value.length - 1;
  if (lastIndex < 0) return 0;
  const heightIndex = expanded.value ? lastIndex : 0;
  return (offsets.value[lastIndex] ?? 0) + (visible.value[heightIndex]?.height ?? 0);
});
let observer: ResizeObserver | undefined;

function start(item: Item) {
  if (paused.value || item.timer !== undefined || !Number.isFinite(item.remaining)) return;
  item.started = performance.now();
  item.timer = setTimeout(() => dismiss(item.id), Math.max(0, item.remaining));
}
function pause(item: Item) {
  if (item.timer === undefined) return;
  clearTimeout(item.timer);
  item.timer = undefined;
  item.remaining -= performance.now() - item.started;
}
watch(paused, stopped => items.value.forEach(stopped ? pause : start), { flush: 'sync' });

function dismiss(id: number) {
  const index = items.value.findIndex(item => item.id === id);
  if (index < 0) return;
  const hadFocus = document.activeElement?.closest('[data-toast-id]')?.getAttribute('data-toast-id') === String(id);
  pause(items.value[index]!);
  items.value.splice(index, 1);
  if (items.value.length === 0) {
    hovering.value = false;
    focused.value = false;
  }
  else if (hadFocus) void nextTick(() => stack.value?.querySelector<HTMLElement>('[data-toast-id]:not([inert])')?.focus());
}
function shortcut(event: KeyboardEvent) {
  if (event.altKey && event.code === 'KeyT' && items.value.length) {
    event.preventDefault();
    stack.value?.focus({ preventScroll: true });
  }
}
function beginSwipe(event: PointerEvent, item: Item) {
  if (item.type === 'loading' || event.button !== 0 || !event.isPrimary || (event.target as Element).closest('button')) return;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  swipe.value = { id: item.id, start: event.clientY, time: event.timeStamp, offset: 0 };
}
function moveSwipe(event: PointerEvent) {
  if (!swipe.value || !event.isPrimary) return;
  swipe.value.offset = Math.min(0, event.clientY - swipe.value.start);
}
function endSwipe(event: PointerEvent) {
  const drag = swipe.value;
  if (!drag || !event.isPrimary) return;
  swipe.value = undefined;
  const distance = -drag.offset;
  if (distance >= 45 || (distance > 4 && distance / (event.timeStamp - drag.time) > 0.11)) dismiss(drag.id);
}
function receive(event: Event) {
  const message = (event as CustomEvent<ToastMessage>).detail;
  items.value.unshift({ ...message, remaining: message.duration, started: 0, height: message.description ? 74 : 54 });
  start(items.value[0]!);
}
function remove(event: Event) { dismiss((event as CustomEvent<number>).detail); }
function visibility() { hidden.value = document.hidden; }
function updateFocus() {
  void nextTick(() => { focused.value = stack.value?.contains(document.activeElement) === true; });
}
function measure(element: HTMLElement) {
  const item = visible.value.find(entry => entry.id === Number(element.dataset.contentId));
  if (item && element.offsetHeight) item.height = parseFloat(getComputedStyle(element).height) + 2;
}
const vMeasure = {
  mounted(el: HTMLElement) { measure(el); observer?.observe(el); },
  unmounted(el: HTMLElement) { observer?.unobserve(el); },
};
onMounted(() => {
  if (typeof ResizeObserver !== 'undefined') {
    observer = new ResizeObserver(entries => entries.forEach(entry => measure(entry.target as HTMLElement)));
  }
  window.UI = UI;
  visibility();
  document.addEventListener('keydown', shortcut);
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('blog:toast', receive);
  window.addEventListener('blog:dismiss', remove);
});
onBeforeUnmount(() => {
  items.value.forEach(pause);
  observer?.disconnect();
  document.removeEventListener('keydown', shortcut);
  document.removeEventListener('visibilitychange', visibility);
  window.removeEventListener('blog:toast', receive);
  window.removeEventListener('blog:dismiss', remove);
  if (window.UI === UI) delete window.UI;
});
</script>

<template>
  <div ref="stack" class="toast-region" aria-live="polite" :aria-label="t.notifications" aria-keyshortcuts="Alt+T" tabindex="-1" :style="{ height: height+'px' }"
    @mouseenter="hovering=true" @mouseleave="hovering=false" @focusin="focused=true" @focusout="updateFocus">
    <TransitionGroup name="message" @before-leave="el => ((el as HTMLElement).inert=true)">
      <div v-for="(item,i) in visible" :key="item.id" :data-toast-id="item.id" :data-kind="item.type"
        class="toast-card" :role="item.type==='error'?'alert':'status'" :inert="!expanded && i>0" :class="{ folded: !expanded && i>0, swiping: swipe?.id===item.id }"
        :tabindex="expanded || !i ? 0 : -1"
        :style="{ zIndex:3-i, top:offsets[i]+'px', height:(expanded ? item.height : visible[0]!.height)+'px', scale: expanded ? 1 : 1-i*.05,
          '--swipe': (swipe?.id === item.id ? swipe.offset : 0) + 'px' }"
        @pointerdown="beginSwipe($event,item)" @pointermove="moveSwipe" @pointerup="endSwipe" @pointercancel="swipe=undefined" @lostpointercapture="swipe=undefined"
        @keydown.esc.stop.prevent="item.type!=='loading' && dismiss(item.id)">
        <div v-measure class="toast-content" :data-content-id="item.id">
          <svg v-if="item.type!=='default'" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <g v-if="item.type==='loading'">
              <path v-for="i in 8" :key="i" d="M12 3v3" :transform="'rotate('+i*45+' 12 12)'" />
            </g>
            <path v-else-if="item.type==='warning'" d="M12 3c2 0 3.1 2.1 5.3 5.9l2 3.4c2.2 3.7 3.3 5.6 2.4 7.1S18.5 21 14 21h-4c-4.5 0-6.8 0-7.7-1.6s.2-3.4 2.4-7.1l2-3.4C8.9 5.1 10 3 12 3Zm0 6v4m0 3.6v.3"/>
            <g v-else>
              <circle cx="12" cy="12" r="10"/>
              <path v-if="item.type==='success'" d="m8 12.5 2.5 2.5L16 9"/>
              <path v-else-if="item.type==='error'" d="m8.5 8.5 7 7m0-7-7 7"/>
              <path v-else d="M12 16v-4m0-3.6v-.3"/>
            </g>
          </svg>
          <div class="toast-text">
            <div class="toast-title">{{ item.message }}</div>
            <div v-if="item.description" class="toast-description">{{ item.description }}</div>
          </div>
        </div>
        <button v-if="item.type!=='loading'" type="button" :tabindex="expanded || !i ? 0 : -1" :aria-label="t.dismiss" @click="dismiss(item.id)">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="m6 6 12 12m0-12L6 18"/></svg>
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.toast-region {
  /* 中性色表面在 OKLCH 混色时必须继承消息色相。 */
  --surface: oklch(1 0 none);
  --ink: oklch(.145 0 0);
  --edge: oklch(.93 0 none);
  --success: oklch(.596 .145 163.225);
  --warning: oklch(.681 .162 75.834);
  --error: oklch(.577 .245 27.325);
  --info: oklch(.588 .158 241.966);
  position: fixed;
  z-index: 999999999;
  top: calc(24px + env(safe-area-inset-top));
  left: 50%;
  transform: translateX(-50%);
  width: 356px;
  font: 13px/1.5 ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif;
  text-align: left;
  outline: none;
}
[data-theme=dark] .toast-region {
  --surface: oklch(.305 0 none);
  --ink: oklch(.965 0 0);
  --edge: oklch(1 0 none / .1);
  --success: oklch(.696 .17 162.48);
  --warning: oklch(.769 .188 70.08);
  --error: oklch(.704 .191 22.216);
  --info: oklch(.613 .14 239.919);
}
.toast-card {
  --bg: var(--surface);
  --outline: var(--edge);
  position: absolute;
  width: 100%;
  border-radius: 1rem;
  border: 1px solid var(--outline);
  background: var(--bg);
  color: var(--tone, var(--ink));
  box-shadow: 0 4px 12px rgb(0 0 0 / .1);
  touch-action: none;
  translate: 0 var(--swipe);
  transition: translate .4s, scale .4s, top .4s, height .4s, opacity .4s, box-shadow .2s;
}
.toast-card[data-kind=success] { --tone: var(--success); }
.toast-card[data-kind=error] { --tone: var(--error); }
.toast-card[data-kind=info] { --tone: var(--info); }
.toast-card[data-kind=warning] { --tone: var(--warning); --bg-ratio: 18%; --border-ratio: 38%; }
.toast-card:is([data-kind=success],[data-kind=error],[data-kind=info],[data-kind=warning]) {
  --bg: color-mix(in oklch, var(--tone) var(--bg-ratio, 16%), var(--surface));
  --outline: color-mix(in oklch, var(--tone) var(--border-ratio, 35%), var(--edge));
}
.toast-content { display: flex; align-items: center; gap: 11px; padding: 16px; }
.toast-content > svg { width: 16px; height: 16px; flex: none; margin-left: -4px; }
.toast-text { min-width: 0; overflow-wrap: anywhere; }
.toast-title { font-weight: 500; }
.toast-description { margin-top: 2px; line-height: 1.4; }
.toast-card button {
  position: absolute; top: -7px; left: -7px;
  display: grid; place-items: center;
  width: 20px; height: 20px; padding: 0; border-radius: 50%;
  color: inherit; background: var(--bg);
  border: 1px solid var(--outline); cursor: pointer;
}
.toast-card button:hover { background: rgb(var(--color-muted)); border-color: var(--edge); }
.toast-card button svg { width: 12px; height: 12px; }
.toast-card :focus-visible, .toast-card:focus-visible { outline: none; box-shadow: 0 4px 12px #0000001a, 0 0 0 2px #0003; }
.toast-card > * { transition: opacity .4s; }
.toast-card.folded > * { opacity: 0; }
.toast-card.swiping { transition: none; }
.message-enter-from, .message-leave-to { opacity: 0; translate: 0 -100%; }
.message-leave-active { pointer-events: none; }
[data-kind=loading] .toast-content > svg { animation: toast-spin 1s linear infinite; }
@keyframes toast-spin { to { transform: rotate(360deg); } }
@media (max-width: 600px) {
  .toast-region {
    top: calc(16px + env(safe-area-inset-top));
    left: calc(16px + env(safe-area-inset-left));
    right: calc(16px + env(safe-area-inset-right));
    width: auto;
    transform: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  .toast-card, .toast-card > * { transition: none !important; translate: none; }
  [data-kind=loading] .toast-content > svg { animation: none; }
}
</style>
