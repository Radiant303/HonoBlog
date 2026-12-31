<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
import AdminSkeleton from "../../components/admin/AdminSkeleton.vue";
import TableFilters from '../../components/admin/TableFilters.vue';
import { computed, ref } from 'vue';
import { useReview } from '../../composables/useReview';
import type { ManagedComment } from '../../common/comments';
import CommentDetail from '../../components/admin/CommentDetail.vue';
import ReplyTarget from '../../components/admin/ReplyTarget.vue';
import IpAddress from '../../components/admin/IpAddress.vue';
import TableActionIcon from '../../components/admin/TableActionIcon.vue';
import TableFooter from '../../components/admin/TableFooter.vue';
import { formatAdminDate } from '../../utils/format';
import { commentSummary } from '../../utils/commentMarkdown';
import AdminSelect from '../../components/admin/AdminSelect.vue';
import TimeRange from '../../components/admin/TimeRange.vue';
import RowMenu from '../../components/admin/RowMenu.vue';
import ConfirmDialog from '../../components/admin/ConfirmDialog.vue';
import UserAvatar from '../../components/shared/UserAvatar.vue';
const { filters, result, selected, detail, deleting, busy, loading, initialLoading, refreshing, firstResult,
  error, copy, review, search, paging, paginate, retry } = useReview();
const labels = { author:t.value.commenter,content:t.value.content,ip:t.value.ip,article:t.value.parentPost,status:t.value.status,time:t.value.submittedAt };
const show = ref({author:true,content:true,ip:true,article:true,status:true,time:true});
const statuses = { pending:t.value.pending, approved:t.value.approvedStatus, spam:t.value.spam };
const rows = computed(() => result.items.filter(row => selected.value.includes(row.id)));

function openDetail(row: ManagedComment, event: MouseEvent) {
  if (loading.value) return;
  const cell = event.currentTarget as HTMLTableCellElement;
  const selection = window.getSelection();
  if (event.detail && selection && !selection.isCollapsed && selection.containsNode(cell, true)) return;
  if (event.target === cell) cell.querySelector('button')?.focus({ preventScroll: true });
  detail.value = row;
}
</script>
<template>
  <div class="table-page comment-page" :class="{ paging }">
    <div class="admin-page-head"><h1>{{ t.comments }}</h1></div>
    <div class="admin-content"><section class="admin-card">
      <TableFilters v-model:columns="show" :label="t.commentFilters" :labels="labels" :loading="loading" @search="search">
        <TimeRange v-model:from="filters.from" v-model:to="filters.to" />
        <input class="form-control" v-model="filters.author" :aria-label="t.searchAuthor" :placeholder="t.authorPlaceholder" maxlength="200">
        <input class="form-control" v-model="filters.content" :aria-label="t.searchComment" :placeholder="t.commentPlaceholder" maxlength="200">
        <input class="form-control" v-model="filters.article" :aria-label="t.searchPosts" :placeholder="t.postPlaceholder" maxlength="200">
        <AdminSelect id="filter-status" v-model="filters.status" faceted :label="t.commentStatus" :search-label="t.searchStatus" :options="statuses"/>
      </TableFilters>
      <div v-if="selected.length" class="bulk-bar show" role="toolbar" :aria-label="t.bulk" :inert="refreshing">
        <button class="bulk-clear" :aria-label="t.deselect" @click="selected=[]"><i class="iconfont icon-close"/></button>
        <span class="bulk-separator"/><span class="bulk-summary"><strong class="bulk-count">{{selected.length}}</strong>{{ t.commentsSelected(selected.length) }}</span>
        <span class="bulk-separator"/><button class="bulk-action danger" :aria-label="t.deleteComments" :disabled="loading || busy" @click="deleting=rows"><TableActionIcon name="delete" stroke-width="1.8" /></button>
      </div>
      <p v-if="error" class="admin-error" role="alert">{{error}} <button @click="retry">{{ t.reload }}</button></p>
      <span v-if="refreshing" class="sr-only" role="status">{{ t.updatingComments }}</span>
      <div class="table-wrap" :class="{ refreshing }" :aria-busy="loading">
        <table class="admin-table review-table" :inert="refreshing">
          <thead><tr>
          <th class="check-cell" style="--column-width:44px"><input type="checkbox" :aria-label="t.selectAll" :disabled="loading" :checked="!!rows.length && rows.length===result.items.length" :indeterminate="!!rows.length && rows.length<result.items.length" @change="selected=rows.length===result.items.length?[]:result.items.map(r=>r.id)"></th>
          <template v-for="(label,key) in labels" :key="key"><th v-if="show[key]" :class="key">{{label}}</th></template><th class="actions-column">{{ t.actions }}</th>
        </tr></thead>
        <AdminSkeleton v-if="initialLoading" kind="table" :label="t.loadingComments" :columns="show" :page-size="result.pageSize" />
        <tbody v-else :class="{ 'enter-rows': firstResult }">
          <tr v-for="(row,index) in result.items" :style="{ '--item': index }" :key="row.id" :class="{selected:selected.includes(row.id)}">
            <td class="check-cell"><input type="checkbox" v-model="selected" :disabled="loading" :value="row.id" :aria-label="t.selectComment(row.author)"></td>
            <td v-if="show.author" class="review-author-cell"><div class="comment-author"><UserAvatar class="comment-avatar" :src="row.avatar" /><div><strong>{{row.author}}</strong><span v-if="row.login">@{{row.login}}</span></div></div></td>
            <td v-if="show.content" class="review-message" @click="openDetail(row, $event)">
              <button type="button" class="comment-content" aria-haspopup="dialog">
                <ReplyTarget v-if="row.parentId" :comment="row" compact />
                <span class="comment-summary">{{ commentSummary(row.content) }}</span>
              </button>
            </td>
            <IpAddress v-if="show.ip" :ip="row.ip" />
            <td v-if="show.article" class="review-article text-secondary" :title="row.article">{{row.article}}</td>
            <td v-if="show.status"><span class="badge" :class="{'badge-success':row.status==='approved','badge-warning':row.status==='pending','badge-danger':row.status==='spam'}">{{statuses[row.status]}}</span></td>
            <td v-if="show.time" class="text-secondary">{{formatAdminDate(row.createdAt)}}</td>
            <td class="review-actions"><div class="table-actions">
              <a class="icon-button" :href="row.path+'#comments'" target="_blank" rel="noopener noreferrer" :aria-label="t.viewPost"><TableActionIcon name="view" /></a>
              <button class="icon-button" :class="row.status==='approved'?'spam':'approved'" :disabled="busy || loading" :aria-label="row.status==='approved'?t.block:t.approve" @click="review([row],row.status==='approved'?'spam':'approved')"><TableActionIcon :name="row.status==='approved'?'spam':'approved'" /></button>
              <RowMenu :label="t.comment" :disabled="loading" @copy="copy(row)" @delete="deleting=[row]" />
            </div></td>
          </tr>
        </tbody></table>
        <p class="table-empty" v-if="!initialLoading && !result.items.length && !error">{{ t.noComments }}</p>
      </div>
    </section></div>
    <TableFooter :page="result.page" :total="result.total" :page-size="result.pageSize" :loading="initialLoading" :inert="refreshing && !paging"
      @change="paginate" />
    <CommentDetail v-if="detail" :comment="detail" :status-label="statuses[detail.status]"
      :busy="busy" @copy="copy" @close="detail=undefined" />
    <ConfirmDialog v-if="deleting.length" :title="t.deleteCommentCount(deleting.length)" :text="t.deleteWarning" :busy="busy" @confirm="review(deleting,'deleted')" @cancel="deleting=[]" />
  </div>
</template>
<style scoped>
.comment-author > div { min-width: 0; }
.review-message { cursor: pointer; }
.comment-content { display: block; text-align: left; width: 100%; }
.comment-summary { overflow-wrap: anywhere; user-select: text; }
.review-table .approved { color: rgb(var(--color-success)); }
.review-table .spam { color: rgb(var(--color-warning)); }
.review-table th.author { --column-width: 190px; }
.review-table th.content { min-width: 144px; }
.review-table th.article { --column-width: 160px; }
.review-table th.status { --column-width: 86px; }
.review-table th.time { --column-width: 154px; }
@media (max-width: 640px) {
  .comment-summary { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
}
@media (width > 640px) {
  .comment-summary, .comment-author strong, .comment-author span {
    display: block;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .comment-content { max-width: 380px; }
}
</style>
