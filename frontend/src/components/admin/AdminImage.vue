<script setup lang="ts">
import { ref, watch } from 'vue';

const props = defineProps<{ src?: string | null; fallback?: string; alt?: string }>();
const url = ref<string>();
const loaded = ref(false);
const frameKey = ref(0);
const revealed = ref(false);
watch(() => props.src, (src) => {
  url.value = src === undefined ? undefined : src || props.fallback;
}, { immediate: true });
watch(url, (next) => {
  // 已显现的占位延续到图片就绪，其余图片从拿到地址开始计时。
  if (!next || loaded.value) revealed.value = false;
  if (next && !revealed.value) frameKey.value++;
  loaded.value = false;
});
function failed() {
  url.value = url.value === props.fallback ? undefined : props.fallback;
}
</script>

<template>
  <span :key="frameKey" class="admin-image" :aria-hidden="!alt"
    :class="{ 'skeleton-block': src === undefined || (url && !loaded) }" @animationstart.self="revealed = true">
    <img v-if="url" :key="url" :src="url" :alt="alt ?? ''" loading="lazy" referrerpolicy="no-referrer"
      :class="{ loaded }" @load="loaded=true" @error="failed">
    <slot v-else-if="src !== undefined" />
  </span>
</template>

<style scoped>
.admin-image { display: grid; position: relative; place-items: center; overflow: hidden; }
.project-cover { height: auto; }
.admin-image img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0; }
.admin-image img.loaded { opacity: 1; }
.content-card-avatar img { object-fit: contain; }
</style>
