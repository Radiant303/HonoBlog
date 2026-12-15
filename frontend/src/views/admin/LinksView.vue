<script setup lang="ts">
import AdminSkeleton from "../../components/admin/AdminSkeleton.vue";
import type { LinkKind } from '../../common/management';
import { useLinks } from '../../composables/useLinks';
import AdminModal from '../../components/admin/AdminModal.vue';
import ConfirmDialog from '../../components/admin/ConfirmDialog.vue';
const props=defineProps<{kind:LinkKind}>();
const {label,imageLabel,records,page,more,loading,error,editing,id,removing,busy,preview,load,edit,commit}=useLinks(props.kind);
const add=props.kind==='friends'?'添加友链':'新建项目';
</script>
<template>
  <header class="admin-page-head"><h1>{{label}}管理</h1><div class="admin-page-actions"><button class="btn btn-primary" @click="edit()"><i class="iconfont" :class="kind==='friends'?'icon-hearts':'icon-flask'"/>{{add}}</button></div></header>
  <div class="admin-content">
    <p v-if="error" class="admin-error" role="alert">{{error}} <button @click="load()">重新加载</button></p>
    <AdminSkeleton v-if="loading" :kind="kind" :label="'正在读取'+label+'…'" />
    <p v-else-if="!records.length && !error" class="table-empty">还没有{{label}}</p>
    <div v-else class="content-card-grid" :class="{ 'project-grid': kind === 'projects' }">
      <article class="admin-card content-card" v-for="(row,index) in records" :style="{ '--item': index }" :key="row.id">
        <div v-if="kind==='projects'" class="project-cover">
          <img v-if="row.image" :key="row.image" :src="row.image" alt="" loading="lazy" referrerpolicy="no-referrer" @error="($event.target as HTMLImageElement).hidden=true">
        </div>
        <div class="content-card-top">
          <img v-if="kind==='friends' && row.image" class="content-card-avatar" :key="row.image" :src="row.image" alt="" loading="lazy" referrerpolicy="no-referrer" @error="($event.target as HTMLImageElement).hidden=true">
          <div class="content-card-title">
            <strong :title="row.title">{{row.title}}</strong>
            <a :href="row.link" :title="row.link" target="_blank" rel="noopener noreferrer">{{row.link}}</a>
          </div>
        </div>
        <p class="content-card-description" :title="kind === 'projects' ? row.description : undefined">{{row.description}}</p>
        <footer class="content-card-footer">
          <label class="switch" :title="row.visible?'前台展示':'已隐藏'">
            <input type="checkbox" role="switch" :aria-label="'前台展示 '+row.title" :checked="row.visible" :disabled="busy" @click.prevent="commit(row)">
            <span class="switch-track"/>
          </label>
          <div class="card-actions">
            <button class="icon-button" :aria-label="`编辑${label} ${row.title}`" @click="edit(row)"><i class="iconfont icon-pen" /></button>
            <button class="icon-button danger" :aria-label="`删除${label} ${row.title}`" @click="removing=row"><i class="iconfont icon-close" /></button>
          </div>
        </footer>
      </article>
    </div>
    <footer v-if="page>1||more" class="pagination"><button :disabled="page===1||loading" @click="load(page-1)">上一页</button>{{page}}<button :disabled="!more||loading" @click="load(page+1)">下一页</button></footer>
  </div>
  <AdminModal v-if="editing" class="content-form" :title="id?'编辑'+label:add" :busy="busy" @close="editing=undefined">
    <form id="link-form" @submit.prevent="commit()">
      <div class="name-fields">
        <label><span class="form-label">名称<span class="required">*</span></span><input class="form-control" v-model.trim="editing.title" required maxlength="100" autofocus></label>
        <label><span class="form-label">排序</span><input class="form-control" v-model.number="editing.sortOrder" required type="number" min="-1000000" max="1000000"></label>
      </div>
      <label><span class="form-label">链接<span class="required">*</span></span><input class="form-control" type="url" v-model.trim="editing.link" required maxlength="2048"></label>
      <label><span class="form-label">简介<span class="required">*</span></span><textarea class="form-textarea" v-model="editing.description" required maxlength="500" /></label>
      <label><span class="form-label">{{imageLabel}} URL<span class="required">*</span></span><input class="form-control" v-model.trim="editing.image" required maxlength="2048"></label>
      <div class="visual">
        <div class="cover-preview" :class="{'project-preview':kind==='projects'}">
          <img v-if="preview" :key="preview" :src="preview" :alt="imageLabel+'预览'" referrerpolicy="no-referrer">
          <span v-else>{{imageLabel}}预览</span>
        </div>
        <label class="switch-field"><strong>前台展示</strong><span class="switch"><input type="checkbox" v-model="editing.visible"><span class="switch-track"/></span></label>
      </div>
    </form>
    <template #footer><button class="btn" :disabled="busy" @click="editing=undefined">取消</button><button form="link-form" class="btn btn-primary" :disabled="busy">保存{{label}}</button></template>
  </AdminModal>
  <ConfirmDialog v-if="removing" :title="`删除${label}？`" :text="`确认删除「${removing.title}」？如需稍后恢复，请使用隐藏开关。`" :busy="busy" @cancel="removing=undefined" @confirm="commit(removing,true)" />
</template>
<style scoped>
.content-card { min-width: 0; display: flex; flex-direction: column; }
.content-card-description { flex: 1; overflow-wrap: anywhere; }
.content-card-avatar { flex: none; }
.project-grid .content-card { padding: 12px 12px 9px; }
.project-grid .project-cover { margin: -12px -12px 8px; }
.project-grid .content-card-title { font-size: 15px; }
.project-grid .content-card-title a { margin-top: 1px; font-weight: 400; }
.project-grid .content-card-description {
  margin: 7px 0;
  line-height: 19px;
  flex: 0 0 38px;
  min-height: 0;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}
.project-grid .content-card-footer { padding-top: 7px; }
#link-form { display: grid; gap: 12px; min-width: 0; }
.name-fields { display: grid; grid-template-columns: minmax(0,1fr) 90px; gap: 8px; }
.visual { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
.cover-preview { width: 96px; height: 96px; max-width: 100%; margin-top: 0; border-radius: var(--admin-radius); }
.project-preview { width: 240px; height: 135px; }
#link-form textarea { min-height: 72px; height: 72px; }
#link-form label { min-width: 0; }
</style>
