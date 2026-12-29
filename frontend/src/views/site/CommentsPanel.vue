<script setup lang="ts">
import { computed } from 'vue';
import { useComments } from '../../composables/useComments';
import CommentText from '../../components/shared/CommentText';
import UserAvatar from '../../components/shared/UserAvatar.vue';
import type { Order } from '../../common/comments';
import { formatCommentDate } from '../../utils/format';
import { countCommentWords } from '../../utils/commentMarkdown';
const props = defineProps<{path:string}>();
const { root, input, data, order, draft, preview, reply, submitting, authBusy, listAction, likingIds,
  threads, unavailable, load, login, logout, submit, like, respond } = useComments(props.path);
function keepDraftFocus(event: MouseEvent) {
  if (document.activeElement === input.value) event.preventDefault();
}
const sorts: Record<Order,string> = {asc:'按正序',desc:'按倒序',hot:'按热度'};
const count = computed(() => countCommentWords(draft.value));
</script>
<template>
  <section v-if="!unavailable" id="comments" ref="root" class="comments" :data-comment-path="path" aria-label="评论区">
    <noscript>启用 JavaScript 后可查看和发表本站评论。</noscript>
    <form class="comment-compose" @submit.prevent="submit">
      <div class="comment-panel">
        <div v-if="data?.viewer" class="comment-replying"><UserAvatar :src="data.viewer.avatarUrl" /> <strong>{{ data.viewer.displayName || data.viewer.login }}</strong><button type="button" :disabled="authBusy" :aria-disabled="submitting || undefined" @click="logout">退出登录</button></div>
        <div v-if="reply" class="comment-replying">回复 {{ reply.author }}<button type="button" @click="respond()">取消回复</button></div>
        <textarea ref="input" v-model="draft" maxlength="10000" :readonly="submitting || authBusy" aria-label="评论内容" placeholder="发条友善的评论吧（支持 Markdown 语法）…" @keydown="e => { if (e.key === 'Enter' && !e.isComposing && (e.metaKey || e.ctrlKey)) { e.preventDefault(); submit(); } }" />
        <section v-if="preview" id="comment-preview" class="comment-preview" aria-label="评论预览">
          <hr>
          <h4>预览:</h4>
          <CommentText :text="draft.trim()" />
        </section>
        <div class="comment-toolbar">
          <a class="comment-tool" aria-label="Markdown 语法指南" href="https://docs.github.com/zh/get-started/writing-on-github/getting-started-with-writing-and-formatting-on-github/basic-writing-and-formatting-syntax" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="1.5" y="5" width="21" height="14" rx="2"/><path d="M5 16V9l3.5 4L12 9v7m5-7v6m-2.5-2.5L17 15l2.5-2.5"/></svg></a>
          <button class="comment-tool" type="button" aria-label="预览" :title="preview ? '收起预览' : '预览评论'" :aria-pressed="preview" :aria-expanded="preview" :aria-controls="preview ? 'comment-preview' : undefined" @click="preview = !preview">
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.8"/><path d="m16 16 5 5"/></svg>
          </button>
          <span class="comment-word-count">{{ count }} 字</span>
          <button v-if="!data?.viewer && data?.oauthConfigured !== false" class="comment-button" type="button" aria-label="使用 GitHub 登录" :disabled="!data || authBusy" :aria-disabled="submitting || undefined" @click="login">登录</button>
          <button v-if="data && (data.viewer || !data.requireLogin)" class="comment-button comment-submit" :disabled="submitting" :aria-disabled="authBusy || undefined" :aria-busy="submitting">提交</button>
        </div>
      </div>
      <p role="status" class="comment-notice">{{ (data?.needsSetup && data?.oauthConfigured !== false ? '站点尚未初始化。' : '') }}</p>
    </form>
    <div class="comment-heading">
      <h2>{{ data?.total || '' }} 评论</h2>
      <button v-for="(label,key) in sorts" :key="key" :disabled="listAction === key" :aria-pressed="order === key" @click="load('sort',key)">{{ label }}</button>
    </div>
    <div class="comment-list" :aria-busy="!!listAction">
      <div v-for="group in threads" :key="group[0]!.item.rootId" class="thread">
        <div v-for="{ item, parent } in group" :key="item.id" :class="{ 'comment-replies':item.parentId }">
          <div class="comment-row">
            <UserAvatar class="comment-avatar" :src="item.avatar" />
            <div class="comment-card">
              <div class="comment-byline">
                <strong><a v-if="item.profileUrl" :href="item.profileUrl" target="_blank" rel="noopener noreferrer">{{item.author}}</a><template v-else>{{item.author}}</template></strong>
                <time :datetime="item.createdAt">{{ formatCommentDate(item.createdAt) }}</time>
                <div class="comment-actions">
                  <button type="button" class="comment-action" :aria-pressed="item.liked"
                    :aria-label="`${item.liked?'取消点赞':'点赞'}：${item.author}，${item.likes} 个赞`"
                    :disabled="likingIds.has(item.id)" :aria-disabled="authBusy || undefined" @mousedown.left="keepDraftFocus" @click="like(item.id)">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M12 19S4 14 4 9.5a4.4 4.4 0 0 1 8-2.4 4.4 4.4 0 0 1 8 2.4Q20 14 12 19Z"/></svg>{{item.likes}}
                  </button>
                  <button class="comment-action" :aria-label="`回复 ${item.author}`" @click="respond(item)"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M10 5 3 11l7 6v-4q7 0 11 6Q20 9 10 9Z"/></svg></button>
                </div>
              </div>
              <small v-if="parent">
                <a v-if="parent.profileUrl" :href="parent.profileUrl" target="_blank" rel="noopener noreferrer">@{{ parent.author }}</a>
                <template v-else>@{{ parent.author }}</template>
              </small>
              <CommentText :text="item.content" />
            </div>
          </div>
        </div>
      </div>
    </div>
    <div class="comment-operation">
      <button v-if="data?.hasMore" class="comment-button" :disabled="listAction === 'more'" @click="load('more',order)">加载更多</button>
      <button class="comment-button" :disabled="listAction === 'refresh'" @click="load('refresh')">{{ listAction === 'refresh' ? '刷新中…' : '刷新' }}</button>
    </div>
  </section>
</template>
<style scoped>
.thread + .thread { border-top:1px dashed var(--comment-rule) }
.comment-replies { margin-left:clamp(12px,5vw,64px) }
.comment-replying strong { margin-right:auto; margin-left:8px; overflow-wrap:anywhere }
</style>
