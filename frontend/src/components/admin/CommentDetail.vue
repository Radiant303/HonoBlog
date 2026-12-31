<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
import { ref } from 'vue';
import type { ManagedComment } from '../../common/comments';
import { formatAdminDate, formatCommentDate } from '../../utils/format';
import { commentSummary } from '../../utils/commentMarkdown';
import CommentText from '../shared/CommentText';
import UserAvatar from '../shared/UserAvatar.vue';
import AdminModal from './AdminModal.vue';
import ReplyTarget from './ReplyTarget.vue';
import TableActionIcon from './TableActionIcon.vue';

defineProps<{ comment: ManagedComment; statusLabel: string; busy: boolean }>();
defineEmits<{ close: []; copy: [comment: ManagedComment] }>();
const raw = ref(false);
</script>

<template>
  <AdminModal class="comment-detail" :title="comment.parentId ? t.replyDetails : t.commentDetails" @close="$emit('close')">
    <div class="identity">
      <UserAvatar class="comment-avatar" :src="comment.avatar" />
      <div class="author">
        <div class="name">
          <strong>{{ comment.author }}</strong>
          <span v-if="comment.login && comment.login !== comment.author">@{{ comment.login }}</span>
        </div>
        <time :datetime="comment.createdAt" :title="formatCommentDate(comment.createdAt, t.locale)">{{ formatAdminDate(comment.createdAt) }}</time>
      </div>
      <span class="badge" :class="{ 'badge-success': comment.status === 'approved', 'badge-warning': comment.status === 'pending', 'badge-danger': comment.status === 'spam' }">{{ statusLabel }}</span>
    </div>

    <div v-if="comment.parentId" class="context">
      <ReplyTarget :comment="comment" />
      <p v-if="comment.parentExcerpt">{{ commentSummary(comment.parentExcerpt) }}</p>
    </div>
    <div class="comment-body" role="region" :aria-label="t.commentBody" tabindex="0">
      <pre v-if="raw" class="original">{{ comment.content }}</pre>
      <CommentText v-else :text="comment.content" />
    </div>

    <div class="meta">
      <a :href="comment.path + '#comments'" target="_blank" rel="noopener noreferrer" :title="comment.article">
        <span>{{ comment.article }}</span><TableActionIcon name="view" />
      </a>
      <span class="likes">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
          <path d="M20.5 5.2a5.5 5.5 0 0 0-7.8 0l-.7.7-.7-.7a5.5 5.5 0 0 0-7.8 7.8l8.5 8.3 8.5-8.3a5.5 5.5 0 0 0 0-7.8Z" />
        </svg>{{ t.likes(comment.likes) }}
      </span>
      <button class="toggle-source" type="button" @click="raw = !raw">{{ raw ? t.showPreview : t.showSource }}</button>
      <button class="icon-button" type="button" :aria-label="t.copySource" :title="t.copySource" :disabled="busy" @click="$emit('copy', comment)">
        <TableActionIcon name="copy" />
      </button>
    </div>
  </AdminModal>
</template>

<style scoped>
.comment-detail {
  --comment-soft: color-mix(in srgb, currentColor 4%, rgb(var(--color-bg-popover)));
  --comment-highlight: color-mix(in srgb, rgb(var(--color-nav-active)) 75%, currentColor);
}
.comment-detail :deep(.admin-modal-head) {
  position: sticky;
  top: 0;
  z-index: 1;
  background: rgb(var(--color-bg-popover));
}
.identity, .name, .meta, .meta a, .likes {
  display: flex;
  align-items: center;
}
.identity { gap: 10px; margin-bottom: 16px; align-items: flex-start; }
.identity .comment-avatar { flex: none; width: 38px; height: 38px; object-fit: cover; }
.author { flex: 1; min-width: 0; }
.name { flex-wrap: wrap; gap: 0 6px; }
.name strong { font-size: 15px; font-weight: 600; }
.name span, time, .meta { font-size: 13px; color: rgb(var(--color-text-secondary)); }
time { display: block; margin-top: 2px; font-size: 12px; font-variant-numeric: tabular-nums; }
.identity .badge { margin-top: 9px; padding: 0; }
.comment-body {
  max-height: min(40dvh, 360px);
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: rgb(var(--color-text-secondary) / .45) transparent;
}
.comment-body:focus-visible { outline: 2px solid var(--color-ring); outline-offset: 2px; }
.context {
  padding: 9px 12px;
  margin-bottom: 14px;
  border-radius: 9px;
  background: rgb(var(--color-accent) / .07);
}
.context p {
  margin: 4px 0 0;
  font-size: 13px;
  line-height: 1.6;
  color: rgb(var(--color-text-secondary));
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}
.original {
  margin: 0;
  padding: 12px 14px;
  white-space: pre-wrap;
  background: var(--comment-soft);
  border-radius: 9px;
  font: 13px/1.65 ui-monospace, Consolas, monospace;
}
.meta {
  margin: 16px -6px -6px 0;
  padding-top: 10px;
  border-top: 1px solid var(--color-border-default);
  gap: 12px;
}
.meta a, .likes { gap: 5px; }
.meta a { min-width: 0; }
.meta a span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.meta a svg { width: 13px; height: 13px; }
.likes, .toggle-source { flex: none; white-space: nowrap; line-height: 20px; }
.likes svg { flex: none; }
.toggle-source { margin-left: auto; min-height: 32px; }
.meta a:hover, .toggle-source:hover { color: var(--comment-highlight); }
.meta .icon-button { flex: none; margin-left: -6px; }
@media (max-width: 400px) {
  .meta { gap: 8px; font-size: 12px; }
}
</style>
