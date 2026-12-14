<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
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

<template><div class="error-page"><h1>Not Found</h1><p>对不起，这个链接坏了。可能有些东西被删除，或者被移动了。无论如何，这里没什么可看的。</p><a href="/"><i class="iconfont icon-arrow-left-up" aria-hidden="true"></i><span>传送回首页</span></a></div><div ref="flashlight" class="flashlight" aria-hidden="true"></div></template>
