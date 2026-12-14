<script setup lang="ts">
import type { LinkKind } from '../../common/management';
import { useLinks } from '../../composables/useLinks';
import AdminModal from '../../components/admin/AdminModal.vue';
import ConfirmDialog from '../../components/admin/ConfirmDialog.vue';
const props=defineProps<{kind:LinkKind}>();
const {label,imageLabel,records,page,more,loading,error,editing,id,removing,busy,formError,notice,preview,load,edit,commit}=useLinks(props.kind);
const add=props.kind==='friends'?'添加友链':'新建项目';
</script>
<template>
  <header class="admin-page-head"><h1>{{label}}管理</h1><div class="admin-page-actions"><button class="btn btn-primary" @click="edit()">{{add}}</button></div></header>
  <div class="admin-content">
    <p v-if="error" class="admin-error" role="alert">{{error}} <button @click="load()">重新加载</button></p>
    <p v-if="loading" role="status">正在读取{{label}}…</p><p v-else-if="!records.length && !error" class="table-empty">还没有{{label}}</p>
    <div class="managed-grid" :class="kind">
      <section class="admin-card managed-card" v-for="row in records" :key="row.id">
        <div class="card-cover"><img v-if="row.image" :key="row.image" :src="row.image" alt="" loading="lazy" referrerpolicy="no-referrer" @error="($event.target as HTMLImageElement).hidden=true"></div>
        <div class="card-title"><h2>{{row.title}}</h2><a :href="row.link" target="_blank" rel="noopener noreferrer">{{row.link}}</a></div>
        <p>{{row.description}}</p>
        <footer><button role="switch" :aria-checked="row.visible" :disabled="busy" @click="commit(row)"><span class="switch-indicator" />{{row.visible?'前台展示':'已隐藏'}}</button>
          <button class="icon-button" :aria-label="`编辑${label} ${row.title}`" @click="edit(row)"><i class="iconfont icon-pen" /></button>
          <button class="icon-button" :aria-label="`删除${label} ${row.title}`" @click="removing=row"><i class="iconfont icon-close" /></button>
        </footer>
      </section>
    </div>
    <footer v-if="page>1||more" class="pagination"><button :disabled="page===1||loading" @click="load(page-1)">上一页</button>{{page}}<button :disabled="!more||loading" @click="load(page+1)">下一页</button></footer>
  </div>
  <AdminModal v-if="editing" :title="id?'编辑'+label:add" :busy="busy" @close="editing=undefined">
    <form id="link-form" @submit.prevent="commit()">
      <div><label>名称<input class="form-control" v-model.trim="editing.title" required maxlength="100" autofocus></label><label>排序<input class="form-control" v-model.number="editing.sortOrder" required type="number" min="-1000000" max="1000000"></label></div>
      <label>链接<input class="form-control" type="url" v-model.trim="editing.link" required maxlength="2048"></label>
      <label>简介<textarea class="form-textarea" v-model="editing.description" required maxlength="500" /></label>
      <label>{{imageLabel}} URL<input class="form-control" v-model.trim="editing.image" required maxlength="2048"></label>
      <div class="visual"><div class="preview" :class="kind"><img v-if="preview" :key="preview" :src="preview" :alt="imageLabel+'预览'" referrerpolicy="no-referrer"><span v-else>{{imageLabel}}预览</span></div><label><input type="checkbox" v-model="editing.visible"> 前台展示</label></div>
      <p v-if="formError" class="admin-error" role="alert">{{formError}}</p>
    </form>
    <template #footer><button class="btn" :disabled="busy" @click="editing=undefined">取消</button><button form="link-form" class="btn btn-primary" :disabled="busy">保存{{label}}</button></template>
  </AdminModal>
  <ConfirmDialog v-if="removing" :title="`删除${label}？`" :text="`确认删除「${removing.title}」？如需稍后恢复，请使用隐藏开关。`" :busy="busy" @cancel="removing=undefined" @confirm="commit(removing,true)" />
  <div v-if="notice" role="status" class="admin-toasts"><button class="admin-toast" @click="notice=''">{{notice}}</button></div>
</template>
<style scoped>
.managed-grid{display:grid;gap:16px;grid-template-columns:repeat(3,minmax(0,1fr))}.managed-card{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:center;padding:16px;gap:12px;transition:transform .15s}.managed-card:hover{transform:translateY(-2px);border-color:rgb(var(--color-accent))}
.card-cover,.preview{overflow:hidden;border-radius:16px;background:rgb(var(--color-muted))}.friends .card-cover{width:52px;height:52px;border-radius:50%}.projects .card-cover{grid-column:1/-1;aspect-ratio:16/9;width:100%}.projects .card-title{grid-column:1/-1}
img:not([hidden]){display:block;width:100%;height:100%;object-fit:cover;transition:transform .2s}.projects .card-cover:hover img{transform:scale(1.04)}
h2{font-size:16px;margin:0}.card-title a{font-size:12px;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.managed-card p,.card-title a{color:rgb(var(--color-text-secondary))}.managed-card p,.managed-card footer{grid-column:1/-1;overflow-wrap:anywhere;margin:0}.managed-card p{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;height:3em;line-height:1.5}
.managed-card footer,button[role=switch]{display:flex;align-items:center;gap:8px}button[role=switch]{margin-right:auto;font-size:13px}.switch-indicator{width:30px;height:18px;border-radius:30px;padding:3px;background:rgb(var(--color-text-secondary))}.switch-indicator:before{content:'';display:block;border-radius:50%;width:12px;height:12px;background:white}[aria-checked=true] .switch-indicator{background:rgb(var(--color-accent))}[aria-checked=true] .switch-indicator:before{margin-left:auto}
#link-form{display:grid;gap:12px}#link-form>div{display:grid;grid-template-columns:1fr 90px;gap:8px;align-items:center}#link-form .visual{display:flex;flex-wrap:wrap;justify-content:space-between}#link-form textarea{min-height:72px;height:72px}#link-form label{line-height:1.8;min-width:0}.preview{display:grid;place-items:center;width:96px;height:96px}.preview.projects{width:240px;height:135px;max-width:100%}
@media(max-width:1199px){.managed-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}@media(max-width:639px){.managed-grid{grid-template-columns:1fr}}
</style>
