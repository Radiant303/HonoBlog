<script setup lang="ts">
import { useMessages } from "../../common/i18n";
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { SITE_STATE_KEY } from "../../common/types";
import PageHeader from "../../components/shared/PageHeader.vue";
import PostTimeline from "../../components/site/PostTimeline.vue";
import EmptyState from "../../components/shared/EmptyState.vue";
import { dateProgress } from "../../utils/format";

const t = useMessages();
const state = inject(SITE_STATE_KEY)!;
const page = computed(() => state.page.kind === "archives" ? state.page : null);
const now = ref(new Date());
const progress = computed(() => dateProgress(now.value, t.value.locale));
const displayed = ref({ day: 0, year: 0, dayPercent: 0 });
let timer: ReturnType<typeof setInterval> | undefined, frame = 0;
function animate() {
  cancelAnimationFrame(frame);
  const from = { ...displayed.value }, start = performance.now();
  const target = { day: progress.value.dayOfYear, year: Number.parseFloat(progress.value.yearProgress), dayPercent: progress.value.dayProgress };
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
  <div v-if="page" class="standard-page"><PageHeader :title="t.archives" :description="t.archiveCount(page.posts.length)" rule /><div class="time-progress"><p>{{ t.currentYear }} <span>{{ progress.year }}</span> {{ t.dayOfYear }} <span>{{ displayed.day }}</span> {{ t.daySuffix }}</p><p>{{ t.yearProgress }} <span>{{ displayed.year.toFixed(5) }}</span>%</p><p>{{ t.dayProgress }} <span>{{ displayed.dayPercent.toFixed(5) }}</span>%</p></div><div class="archive-spacer"></div><PostTimeline :posts="page.posts" /><EmptyState v-if="page.posts.length === 0" :message="t.emptyArchive" /></div>
</template>
