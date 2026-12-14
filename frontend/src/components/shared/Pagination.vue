<script setup lang="ts">
import { computed } from "vue";
import { pagePath } from "../../utils/format";
const props = defineProps<{ current: number; total: number }>();
const pages = computed(() => { const result: (number | string)[] = []; for (let page = 1; page <= props.total; page++) if (page === 1 || page === props.total || Math.abs(page - props.current) <= 1) result.push(page); else if (result.at(-1) !== "…") result.push("…"); return result; });
</script>
<template><nav v-if="total > 1" class="pagination" aria-label="文章分页"><a v-if="current > 1" class="page-arrow" :href="pagePath(current - 1)" aria-label="上一页">←</a><template v-for="(page, index) in pages" :key="index"><span v-if="page === '…'" class="page-ellipsis">…</span><a v-else :href="pagePath(page as number)" :aria-current="page === current ? 'page' : undefined" :aria-label="`第 ${page} 页`">{{ page }}</a></template><a v-if="current < total" class="page-arrow" :href="pagePath(current + 1)" aria-label="下一页">→</a></nav></template>
