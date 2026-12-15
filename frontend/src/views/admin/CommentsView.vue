<script setup lang="ts">
import AdminSkeleton from "../../components/admin/AdminSkeleton.vue";
import { computed, reactive, ref } from 'vue';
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
  error, copy, review, search, load, retry } = useReview();
const view = ref(false), labels = { author:'评论者',content:'评论内容',ip:'IP 地址',article:'所属文章',status:'状态',time:'提交时间' };
const show = reactive({author:true,content:true,ip:true,article:true,status:true,time:true});
const statuses = { pending:'待审核', approved:'已通过', spam:'已屏蔽' };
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
  <div class="table-page comment-page">
    <div class="admin-page-head"><h1>评论管理</h1></div>
    <div class="admin-content"><section class="admin-card">
      <form class="toolbar filter-toolbar" role="search" aria-label="评论筛选" @submit.prevent="search()">
        <div class="filter-main-grid">
          <TimeRange v-model:from="filters.from" v-model:to="filters.to" />
          <input class="form-control" v-model="filters.author" aria-label="搜索评论者" placeholder="搜索评论者…" maxlength="200">
          <input class="form-control" v-model="filters.content" aria-label="搜索评论内容" placeholder="搜索评论内容…" maxlength="200">
          <input class="form-control" v-model="filters.article" aria-label="搜索文章" placeholder="搜索文章…" maxlength="200">
          <AdminSelect id="filter-status" v-model="filters.status" faceted label="评论状态" search-label="搜索评论状态" :options="statuses"/>
        </div>
        <div class="filter-footer"><button class="btn" data-reset-filters type="button" @click="search(true)">重置</button><button class="btn btn-primary" data-apply-filters>搜索</button>
          <div class="view-options" @keydown.esc="view=false" @focusout="e=>{if(!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) view=false}"><button class="btn" data-view-options type="button" :aria-expanded="view" @click="view=!view">查看</button>
            <div v-if="view" class="popover-menu view-menu open"><div class="popover-menu-label">显示列</div><label @mousedown.prevent v-for="(label,key) in labels" :key="key"><input type="checkbox" v-model="show[key]">{{label}}</label></div>
          </div>
        </div>
      </form>
      <div v-if="selected.length" class="bulk-bar show" role="toolbar" aria-label="批量操作" :inert="refreshing">
        <button class="bulk-clear" aria-label="取消选择" @click="selected=[]"><i class="iconfont icon-close"/></button>
        <span class="bulk-separator"/><span class="bulk-summary"><strong class="bulk-count">{{selected.length}}</strong>条评论已选择</span>
        <span class="bulk-separator"/><button class="bulk-action danger" aria-label="删除所选评论" :disabled="loading || busy" @click="deleting=rows"><TableActionIcon name="delete" stroke-width="1.8" /></button>
      </div>
      <p v-if="error" class="admin-error" role="alert">{{error}} <button @click="retry">重新加载</button></p>
      <span v-if="refreshing" class="sr-only" role="status">正在更新评论…</span>
      <div class="table-wrap" :class="{ refreshing }" :aria-busy="loading">
        <table class="admin-table review-table" :inert="refreshing">
          <colgroup>
            <col style="width:44px">
            <col v-if="show.author" style="width:190px">
            <col v-if="show.content">
            <col v-if="show.ip" class="ip-column">
            <col v-if="show.article" style="width:160px">
            <col v-if="show.status" style="width:86px">
            <col v-if="show.time" style="width:154px">
            <col style="width:144px">
          </colgroup>
          <thead><tr>
          <th class="check-cell"><input type="checkbox" aria-label="全选" :disabled="loading" :checked="!!rows.length && rows.length===result.items.length" :indeterminate="!!rows.length && rows.length<result.items.length" @change="selected=rows.length===result.items.length?[]:result.items.map(r=>r.id)"></th>
          <template v-for="(label,key) in labels" :key="key"><th v-if="show[key]" :class="key">{{label}}</th></template><th class="table-actions-head">操作</th>
        </tr></thead>
        <AdminSkeleton v-if="initialLoading" kind="table" label="正在加载评论…" :columns="2 + Object.values(show).filter(Boolean).length" />
        <tbody v-else :class="{ 'enter-rows': firstResult }">
          <tr v-for="(row,index) in result.items" :style="{ '--item': index }" :key="row.id" :class="{selected:selected.includes(row.id)}">
            <td class="check-cell"><input type="checkbox" v-model="selected" :disabled="loading" :value="row.id" :aria-label="`选择 ${row.author} 的评论`"></td>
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
              <a class="icon-button" :href="row.path+'#comments'" target="_blank" rel="noopener noreferrer" aria-label="查看文章"><TableActionIcon name="view" /></a>
              <button class="icon-button" :class="row.status==='approved'?'spam':'approved'" :disabled="busy || loading" :aria-label="row.status==='approved'?'屏蔽评论':'通过评论'" @click="review([row],row.status==='approved'?'spam':'approved')"><TableActionIcon :name="row.status==='approved'?'spam':'approved'" /></button>
              <RowMenu label="评论" :disabled="loading" @copy="copy(row)" @delete="deleting=[row]" />
            </div></td>
          </tr>
        </tbody></table>
        <p class="table-empty" v-if="!initialLoading && !result.items.length && !error">没有找到符合筛选条件的评论。</p>
      </div>
    </section></div>
    <TableFooter :page="result.page" :total="result.total" :page-size="result.pageSize" :loading="initialLoading" :inert="refreshing"
      :sizes="[10,20,30,40,50,100]" @change="load" />
    <CommentDetail v-if="detail" :comment="detail" :status-label="statuses[detail.status]"
      :busy="busy" @copy="copy" @close="detail=undefined" />
    <ConfirmDialog v-if="deleting.length" :title="`删除 ${deleting.length} 条评论？`" text="评论及其回复将在公开页面隐藏。" :busy="busy" @confirm="review(deleting,'deleted')" @cancel="deleting=[]" />
  </div>
</template>
<style scoped>
.comment-author > div { min-width: 0; }
.review-message { cursor: pointer; }
.comment-content { display: block; text-align: left; width: 100%; }
.comment-summary { overflow-wrap: anywhere; user-select: text; }
.review-table .approved { color: rgb(var(--color-success)); }
.review-table .spam { color: rgb(var(--color-warning)); }
@media (max-width: 639px) {
  .comment-summary { display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
}
@media (min-width: 640px) {
  .comment-summary, .comment-author strong, .comment-author span {
    display: block;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .comment-content { max-width: 380px; }
}
</style>
