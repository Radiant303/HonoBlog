<script setup lang="ts">
import { reactive, ref } from 'vue';
import { RouterLink } from 'vue-router';
import { useAdminPosts } from '../../composables/useAdminPosts';
import AdminSkeleton from '../../components/admin/AdminSkeleton.vue';
import TableActionIcon from '../../components/admin/TableActionIcon.vue';
import TableFooter from '../../components/admin/TableFooter.vue';
import IpAddress from '../../components/admin/IpAddress.vue';
import { formatAdminDate } from '../../utils/format';
import AdminSelect from '../../components/admin/AdminSelect.vue';
import RowMenu from '../../components/admin/RowMenu.vue';
import TimeRange from '../../components/admin/TimeRange.vue';
import ConfirmDialog from '../../components/admin/ConfirmDialog.vue';

const { filters, result, loading, initialLoading, refreshing, firstResult, error, search, load, retry,
  categories, selected, selectedPosts, allSelected, toggleAll, toggle, deleting, busy, copy, confirmDelete } = useAdminPosts();
const viewOpen = ref(false);
const columns = reactive({ category: true, tags: true, status: true, words: true, ip: true, updated: true });
</script>
<template>
  <div class="table-page article-page">
    <div class="admin-page-head"><div><h1>文章管理</h1></div><div class="admin-page-actions"><RouterLink class="btn btn-primary" to="/admin/posts/new"><i class="iconfont icon-pen" />新建文章</RouterLink></div></div>
    <div class="admin-content"><section class="admin-card">
      <form class="toolbar filter-toolbar" role="search" aria-label="文章筛选" @submit.prevent="search()">
        <div class="filter-main-grid">
          <TimeRange v-model:from="filters.from" v-model:to="filters.to"/>
          <label class="search-box grow"><span class="sr-only">搜索文章标题</span><input v-model="filters.title" class="form-control" maxlength="200" placeholder="搜索文章标题…"></label>
          <label class="search-box grow"><span class="sr-only">搜索文章内容</span><input v-model="filters.content" class="form-control" maxlength="200" placeholder="搜索文章内容…"></label>
          <label class="search-box grow"><span class="sr-only">搜索标签</span><input v-model="filters.tags" class="form-control" maxlength="200" placeholder="搜索标签…"></label>
          <AdminSelect id="filter-status" v-model="filters.status" faceted label="发布状态" search-label="搜索发布状态" :options="{published:'已发布',draft:'草稿'}"/>
          <AdminSelect id="filter-category" v-model="filters.category" label="分类" search-label="搜索分类" :options="{'':'全部分类',...Object.fromEntries(categories.map(c=>[c.name,c.name]))}"/>
        </div>
        <div class="filter-footer">
          <button class="btn" data-reset-filters type="button" @click="search(true)">重置</button>
          <button class="btn btn-primary" data-apply-filters type="submit">搜索</button>
          <div class="view-options" @keydown.esc="viewOpen=false" @focusout="e=>{if(!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) viewOpen=false}">
            <button class="btn" data-view-options type="button" :aria-expanded="viewOpen" @click="viewOpen = !viewOpen">查看</button>
            <div class="popover-menu view-menu" :class="{ open: viewOpen }" role="group" aria-label="显示列">
              <div class="popover-menu-label">显示列</div>
              <label @mousedown.prevent v-for="(visible, key) in columns" :key="key"><input v-model="columns[key]" type="checkbox">{{ { category: '分类', tags: '标签', status: '状态', words: '字数', ip: 'IP 地址', updated: '最后修改' }[key] }}</label>
            </div>
          </div>
        </div>
      </form>
      <div v-if="selected.size" class="bulk-bar show" role="toolbar" aria-label="批量操作" :inert="refreshing">
        <button class="bulk-clear" type="button" aria-label="取消选择" @click="selected = new Set()"><i class="iconfont icon-close" /></button>
        <span class="bulk-separator" /><span class="bulk-summary"><strong class="bulk-count">{{ selected.size }}</strong><span>篇文章已选择</span></span>
        <span class="bulk-separator" /><button class="bulk-action danger" type="button" aria-label="删除所选文章" :disabled="loading || busy" @click="deleting = selectedPosts"><TableActionIcon name="delete" stroke-width="1.8" /></button>
      </div>
      <p v-if="error" class="admin-error" role="alert">{{ error }} <button type="button" @click="retry">重试</button></p>
      <span v-if="refreshing" class="sr-only" role="status">正在更新文章…</span>
      <div class="table-wrap" :class="{ refreshing }" :aria-busy="loading">
        <table class="admin-table" :inert="refreshing">
          <colgroup>
            <col style="width:48px"><col>
            <col v-if="columns.category" style="width:90px">
            <col v-if="columns.tags" style="width:clamp(108px, 100vw - 1280px, 180px)">
            <col v-if="columns.status" style="width:90px">
            <col v-if="columns.words" style="width:80px">
            <col v-if="columns.ip" class="ip-column">
            <col v-if="columns.updated" style="width:170px">
            <col style="width:130px">
          </colgroup>
          <thead><tr>
            <th class="check-cell"><input type="checkbox" aria-label="选择当前页全部文章" :disabled="loading" :checked="allSelected" :indeterminate="selectedPosts.length>0 && !allSelected" @change="toggleAll"></th>
            <th>文章</th><th v-if="columns.category">分类</th><th v-if="columns.tags">标签</th><th v-if="columns.status">状态</th><th v-if="columns.words">字数</th><th v-if="columns.ip" title="最近一次保存、发布或撤回时的 IP 地址">IP 地址</th><th v-if="columns.updated">最后修改</th><th class="table-actions-head">操作</th>
          </tr></thead>
          <AdminSkeleton v-if="initialLoading" kind="table" label="正在读取文章…" :columns="{ title: true, ...columns }" :page-size="result.pageSize" />
          <tbody v-else :class="{ 'enter-rows': firstResult }">
            <tr v-for="(post,index) in result.items" :style="{ '--item': index }" :key="post.id" :class="{ selected: selected.has(post.id) }">
              <td class="check-cell"><input type="checkbox" :aria-label="`选择 ${post.title}`" :checked="selected.has(post.id)" :disabled="loading" @change="toggle(post.id)"></td>
              <td class="article-title"><RouterLink class="table-title" :title="post.title" :to="`/admin/posts/${post.id}/edit`">{{ post.title }}<i v-if="post.sticky" class="iconfont icon-pushpin sticky-mark" /></RouterLink><div class="table-subtitle" :title="'/posts/'+post.slug">/posts/{{ post.slug }}</div></td>
              <td v-if="columns.category" class="article-category" data-label="分类"><div class="tag-chips"><span v-for="item in post.categories" :key="item.id" class="tag-chip">{{ item.name }}</span><span v-if="!post.categories.length">—</span></div></td>
              <td v-if="columns.tags" class="article-tags" data-label="标签"><div class="tag-chips"><span v-for="item in post.tags" :key="item.id" class="tag-chip">{{ item.name }}</span><span v-if="!post.tags.length">—</span></div></td>
              <td v-if="columns.status" class="article-status"><span class="badge" :class="post.status === 'published' ? 'badge-success' : 'badge-warning'">{{ post.status === 'published' ? '已发布' : '草稿' }}</span></td>
              <td v-if="columns.words" class="article-words text-secondary" :title="post.wordCount+' 字'">{{ post.wordCount }} 字</td>
              <IpAddress v-if="columns.ip" :ip="post.ip" />
              <td v-if="columns.updated" class="article-updated text-secondary">{{ formatAdminDate(post.updatedAt) }}</td>
              <td class="article-actions"><div class="table-actions">
                <a v-if="post.status === 'published'" class="icon-button" :href="`/posts/${encodeURIComponent(post.slug)}`" target="_blank" rel="noopener" aria-label="查看文章"><TableActionIcon name="view" /></a>
                <RouterLink class="icon-button" :to="`/admin/posts/${post.id}/edit`" aria-label="编辑文章"><TableActionIcon name="edit" /></RouterLink>
                <RowMenu label="文章" copy-label=" Markdown" :disabled="loading" @copy="copy(post)" @delete="deleting=[post]"/>
              </div></td>
            </tr>
            <tr v-if="!result.items.length && !error" class="empty-row"><td :colspan="3 + Object.values(columns).filter(Boolean).length"><div class="table-empty"><span class="table-empty-icon"><i class="iconfont icon-file-list" /></span><strong>暂无内容</strong><span>没有找到符合筛选条件的文章。</span></div></td></tr>
          </tbody>
        </table>
      </div>
    </section></div>
    <TableFooter :page="result.page" :total="result.total" :page-size="result.pageSize" :loading="initialLoading" :inert="refreshing"
      :sizes="[10,20,30,50,100]" @change="load" />
    <ConfirmDialog v-if="deleting.length" title="确认软删除文章" :text="`将删除 ${deleting.length} 篇文章，公开详情、搜索、RSS 和站点地图将立即不再包含它们。此操作需要二次确认。`" :busy="busy" @cancel="deleting = []" @confirm="confirmDelete" />
  </div>
</template>
