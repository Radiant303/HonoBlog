<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { useReview } from '../../composables/useReview';
import AdminModal from '../../components/admin/AdminModal.vue';
import FilterSelect from '../../components/admin/FilterSelect.vue';
import TimeRange from '../../components/admin/TimeRange.vue';
import RowMenu from '../../components/admin/RowMenu.vue';
import ConfirmDialog from '../../components/admin/ConfirmDialog.vue';
import UserAvatar from '../../components/shared/UserAvatar.vue';
const { filters,result,selected,detail,deleting,busy,loading,error,notice,copy,review,search,load } = useReview();
const view = ref(false), labels = { author:'评论者',content:'评论内容',article:'所属文章',status:'状态',time:'提交时间' };
const show = reactive({author:true,content:true,article:true,status:true,time:true});
const statuses = { pending:'待审核', approved:'已通过', spam:'已屏蔽' };
const pages = computed(() => Math.max(1,Math.ceil(result.total/result.pageSize)));
const rows = computed(() => result.items.filter(row => selected.value.includes(row.id)));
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
          <FilterSelect v-model="filters.status" label="评论状态" placeholder="全部状态" :options="statuses"/>
        </div>
        <div class="filter-footer"><button class="btn" type="button" @click="search(true)">重置</button><button class="btn btn-primary">搜索</button>
          <div class="view-options" @keydown.esc="view=false" @focusout="e=>{if(!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node)) view=false}"><button type="button" class="btn" :aria-expanded="view" @click="view=!view">查看</button>
            <div v-if="view" class="popover-menu view-menu open"><div class="popover-menu-label">显示列</div><label v-for="(label,key) in labels" :key="key"><input type="checkbox" v-model="show[key]">{{label}}</label></div>
          </div>
        </div>
      </form>
      <div v-if="selected.length" class="bulk-bar show"><button aria-label="取消选择" @click="selected=[]">×</button><strong class="bulk-count">{{selected.length}}</strong> 条评论已选择 <button class="bulk-action danger" aria-label="删除所选评论" @click="deleting=rows">删除</button></div>
      <p v-if="error" class="admin-error" role="alert">{{error}} <button @click="load()">重新加载</button></p>
      <div class="table-wrap" :aria-busy="loading">
        <table class="admin-table review-table"><thead><tr>
          <th class="check-cell"><input type="checkbox" aria-label="全选" :checked="!!rows.length && rows.length===result.items.length" :indeterminate="!!rows.length && rows.length<result.items.length" @change="selected=rows.length===result.items.length?[]:result.items.map(r=>r.id)"></th>
          <template v-for="(label,key) in labels" :key="key"><th v-if="show[key]" :class="key">{{label}}</th></template><th class="actions">操作</th>
        </tr></thead><tbody>
          <tr v-for="row in result.items" :key="row.id" :class="{selected:selected.includes(row.id)}">
            <td class="check-cell"><input type="checkbox" v-model="selected" :value="row.id" :aria-label="`选择 ${row.author} 的评论`"></td>
            <td v-if="show.author"><div class="review-author"><UserAvatar :src="row.avatar" /><div>{{row.author}}<small v-if="row.login">@{{row.login}}</small></div></div></td>
            <td v-if="show.content"><button class="review-content" @click="detail=row">{{ row.parentId?'回复：':'' }}{{row.content}}</button></td>
            <td v-if="show.article">{{row.article}}</td><td v-if="show.status" :class="row.status">{{statuses[row.status]}}</td>
            <td v-if="show.time">{{new Date(row.createdAt).toLocaleString('zh-CN')}}</td>
            <td><div class="table-actions">
              <a class="icon-button" :href="row.path+'#comments'" target="_blank" rel="noopener noreferrer" aria-label="查看文章"><svg viewBox="0 0 24 24"><path d="M14 4h6v6m0-6L10 14M9 5H4v15h15v-5"/></svg></a>
              <button class="icon-button" :class="row.status==='approved'?'spam':'approved'" :disabled="busy || loading" :aria-label="row.status==='approved'?'屏蔽评论':'通过评论'" @click="review([row],row.status==='approved'?'spam':'approved')"><svg viewBox="0 0 24 24"><g v-if="row.status==='approved'"><circle cx="12" cy="12" r="9"/><path d="M6 6l12 12"/></g><path v-else d="m4 12 5 5L20 6"/></svg></button>
              <RowMenu label="评论" @copy="copy(row)" @delete="deleting=[row]" />
            </div></td>
          </tr>
        </tbody></table>
        <p v-if="loading" role="status">正在加载评论…</p><p class="table-empty" v-else-if="!result.items.length && !error">没有找到符合筛选条件的评论。</p>
      </div>
    </section></div>
    <footer class="table-footer"><span class="page-total">总计：{{result.total}}</span><select aria-label="每页行数" v-model.number="result.pageSize" @change="load(1)"><option v-for="n in [10,20,30,40,50,100]" :key="n">{{n}}</option></select>
      <div class="pagination"><button class="page-button" aria-label="第一页" :disabled="result.page===1" @click="load(1)">«</button><button class="page-button" aria-label="上一页" :disabled="result.page===1" @click="load(result.page-1)">‹</button><span class="page-button active">{{result.page}}</span><button class="page-button" aria-label="下一页" :disabled="!result.hasMore" @click="load(result.page+1)">›</button><button class="page-button" aria-label="最后一页" :disabled="!result.hasMore" @click="load(pages)">»</button></div>
    </footer>
    <AdminModal v-if="detail" title="评论详情" @close="detail=undefined"><div class="review-author"><UserAvatar :src="detail.avatar" />{{detail.author}} {{detail.login?'@'+detail.login:''}}</div><p style="white-space:pre-wrap">{{detail.content}}</p><p>{{detail.article}} · {{new Date(detail.createdAt).toLocaleString('zh-CN')}}</p>{{statuses[detail.status]}} · {{detail.likes}} 个赞</AdminModal>
    <ConfirmDialog v-if="deleting.length" :title="`删除 ${deleting.length} 条评论？`" text="评论及其回复将在公开页面隐藏。" :busy="busy" @confirm="review(deleting,'deleted')" @cancel="deleting=[]" />
    <div v-if="notice" class="admin-toasts" role="status"><button class="admin-toast" @click="notice=''">{{notice}}</button></div>
  </div>
</template>
<style scoped>
.review-author{display:flex;gap:8px;align-items:center;min-width:0}.review-author small{display:block;color:rgb(var(--color-text-secondary))}.review-content{padding:0;text-align:left;width:100%}
.review-table .approved{color:rgb(var(--color-success))}.review-table .spam{color:rgb(var(--color-danger))}.review-table .pending{color:rgb(var(--color-warning))}
.icon-button svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.8}
@media(min-width:768px){.review-table{table-layout:fixed;min-width:1086px}.author{width:190px}.article{width:160px}.time{width:168px}.status{width:86px}.actions{width:144px}.review-table td,.review-content,.review-author>div{overflow:hidden;white-space:nowrap;text-overflow:ellipsis}.review-content{max-width:380px}}
@media(max-width:767px){.review-table td,.review-content{white-space:normal;overflow-wrap:anywhere}.review-table .table-actions{justify-content:flex-start}}
</style>
