<script setup lang="ts">
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { SITE_STATE_KEY } from "../../common/types";
import PageHeader from "../../components/shared/PageHeader.vue";
import PostTimeline from "../../components/site/PostTimeline.vue";
import EmptyState from "../../components/shared/EmptyState.vue";
import { dateProgress } from "../../utils/format";
const state = inject(SITE_STATE_KEY)!;
const page = computed(() => state.page.kind === "archives" ? state.page : null);
const now = ref(new Date());
const progress = computed(() => dateProgress(now.value));
const todayProgress = computed(() => {
  const start = new Date(now.value.getFullYear(), now.value.getMonth(), now.value.getDate()).getTime();
  return (now.value.getTime() - start) / 86400000 * 100;
});
const displayed = ref({ day: 0, year: 0, dayPercent: 0 });
let timer: ReturnType<typeof setInterval> | undefined, frame = 0;
function animate() {
  cancelAnimationFrame(frame);
  const from = { ...displayed.value }, start = performance.now();
  const target = { day: progress.value.dayOfYear, year: Number.parseFloat(progress.value.yearProgress), dayPercent: todayProgress.value };
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || state.settings.reduceMotion) {
    displayed.value = target;
    return;
  }
  function update(time: number) {
    const ratio = Math.min(1, (time - start) / 1000);
    displayed.value = { day: Math.round(from.day + (target.day - from.day) * ratio), year: from.year + (target.year - from.year) * ratio, dayPercent: from.dayPercent + (target.dayPercent - from.dayPercent) * ratio };
    if (ratio < 1) frame = requestAnimationFrame(update);
  }
  frame = requestAnimationFrame(update);
}
watch(now, animate);
onMounted(() => { animate(); timer = setInterval(() => { now.value = new Date(); }, 1000); });
onBeforeUnmount(() => { if (timer) clearInterval(timer); cancelAnimationFrame(frame); });
</script>

<template>
  <div v-if="page" class="standard-page"><PageHeader title="归档" :description="`共产出 ${page.posts.length} 篇文章，再接再厉。`" rule /><div class="time-progress"><p>今天是 <span>{{ progress.year }}</span> 年的第 <span>{{ displayed.day }}</span> 天</p><p>今年已过 <span>{{ displayed.year.toFixed(5) }}</span>%</p><p>今天已过 <span>{{ displayed.dayPercent.toFixed(5) }}</span>%</p></div><div class="archive-spacer"></div><PostTimeline :posts="page.posts" /><EmptyState v-if="page.posts.length === 0" message="这里还很安静，等待第一篇文章。" /></div>
</template>
