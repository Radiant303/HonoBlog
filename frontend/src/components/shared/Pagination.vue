<script setup lang="ts">
import { useMessages } from "../../common/i18n";
import { computed } from "vue";
import { pagePath } from "../../utils/format";

const t = useMessages();
const props = defineProps<{ current: number; total: number }>();
const pages = computed(() => { const result: (number | string)[] = []; for (let page = 1; page <= props.total; page++) if (page === 1 || page === props.total || Math.abs(page - props.current) <= 1) result.push(page); else if (result.at(-1) !== "…") result.push("…"); return result; });
</script>
<template><nav v-if="total > 1" class="pagination" :aria-label="t.pagination"><a v-if="current > 1" class="page-arrow" :href="pagePath(current - 1)" :aria-label="t.previousPage">←</a><template v-for="(page, index) in pages" :key="index"><span v-if="page === '…'" class="page-ellipsis">…</span><a v-else :href="pagePath(page as number)" :aria-current="page === current ? 'page' : undefined" :aria-label="t.page(page)">{{ page }}</a></template><a v-if="current < total" class="page-arrow" :href="pagePath(current + 1)" :aria-label="t.nextPage">→</a></nav></template>
