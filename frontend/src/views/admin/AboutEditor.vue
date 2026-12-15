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
  <header class="admin-page-head"><h1>关于内容</h1><div class="admin-page-actions"><a class="btn" href="/about" target="_blank" rel="noopener noreferrer"><i class="iconfont icon-external-link"/>查看前台</a><button form="about-form" class="btn btn-primary" :disabled="busy || !draft"><i class="iconfont icon-check"/>保存内容</button></div></header>
  <form id="about-form" class="admin-content" @submit.prevent="persist(true)">
    <p class="admin-error" role="alert" v-if="error">{{error}} <button v-if="!draft" type="button" @click="persist()">重试</button></p>
    <fieldset v-if="draft" class="editor-layout" :disabled="busy">
      <aside class="editor-meta"><section class="admin-card"><div class="admin-card-head"><h2>页面设置</h2></div><div class="admin-card-body">
        <label class="form-group"><span class="form-label">页面标题</span><input v-model="draft.title" class="form-control" maxlength="200" required></label>
        <label class="form-group"><span class="form-label">页面描述</span><textarea v-model="draft.description" class="form-textarea" maxlength="1000" required /></label>
        <label class="form-group"><span class="form-label">页面路径</span><input class="form-control" readonly value="/about"></label>
        <label class="switch-field"><strong>允许评论</strong><span class="switch"><input type="checkbox" v-model="draft.comments"><span class="switch-track"/></span></label>
      </div></section></aside>
      <div class="editor-main">
        <section class="admin-card">
          <div class="admin-card-head"><h2>页面正文</h2></div>
          <div class="editor-split">
            <div class="editor-pane">
              <div class="editor-pane-head">
                <span>Markdown 源码</span>
                <div class="editor-tools">
                  <button type="button" title="二级标题" @click="insert('## ')">H2</button>
                  <button type="button" aria-label="粗体" @click="insert('**','**')"><strong>B</strong></button>
                  <button type="button" aria-label="链接" @click="insert('[','](https://)')"><i class="iconfont icon-link"/></button>
                </div>
              </div>
              <textarea ref="source" v-model="draft.contentMarkdown" class="markdown-input" aria-label="Markdown 源码" required spellcheck="false" />
              <div class="editor-statusbar"><span>{{Array.from(draft.contentMarkdown).length}} 字符</span></div>
            </div>
            <div class="editor-pane">
              <div class="editor-pane-head"><span>实时预览</span></div>
              <div class="markdown-preview">
                <p v-if="previewError" class="admin-error">{{previewError}}</p>
                <article v-else class="markdown" v-html="preview" />
              </div>
            </div>
          </div>
        </section>
      </div>
    </fieldset><p v-else-if="busy">正在加载…</p>
  </form>
  <div v-if="notice" class="admin-toasts" role="status"><button class="admin-toast" @click="notice=''">{{notice}}</button></div>
</template>
<style scoped>
fieldset{margin:0;border:none;min-width:0;padding:0}
.form-group { display: block; }
</style>
