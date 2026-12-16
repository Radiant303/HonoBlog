<script setup lang="ts">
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

const { filters, result, loading, initialLoading, refreshing, firstResult, error, search, load, retry,
  trash, switchTrash, action, actionError, openAction, confirmAction,
  categories, selected, selectedPosts, allSelected, toggleAll, toggle, deleting, busy, copy, confirmDelete } = useAdminPosts();
const columns = ref({ category: true, tags: true, status: true, words: true, ip: true, updated: true });
</script>
<template>
  <div class="table-page article-page">
    <div class="admin-page-head">
      <h1>{{trash?'文章回收站':'文章管理'}}</h1>
      <div class="admin-page-actions">
        <button class="btn" type="button" :disabled="loading || busy" @click="switchTrash">{{trash?'返回文章':'回收站'}}</button>
        <RouterLink v-if="!trash" class="btn btn-primary" to="/admin/posts/new"><i class="iconfont icon-pen" />新建文章</RouterLink>
      </div>
    </div>
    <div class="admin-content"><section class="admin-card">
      <TableFilters :key="String(trash)" v-model:columns="columns" :inline-more="!trash" :label="trash ? '回收站筛选' : '文章筛选'"
        :labels="{ category: '分类', tags: '标签', status: trash ? '删除前状态' : '状态', words: '字数', ip: 'IP 地址', updated: trash ? '删除时间' : '最后修改' }"
        :loading="loading" @search="search">
        <TimeRange v-model:from="filters.from" v-model:to="filters.to" :label="trash ? '删除时间' : undefined" />
        <label class="search-box grow"><span class="sr-only">搜索文章标题</span><input v-model="filters.title" class="form-control" maxlength="200" placeholder="搜索文章标题…"></label>
        <AdminSelect id="filter-status" v-model="filters.status" faceted label="发布状态" search-label="搜索发布状态" :options="{published:'已发布',draft:'草稿'}"/>
        <AdminSelect id="filter-category" v-model="filters.category" label="分类" search-label="搜索分类" :options="{'':'全部分类',...Object.fromEntries(categories.map(c=>[c.name,c.name]))}"/>
        <template #more>
          <label class="search-box grow"><span class="sr-only">搜索文章内容</span><input v-model="filters.content" class="form-control" maxlength="200" placeholder="搜索文章内容…"></label>
          <label class="search-box grow"><span class="sr-only">搜索标签</span><input v-model="filters.tags" class="form-control" maxlength="200" placeholder="搜索标签…"></label>
        </template>
      </TableFilters>
      <div v-if="selected.size" class="bulk-bar show" role="toolbar" aria-label="批量操作" :inert="refreshing">
        <button class="bulk-clear" type="button" aria-label="取消选择" @click="selected = new Set()"><i class="iconfont icon-close" /></button>
        <span class="bulk-separator" /><span class="bulk-summary"><strong class="bulk-count">{{ selected.size }}</strong><span>篇文章已选择</span></span>
        <span class="bulk-separator" /><button class="bulk-action danger" type="button" aria-label="删除所选文章" :disabled="loading || busy" @click="deleting = selectedPosts"><TableActionIcon name="delete" stroke-width="1.8" /></button>
      </div>
      <TableContent :label="trash ? '文章回收站' : '文章'" :columns="{ title: true, ...columns }"
        :selectable="!trash" :action-count="trash ? 2 : 3" :page-size="result.pageSize"
        :loading="loading" :initial-loading="initialLoading" :first-result="firstResult"
        :empty="!result.items.length" :error="error" @retry="retry">
        <template #head>
          <colgroup>
            <col v-if="!trash" style="width:48px"><col>
            <col v-if="columns.category" style="width:90px">
            <col v-if="columns.tags" style="width:clamp(108px, 100vw - 1280px, 180px)">
            <col v-if="columns.status" style="width:90px">
            <col v-if="columns.words" style="width:80px">
            <col v-if="columns.ip" class="ip-column">
            <col v-if="columns.updated" style="width:170px">
            <col :style="{width:trash?'96px':'130px'}">
          </colgroup>
          <thead><tr>
            <th v-if="!trash" class="check-cell"><input type="checkbox" aria-label="选择当前页全部文章" :disabled="loading" :checked="allSelected" :indeterminate="selectedPosts.length>0 && !allSelected" @change="toggleAll"></th>
            <th>文章</th><th v-if="columns.category">分类</th><th v-if="columns.tags">标签</th><th v-if="columns.status">{{trash?'删除前':'状态'}}</th><th v-if="columns.words">字数</th><th v-if="columns.ip" title="最近一次保存、发布或撤回时的 IP 地址">IP 地址</th><th v-if="columns.updated">{{trash?'删除时间':'最后修改'}}</th><th :class="{ 'table-actions-head': !trash }">操作</th>
          </tr></thead>
        </template>
          <tr v-for="(post,index) in result.items" :style="{ '--item': index }" :key="post.id" :class="{ selected: selected.has(post.id) }">
            <td v-if="!trash" class="check-cell"><input type="checkbox" :aria-label="`选择 ${post.title}`" :checked="selected.has(post.id)" :disabled="loading" @change="toggle(post.id)"></td>
            <td class="article-title"><span v-if="trash" class="table-title">{{post.title}}</span><RouterLink v-else class="table-title" :title="post.title" :to="`/admin/posts/${post.id}/edit`">{{ post.title }}<i v-if="post.sticky" class="iconfont icon-pushpin sticky-mark" /></RouterLink><div class="table-subtitle" :title="'/posts/'+post.slug">/posts/{{ post.slug }}</div></td>
            <td v-if="columns.category" class="article-category" data-label="分类"><div class="tag-chips"><span v-for="item in post.categories" :key="item.id" class="tag-chip">{{ item.name }}</span><span v-if="!post.categories.length">—</span></div></td>
            <td v-if="columns.tags" class="article-tags" data-label="标签"><div class="tag-chips"><span v-for="item in post.tags" :key="item.id" class="tag-chip">{{ item.name }}</span><span v-if="!post.tags.length">—</span></div></td>
            <td v-if="columns.status" class="article-status"><span class="badge" :class="post.status === 'published' ? 'badge-success' : 'badge-warning'">{{ post.status === 'published' ? '已发布' : '草稿' }}</span></td>
            <td v-if="columns.words" class="article-words text-secondary" :title="post.wordCount+' 字'">{{ post.wordCount }} 字</td>
            <IpAddress v-if="columns.ip" :ip="post.ip" />
            <td v-if="columns.updated" class="article-updated text-secondary">{{ formatAdminDate(post.deletedAt ?? post.updatedAt) }}</td>
            <td v-if="trash" class="article-actions trash-cell"><div class="table-actions trash-actions">
              <button type="button" class="icon-button" aria-label="恢复" :disabled="loading || busy" @click="openAction(post,'restore')"><TableActionIcon name="restore" /></button>
              <button type="button" class="icon-button danger" aria-label="彻底删除" :disabled="loading || busy" @click="openAction(post,'purge')"><TableActionIcon name="delete" /></button>
            </div></td>
            <td v-else class="article-actions"><div class="table-actions">
              <a v-if="post.status === 'published'" class="icon-button" :href="`/posts/${encodeURIComponent(post.slug)}`" target="_blank" rel="noopener" aria-label="查看文章"><TableActionIcon name="view" /></a>
              <RouterLink class="icon-button" :to="`/admin/posts/${post.id}/edit`" aria-label="编辑文章"><TableActionIcon name="edit" /></RouterLink>
              <RowMenu label="文章" copy-label=" Markdown" :disabled="loading" @copy="copy(post)" @delete="deleting=[post]"/>
            </div></td>
          </tr>
      </TableContent>
    </section></div>
    <TableFooter :page="result.page" :total="result.total" :page-size="result.pageSize" :loading="initialLoading" :inert="refreshing"
      :sizes="[10,20,30,50,100]" @change="load" />
    <ConfirmDialog v-if="deleting.length" title="移入回收站" :text="`将把 ${deleting.length} 篇文章移入回收站。原网址可立即复用，评论和点赞随文章保留，恢复后需重新发布。`" :busy="busy" @cancel="deleting = []" @confirm="confirmDelete" />
    <AdminModal v-if="action" :title="action.kind==='restore'?'恢复为草稿':'彻底删除文章'" :alert="action.kind==='purge'" :busy="busy" @close="action=undefined">
      <template v-if="action.kind==='restore'">
        <p>《{{action.post.title}}》将恢复为草稿，重新发布后可公开访问。</p>
        <label class="form-group"><span class="form-label">文章网址（slug）</span>
          <input v-model.trim="action.slug" class="form-control" maxlength="128" :disabled="busy">
        </label>
      </template>
      <p v-else>《{{action.post.title}}》及其所有评论、回复和点赞将被永久删除，此操作无法撤销。</p>
      <p v-if="actionError" class="admin-error" role="alert">{{actionError}}</p>
      <template #footer>
        <button autofocus class="btn" type="button" :disabled="busy" @click="action=undefined">取消</button>
        <button class="btn" :class="action.kind==='purge'?'btn-danger':'btn-primary'" type="button" :disabled="busy || !action.slug" @click="confirmAction">
          {{action.kind==='purge'?'确认彻底删除':'确认恢复'}}
        </button>
      </template>
    </AdminModal>
  </div>
</template>
<style scoped>
.article-page .admin-table td.trash-cell { overflow: visible; }
.article-page .article-actions .trash-actions { justify-content: flex-start; gap: 8px; }
.trash-actions .icon-button { position: relative; }
.trash-actions .icon-button:first-child { margin-left: -6px; color: rgb(var(--color-accent)); }
.trash-actions .icon-button:is(:hover,:focus-visible)::after {
  content: attr(aria-label); position: absolute; z-index: 3; right: 0; bottom: calc(100% + 3px);
  white-space: nowrap; border-radius: var(--admin-radius-md); padding: 4px 8px; font-size: 12px;
  color: rgb(var(--color-bg-primary)); background: rgb(var(--color-text-primary)); pointer-events: none;
}
@media (max-width: 639px) {
  .trash-actions .icon-button:is(:hover,:focus-visible)::after { right: auto; left: 0; }
}
p + .form-group { margin-top:16px; }
</style>
