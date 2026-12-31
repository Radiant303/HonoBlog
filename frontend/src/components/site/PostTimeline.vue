<script setup lang="ts">
import { useMessages } from "../../common/i18n";
import { computed } from "vue";
import type { Post } from "../../common/types";
import { shortDate } from "../../utils/format";
import { beijingDateTime } from "../../utils/siteTime";

const t = useMessages();
const props = defineProps<{ posts: Post[] }>();
const years = computed(() => {
  const groups = new Map<string, Post[]>();
  for (const post of props.posts) {
    const year = beijingDateTime(post.date).slice(0, 4);
    if (!groups.has(year)) groups.set(year, []);
    groups.get(year)!.push(post);
  }
  return [...groups];
});
</script>

<template>
  <section class="timeline" :aria-label="t.byYear">
    <div v-for="[year, items] in years" :key="year" class="timeline-year">
      <h3>{{ year }}</h3>
      <ul class="timeline-list"><li v-for="post in items" :key="post.slug"><time class="timeline-date" :datetime="post.date">{{ shortDate(post.date) }}</time><a :href="post.url">{{ post.title }}</a><i v-if="post.sticky > 0" class="iconfont icon-pushpin" :title="t.pinned" :aria-label="t.pinned"></i></li></ul>
    </div>
  </section>
</template>
