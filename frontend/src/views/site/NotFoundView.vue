<script setup lang="ts">
import { useMessages } from "../../common/i18n";
import { onBeforeUnmount, onMounted, ref } from "vue";

const t = useMessages();
const flashlight = ref<HTMLElement | null>(null);
function move(event: PointerEvent) {
  if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;
  if (flashlight.value) flashlight.value.style.backgroundImage = `radial-gradient(circle 16vmax at ${event.clientX}px ${event.clientY}px, rgb(0 0 0 / 0) 0%, rgb(0 0 0 / .5) 80%, rgb(0 0 0 / .8) 100%)`;
}
onMounted(() => {
  move(new PointerEvent("pointermove", { clientX: 0, clientY: 0 }));
  window.addEventListener("pointermove", move, { passive: true });
});
onBeforeUnmount(() => window.removeEventListener("pointermove", move));
</script>

<template><div class="error-page"><h1>Not Found</h1><p>{{ t.brokenLink }}</p><a href="/"><i class="iconfont icon-arrow-left-up" aria-hidden="true"></i><span>{{ t.returnHome }}</span></a></div><div ref="flashlight" class="flashlight" aria-hidden="true"></div></template>
