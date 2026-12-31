<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
import type { ManagedComment } from '../../common/comments';

defineProps<{ comment: ManagedComment; compact?: boolean }>();
</script>

<template>
  <span class="reply-target" :class="{ compact }">
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor"
         stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="m9 5-6 6 6 6M3 11h11a7 7 0 0 1 7 7v1" />
    </svg>
    <span v-if="comment.parentAuthor" class="target-name" :title="comment.parentAuthor">{{ t.replyTo }}{{ comment.parentAuthor }}</span>
    <span v-else-if="comment.parentAuthor === null">{{ t.deletedReply }}</span>
    <span v-else>{{ t.replyNumber }}{{ comment.parentId }}</span>
    <span v-if="comment.parentStatus === 'spam'" class="blocked">{{ t.blockedParent }}</span>
  </span>
</template>

<style scoped>
.reply-target {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  line-height: 18px;
  font-weight: 500;
  color: color-mix(in srgb, rgb(var(--color-nav-active)) 80%, rgb(var(--color-text-primary)));
}
.reply-target svg, .blocked { flex: none; }
.blocked { font-weight: 400; color: rgb(var(--color-text-secondary)); }
.compact .target-name { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
</style>
