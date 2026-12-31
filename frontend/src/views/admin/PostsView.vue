<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
import { ref } from 'vue';
import { RouterLink } from 'vue-router';
import { useAdminPosts } from '../../composables/useAdminPosts';
import TableFilters from '../../components/admin/TableFilters.vue';
import TableContent from '../../components/admin/TableContent.vue';
import TableActionIcon from '../../components/admin/TableActionIcon.vue';
import TableFooter from '../../components/admin/TableFooter.vue';
import IpAddress from '../../components/admin/IpAddress.vue';
import { formatAdminDate } from '../../utils/format';
import AdminSelect from '../../components/admin/AdminSelect.vue';
import RowMenu from '../../components/admin/RowMenu.vue';
import TimeRange from '../../components/admin/TimeRange.vue';
import ConfirmDialog from '../../components/admin/ConfirmDialog.vue';
import AdminModal from '../../components/admin/AdminModal.vue';

const props = defineProps<{ trash?: boolean }>();
const { filters, result, loading, initialLoading, refreshing, firstResult, error, search, paging, paginate, retry,
  action, actionError, openAction, confirmAction,
  categories, selected, selectedPosts, allSelected, toggleAll, toggle, deleting, busy, copy, confirmDelete } = useAdminPosts(props.trash);
const columns = ref({ category: true, tags: true, status: true, words: true, ip: true, updated: true });
</script>
<template>
  <div class="table-page article-page" :class="{ paging }">
    <div class="admin-page-head">
      <h1>{{trash?t.postTrash:t.posts}}</h1>
      <div v-if="!trash" class="admin-page-actions">
        <RouterLink class="btn btn-primary" to="/admin/posts/new"><i class="iconfont icon-pen" />{{ t.newPost }}</RouterLink>
      </div>
    </div>
    <div class="admin-content"><section class="admin-card">
      <TableFilters v-model:columns="columns" :inline-more="!trash" :label="trash ? t.trashFilters : t.postFilters"
        :labels="{ category: t.category, tags: t.tags, status: trash ? t.beforeStatus : t.status, words: t.words, ip: t.ip, updated: trash ? t.deletedAt : t.updated }"
        :loading="loading" @search="search">
        <TimeRange v-model:from="filters.from" v-model:to="filters.to" :label="trash ? t.deletedAt : undefined" />
        <label class="search-box grow"><span class="sr-only">{{ t.searchTitle }}</span><input v-model="filters.title" class="form-control" maxlength="200" :placeholder="t.titlePlaceholder"></label>
        <AdminSelect id="filter-status" v-model="filters.status" faceted :label="t.publicationStatus" :search-label="t.searchPublication" :options="{published:t.published,draft:t.draft}"/>
        <AdminSelect id="filter-category" v-model="filters.category" :label="t.category" :search-label="t.searchCategories" :options="{'':t.allCategories,...Object.fromEntries(categories.map(c=>[c.name,c.name]))}"/>
        <template #more>
          <label class="search-box grow"><span class="sr-only">{{ t.searchBody }}</span><input v-model="filters.content" class="form-control" maxlength="200" :placeholder="t.bodyPlaceholder"></label>
          <label class="search-box grow"><span class="sr-only">{{ t.searchTags }}</span><input v-model="filters.tags" class="form-control" maxlength="200" :placeholder="t.tagsPlaceholder"></label>
        </template>
      </TableFilters>
      <div v-if="selected.size" class="bulk-bar show" role="toolbar" :aria-label="t.bulk" :inert="refreshing">
        <button class="bulk-clear" type="button" :aria-label="t.deselect" @click="selected = new Set()"><i class="iconfont icon-close" /></button>
        <span class="bulk-separator" /><span class="bulk-summary"><strong class="bulk-count">{{ selected.size }}</strong><span>{{ t.postsSelected(selected.size) }}</span></span>
        <span class="bulk-separator" /><button class="bulk-action danger" type="button" :aria-label="t.deletePosts" :disabled="loading || busy" @click="deleting = selectedPosts"><TableActionIcon name="delete" stroke-width="1.8" /></button>
      </div>
      <TableContent :label="trash ? t.postTrash : t.post" :columns="{ title: true, ...columns }"
        :selectable="!trash" :action-count="trash ? 2 : 3" :page-size="result.pageSize"
        :loading="loading" :initial-loading="initialLoading" :first-result="firstResult"
        :empty="!result.items.length" :error="error" @retry="retry">
        <template #head>
          <thead><tr>
            <th v-if="!trash" class="check-cell" style="--column-width:48px"><input type="checkbox" :aria-label="t.selectPage" :disabled="loading" :checked="allSelected" :indeterminate="selectedPosts.length>0 && !allSelected" @change="toggleAll"></th>
            <th style="min-width:156px">{{ t.post }}</th>
            <th v-if="columns.category" style="--column-width:90px">{{ t.category }}</th>
            <th v-if="columns.tags" style="--column-width:clamp(108px, 100vw - 1280px, 180px)">{{ t.tags }}</th>
            <th v-if="columns.status" style="--column-width:90px">{{trash?t.prior:t.status}}</th>
            <th v-if="columns.words" style="--column-width:80px">{{ t.words }}</th>
            <th v-if="columns.ip" class="ip" :title="t.ipHint">{{ t.ip }}</th>
            <th v-if="columns.updated" style="--column-width:170px">{{trash?t.deletedAt:t.updated}}</th>
            <th class="actions-column" :style="trash ? { '--column-width':'96px' } : undefined">{{ t.actions }}</th>
          </tr></thead>
        </template>
          <tr v-for="(post,index) in result.items" :style="{ '--item': index }" :key="post.id" :class="{ selected: selected.has(post.id) }">
            <td v-if="!trash" class="check-cell"><input type="checkbox" :aria-label="t.selectPost(post.title)" :checked="selected.has(post.id)" :disabled="loading" @change="toggle(post.id)"></td>
            <td class="article-title"><span v-if="trash" class="table-title">{{post.title}}</span><RouterLink v-else class="table-title" :title="post.title" :to="`/admin/posts/${post.id}/edit`">{{ post.title }}<i v-if="post.sticky" class="iconfont icon-pushpin sticky-mark" /></RouterLink><div class="table-subtitle" :title="'/posts/'+post.slug">/posts/{{ post.slug }}</div></td>
            <td v-if="columns.category" class="article-category" :data-label="t.category"><div class="tag-chips"><span v-for="item in post.categories" :key="item.id" class="tag-chip">{{ item.name }}</span><span v-if="!post.categories.length">—</span></div></td>
            <td v-if="columns.tags" class="article-tags" :data-label="t.tags"><div class="tag-chips"><span v-for="item in post.tags" :key="item.id" class="tag-chip">{{ item.name }}</span><span v-if="!post.tags.length">—</span></div></td>
            <td v-if="columns.status" class="article-status"><span class="badge" :class="post.status === 'published' ? 'badge-success' : 'badge-warning'">{{ post.status === 'published' ? t.published : t.draft }}</span></td>
            <td v-if="columns.words" class="article-words text-secondary" :title="t.wordCount(post.wordCount)">{{ t.wordCount(post.wordCount) }}</td>
            <IpAddress v-if="columns.ip" :ip="post.ip" />
            <td v-if="columns.updated" class="article-updated text-secondary">{{ formatAdminDate(post.deletedAt ?? post.updatedAt) }}</td>
            <td v-if="trash" class="article-actions trash-cell"><div class="table-actions trash-actions">
              <button type="button" class="icon-button" :aria-label="t.restore" :disabled="loading || busy" @click="openAction(post,'restore')"><TableActionIcon name="restore" /></button>
              <button type="button" class="icon-button danger" :aria-label="t.purge" :disabled="loading || busy" @click="openAction(post,'purge')"><TableActionIcon name="delete" /></button>
            </div></td>
            <td v-else class="article-actions"><div class="table-actions">
              <a v-if="post.status === 'published'" class="icon-button" :href="`/posts/${encodeURIComponent(post.slug)}`" target="_blank" rel="noopener" :aria-label="t.viewPost"><TableActionIcon name="view" /></a>
              <RouterLink class="icon-button" :to="`/admin/posts/${post.id}/edit`" :aria-label="t.editPost"><TableActionIcon name="edit" /></RouterLink>
              <RowMenu :label="t.post" copy-label=" Markdown" :disabled="loading" @copy="copy(post)" @delete="deleting=[post]"/>
            </div></td>
          </tr>
      </TableContent>
    </section></div>
    <TableFooter :page="result.page" :total="result.total" :page-size="result.pageSize" :loading="initialLoading" :inert="refreshing && !paging"
      @change="paginate" />
    <ConfirmDialog v-if="deleting.length" :title="t.moveToTrash" :text="t.moveWarning(deleting.length)" :busy="busy" @cancel="deleting = []" @confirm="confirmDelete" />
    <AdminModal v-if="action" :title="action.kind==='restore'?t.restoreDraft:t.purgePost" :alert="action.kind==='purge'" :busy="busy" @close="action=undefined">
      <template v-if="action.kind==='restore'">
        <p>{{ t.restoreWarning(action.post.title) }}</p>
        <label class="form-group"><span class="form-label">{{ t.slugLabel }}</span>
          <input v-model.trim="action.slug" class="form-control" maxlength="128" :disabled="busy">
        </label>
      </template>
      <p v-else>{{ t.purgeWarning(action.post.title) }}</p>
      <p v-if="actionError" class="admin-error" role="alert">{{actionError}}</p>
      <template #footer>
        <button autofocus class="btn" type="button" :disabled="busy" @click="action=undefined">{{ t.cancel }}</button>
        <button class="btn" :class="action.kind==='purge'?'btn-danger':'btn-primary'" type="button" :disabled="busy || !action.slug" @click="confirmAction">
          {{action.kind==='purge'?t.confirmPurge:t.confirmRestore}}
        </button>
      </template>
    </AdminModal>
  </div>
</template>
<style scoped>
.article-page .admin-table td.trash-cell { overflow: visible; }
.article-page .article-actions .trash-actions { justify-content: flex-start; gap: 8px; }
.trash-actions .icon-button { position: relative; }
.trash-actions .icon-button:first-child { color: rgb(var(--color-accent)); }
.trash-actions .icon-button:is(:hover,:focus-visible)::after {
  content: attr(aria-label); position: absolute; z-index: 3; right: 0; bottom: calc(100% + 3px);
  white-space: nowrap; border-radius: var(--admin-radius-md); padding: 4px 8px; font-size: 12px;
  color: rgb(var(--color-bg-primary)); background: rgb(var(--color-text-primary)); pointer-events: none;
}
@media (max-width: 640px) {
  .trash-actions .icon-button:is(:hover,:focus-visible)::after { right: auto; left: 0; }
}
p + .form-group { margin-top:16px; }
</style>
