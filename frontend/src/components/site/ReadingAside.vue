<script setup lang="ts">
import { useMessages } from "../../common/i18n";
import { ref } from "vue";
import type { Heading } from "../../common/types";

const t = useMessages();

withDefaults(defineProps<{
  headings: Heading[];
  active: string;
  progress: number;
  actions?: boolean;
}>(), { actions: true });
const emit = defineEmits<{ share: []; reward: [] }>();
const toc = ref<HTMLElement | null>(null);
defineExpose({ toc });
</script>

<template><aside class="article-aside"><div class="article-sticky"><section :aria-label="t.postContents"><div class="section-title toc-title">{{ t.contents }}</div><p v-if="headings.length === 0" class="toc-empty">{{ t.noContents }}</p><ul v-else ref="toc" class="toc"><li v-for="(heading, index) in headings" :key="`${heading.id}-${index}`" :data-heading-index="index" :data-target="heading.id" :class="{ active: active === heading.id }"><span class="toc-marker" :style="{ width: `${4 * (7 - heading.depth)}px` }" aria-hidden="true"></span><a :href="`#${heading.id}`" :aria-current="active === heading.id ? 'location' : undefined">{{ heading.text }}</a></li></ul><hr class="toc-separator"><div class="reading-progress">{{ t.progress }} <span>{{ progress }}</span>%</div></section><div v-if="actions" class="action-aside"><button type="button" :aria-label="t.share" @click="emit('share')"><i class="iconfont icon-share" aria-hidden="true"></i></button><button type="button" :aria-label="t.support" @click="emit('reward')"><i class="iconfont icon-user-heart" aria-hidden="true"></i></button></div></div></aside></template>
