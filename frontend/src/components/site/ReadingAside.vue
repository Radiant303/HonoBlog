<script setup lang="ts">
import { ref, toRef } from "vue";
import type { Heading } from "../../common/types";
import { useReadingProgress } from "../../composables/useReadingProgress";
const props = withDefaults(defineProps<{ headings: Heading[]; actions?: boolean }>(), { actions: true });
const emit = defineEmits<{ share: []; reward: [] }>();
const toc = ref<HTMLElement | null>(null);
const { progress, active } = useReadingProgress(toRef(props, "headings"), toc);
</script>

<template><aside class="article-aside"><div class="article-sticky"><section aria-label="文章目录"><div class="section-title toc-title">目录</div><p v-if="headings.length === 0" class="toc-empty">这篇内容没有目录。</p><ul v-else ref="toc" class="toc"><li v-for="(heading, index) in headings" :key="`${heading.id}-${index}`" :data-heading-index="index" :data-target="heading.id" :class="{ active: active === heading.id }"><span class="toc-marker" :style="{ width: `${4 * (7 - heading.depth)}px` }" aria-hidden="true"></span><a :href="`#${heading.id}`" :aria-current="active === heading.id ? 'location' : undefined">{{ heading.text }}</a></li></ul><hr class="toc-separator"><div class="reading-progress">进度 <span>{{ progress }}</span>%</div></section><div v-if="actions" class="action-aside"><button type="button" aria-label="分享文章" @click="emit('share')"><i class="iconfont icon-share" aria-hidden="true"></i></button><button type="button" aria-label="赞赏作者" @click="emit('reward')"><i class="iconfont icon-user-heart" aria-hidden="true"></i></button></div></div></aside></template>
