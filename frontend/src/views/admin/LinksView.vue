<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
import { computed } from 'vue';
import AdminImage from '../../components/admin/AdminImage.vue';
import type { LinkKind, LinkRecord } from '../../common/management';
import { useLinks } from '../../composables/useLinks';
import AdminModal from '../../components/admin/AdminModal.vue';
import ConfirmDialog from '../../components/admin/ConfirmDialog.vue';
const props=defineProps<{kind:LinkKind}>();
const {label,imageLabel,records,page,more,loading,error,editing,id,removing,busy,preview,load,edit,commit}=useLinks(props.kind);
const add=props.kind==='friends'?t.value.addFriend:t.value.newProject;
const placeholders = Array<LinkRecord | undefined>(props.kind === 'projects' ? 8 : 6).fill(undefined);
const cards = computed(() => loading.value && !records.value.length ? placeholders : records.value);
</script>
<template>
  <header class="admin-page-head"><h1>{{ kind === 'projects' ? t.projects : t.friends }}</h1><div class="admin-page-actions"><button class="btn btn-primary" @click="edit()"><i class="iconfont" :class="kind==='friends'?'icon-hearts':'icon-flask'"/>{{add}}</button></div></header>
  <div class="admin-content">
    <p v-if="error" class="admin-error" role="alert">{{error}} <button @click="load()">{{ t.reload }}</button></p>
    <span v-if="loading" class="sr-only admin-skeleton" role="status">{{ t.loading }}{{label}}…</span>
    <p v-if="!cards.length && !error" class="table-empty">{{ kind === 'projects' ? t.emptyProjects : t.emptyFriends }}</p>
    <div v-if="cards.length" class="content-card-grid" :class="{ 'project-grid': kind === 'projects' }" :aria-busy="loading">
      <article v-for="(row,index) in cards" :key="index" class="admin-card content-card" :aria-hidden="!row">
        <AdminImage v-if="kind==='projects'" class="project-cover" :src="row ? row.image || null : undefined" />
        <div class="content-card-top">
          <AdminImage v-if="kind==='friends'" class="content-card-avatar" :src="row ? row.image || null : undefined">{{row?.title.slice(0,1)}}</AdminImage>
          <div class="content-card-title">
            <template v-if="row">
              <strong :title="row.title">{{row.title}}</strong>
              <a :href="row.link" :title="row.link" target="_blank" rel="noopener noreferrer">{{row.link}}</a>
            </template>
            <template v-else><span class="skeleton-block" /><span class="skeleton-block" /></template>
          </div>
        </div>
        <p class="content-card-description" :title="kind === 'projects' ? row?.description : undefined">
          <template v-if="row">{{row.description}}</template>
          <template v-else><span class="skeleton-block" /><span class="skeleton-block" /></template>
        </p>
        <footer class="content-card-footer" :key="row?.id">
          <template v-if="row">
            <label class="switch" :title="row.visible?t.visible:t.hidden">
              <input type="checkbox" role="switch" :aria-label="t.visibility+row.title" :checked="row.visible" :disabled="busy || loading" @click.prevent="commit(row)">
              <span class="switch-track"/>
            </label>
            <div class="card-actions">
              <button class="icon-button" :disabled="busy || loading" :aria-label="t.editLink(label, row.title)" @click="edit(row)"><i class="iconfont icon-pen" /></button>
              <button class="icon-button danger" :disabled="busy || loading" :aria-label="t.deleteLink(label, row.title)" @click="removing=row"><i class="iconfont icon-close" /></button>
            </div>
          </template>
          <template v-else>
            <span class="skeleton-block switch" />
            <div class="card-actions"><span class="skeleton-block icon-button" /><span class="skeleton-block icon-button" /></div>
          </template>
        </footer>
      </article>
    </div>
    <footer v-if="page>1||more" class="pagination"><button :disabled="page===1||loading" @click="load(page-1)">{{ t.previous }}</button>{{page}}<button :disabled="!more||loading" @click="load(page+1)">{{ t.next }}</button></footer>
  </div>
  <AdminModal v-if="editing" class="content-form" :title="id?t.edit+label:add" :busy="busy" @close="editing=undefined">
    <form id="link-form" @submit.prevent="commit()">
      <div class="name-fields">
        <label><span class="form-label">{{ t.name }}<span class="required">*</span></span><input class="form-control" v-model.trim="editing.title" required maxlength="100" autofocus></label>
        <label><span class="form-label">{{ t.sort }}</span><input class="form-control" v-model.number="editing.sortOrder" required type="number" min="-1000000" max="1000000"></label>
      </div>
      <label><span class="form-label">{{ t.link }}<span class="required">*</span></span><input class="form-control" type="url" v-model.trim="editing.link" required maxlength="2048"></label>
      <label><span class="form-label">{{ t.introduction }}<span class="required">*</span></span><textarea class="form-textarea" v-model="editing.description" required maxlength="500" /></label>
      <label><span class="form-label">{{imageLabel}} URL<span class="required">*</span></span><input class="form-control" v-model.trim="editing.image" required maxlength="2048"></label>
      <div class="visual">
        <div class="cover-preview" :class="{'project-preview':kind==='projects'}">
          <img v-if="preview" :key="preview" :src="preview" :alt="imageLabel+t.preview" referrerpolicy="no-referrer">
          <span v-else>{{imageLabel}}{{ t.preview }}</span>
        </div>
        <label class="switch-field"><strong>{{ t.visible }}</strong><span class="switch"><input type="checkbox" v-model="editing.visible"><span class="switch-track"/></span></label>
      </div>
    </form>
    <template #footer><button class="btn" :disabled="busy" @click="editing=undefined">{{ t.cancel }}</button><button form="link-form" class="btn btn-primary" :disabled="busy">{{ t.save }}{{label}}</button></template>
  </AdminModal>
  <ConfirmDialog v-if="removing" :title="t.removeLink(label)" :text="t.confirmRemove(removing.title)" :busy="busy" @cancel="removing=undefined" @confirm="commit(removing,true)" />
</template>
<style scoped>
.admin-content { scrollbar-gutter: stable; }
.content-card { min-width: 0; display: flex; flex-direction: column; }
.content-card-description { flex: 1; overflow-wrap: anywhere; }
.content-card[aria-hidden=true] { pointer-events: none; }
.content-card-title { flex: 1; }
.content-card-title .skeleton-block:first-child { width: 48%; height: 1em; margin: 3px 0 8px; }
.content-card-title .skeleton-block:last-child { width: 80%; height: 11px; margin-bottom: 3px; }
.content-card-description .skeleton-block { height: 12px; margin: 4px 0 7px; }
.content-card-description .skeleton-block:last-child { width: 65%; }
.project-grid .content-card { padding: 12px 12px 9px; }
.project-grid .project-cover { margin: -12px -12px 8px; }
.project-grid .content-card-title a { margin-top: 1px; }
.project-grid .content-card-description {
  margin: 7px 0;
  flex: 0 0 2lh;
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
