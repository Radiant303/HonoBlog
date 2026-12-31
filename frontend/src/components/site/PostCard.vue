<script setup lang="ts">
import { useMessages } from "../../common/i18n";
import type { Post } from "../../common/types";
import { formatPostDate } from "../../utils/format";

const t = useMessages();
defineProps<{ post: Post }>();
</script>

<template>
  <li>
    <a class="post-card" :href="post.url">
      <span class="post-card-bg" aria-hidden="true"></span>
      <h2>{{ post.title }}<i v-if="post.sticky > 0" class="pin iconfont icon-pushpin" :title="t.pinned" :aria-label="t.pinned"></i></h2>
      <div v-if="post.summary || post.cover" class="post-summary"><img v-if="post.cover" :src="post.cover" :alt="post.title" loading="lazy"><p v-if="post.summary">{{ post.summary }}</p></div>
      <div class="post-card-bottom">
        <div class="post-meta">
          <div><i class="iconfont icon-calendar" aria-hidden="true"></i><time :datetime="post.date">{{ formatPostDate(post.date, t.locale) }}</time><span v-if="post.lastMod" class="edited">{{ t.edited }}</span></div>
          <div><i class="iconfont icon-file-list" aria-hidden="true"></i><span>{{ t.wordCount(post.wordCount) }}</span></div>
          <div><i class="iconfont icon-timer" aria-hidden="true"></i><span>{{ post.readingMinutes }} {{ t.minutes }}</span></div>
        </div>
        <span class="read-more"><span>{{ t.readMore }}</span><svg width="36" height="12" viewBox="0 0 36 12" fill="none" stroke="currentColor" aria-hidden="true"><path d="M0.75 6H11.25 M6 0.75L11.25 6L6 11.25" stroke-linecap="round" stroke-linejoin="round"/><path d="M15 10L19.5 5.5L15 1" stroke-linecap="round" stroke-linejoin="round" class="arrow-1"/><path d="M23 10L27.5 5.5L23 1" stroke-opacity=".66" stroke-linecap="round" stroke-linejoin="round" class="arrow-2"/><path d="M31 10L35.5 5.5L31 1" stroke-opacity=".35" stroke-linecap="round" stroke-linejoin="round" class="arrow-3"/></svg></span>
      </div>
    </a>
  </li>
</template>
