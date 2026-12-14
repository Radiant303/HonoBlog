<script setup lang="ts">
import { ref } from 'vue';
import { useAbout } from '../../composables/useAbout';
const { draft,preview,previewError,error,busy,notice,persist } = useAbout();
const source=ref<HTMLTextAreaElement>();
function insert(left:string,right='') {
  const area=source.value!;
  const start=area.selectionStart,end=area.selectionEnd;
  area.setRangeText(left+area.value.slice(start,end)+right,start,end);
  draft.value!.contentMarkdown=area.value;
  area.focus(); area.setSelectionRange(start+left.length,end+left.length);
}
</script>
<template>
  <header class="admin-page-head"><h1>关于内容</h1><div class="admin-page-actions"><a class="btn" href="/about" target="_blank" rel="noopener noreferrer">查看前台</a><button form="about-form" class="btn btn-primary" :disabled="busy || !draft">保存内容</button></div></header>
  <form id="about-form" class="admin-content" @submit.prevent="persist(true)">
    <p class="admin-error" role="alert" v-if="error">{{error}} <button v-if="!draft" type="button" @click="persist()">重试</button></p>
    <fieldset v-if="draft" class="editor-layout" :disabled="busy">
      <aside class="admin-card"><div class="admin-card-head"><h2>页面设置</h2></div><div class="admin-card-body">
        <label>页面标题<input v-model="draft.title" class="form-control" maxlength="200" required></label>
        <label>页面描述<textarea v-model="draft.description" class="form-textarea" maxlength="1000" required /></label>
        <label>页面路径<input class="form-control" readonly value="/about"></label>
        <label><input type="checkbox" v-model="draft.comments"> 允许评论</label>
      </div></aside>
      <section class="admin-card"><div class="admin-card-head"><h2>页面正文</h2></div><div class="about-split">
        <div><div class="about-toolbar">Markdown 源码 <button type="button" @click="insert('## ')">H2</button><button type="button" aria-label="粗体" @click="insert('**','**')"><b>B</b></button><button type="button" @click="insert('[','](https://)')">链接</button></div>
        <textarea ref="source" v-model="draft.contentMarkdown" class="form-textarea" aria-label="Markdown 源码" required spellcheck="false" /><small>{{Array.from(draft.contentMarkdown).length}} 字符</small></div>
        <div><div class="about-toolbar">实时预览</div><p v-if="previewError" class="admin-error">{{previewError}}</p><article v-else class="markdown" v-html="preview" /></div>
      </div></section>
    </fieldset><p v-else-if="busy">正在加载…</p>
  </form>
  <div v-if="notice" class="admin-toasts" role="status"><button class="admin-toast" @click="notice=''">{{notice}}</button></div>
</template>
<style scoped>
fieldset{margin:0;border:none;min-width:0;padding:0}.admin-card-body{display:grid;gap:14px}.admin-card-body label{line-height:2}.about-split{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;padding:14px}.about-toolbar{display:flex;gap:6px;align-items:center;height:40px}.about-split textarea,.about-split article{height:52vh;overflow:auto}.about-split textarea{font-family:monospace}.about-split article{overflow-wrap:anywhere}
@media(max-width:639px){.about-split{grid-template-columns:minmax(0,1fr)}}
</style>
