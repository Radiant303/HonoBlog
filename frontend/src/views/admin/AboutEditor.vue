<script setup lang="ts">
import MarkdownPreview from "../../components/admin/MarkdownPreview.vue";
import MarkdownSkeleton from '../../components/admin/MarkdownSkeleton.vue';
import { ref } from 'vue';
import { useAbout } from '../../composables/useAbout';
const { draft, preview, previewError, previewLoading, retryPreview, error, busy, loadAbout, saveAbout } = useAbout();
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
  <form id="about-form" class="admin-content" @submit.prevent="saveAbout">
    <p class="admin-error" role="alert" v-if="error">{{error}} <button v-if="!draft" type="button" @click="loadAbout">重试</button></p>
    <span v-if="!draft && !error" class="sr-only admin-skeleton" role="status">正在加载关于内容…</span>
    <fieldset v-if="!error" class="editor-layout" :disabled="busy || !draft" :aria-busy="!draft">
      <aside class="editor-meta"><section class="admin-card"><div class="admin-card-head"><h2>页面设置</h2></div><div class="admin-card-body">
        <label class="form-group"><span class="form-label">页面标题</span>
          <input v-if="draft" v-model="draft.title" class="form-control" maxlength="200" required>
          <span v-else class="skeleton-block control" />
        </label>
        <label class="form-group"><span class="form-label">页面描述</span>
          <textarea v-if="draft" v-model="draft.description" class="form-textarea" maxlength="1000" required />
          <span v-else class="skeleton-block multiline" />
        </label>
        <label class="form-group"><span class="form-label">页面路径</span><input class="form-control" readonly value="/about"></label>
        <label class="switch-field"><strong>允许评论</strong>
          <span v-if="draft" class="switch"><input type="checkbox" v-model="draft.comments"><span class="switch-track"/></span>
          <span v-else class="skeleton-block switch" />
        </label>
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
              <textarea v-if="draft" ref="source" v-model="draft.contentMarkdown" class="markdown-input" aria-label="Markdown 源码" required spellcheck="false" />
              <div v-else class="markdown-input"><MarkdownSkeleton /></div>
              <div class="editor-statusbar"><span v-if="draft">{{Array.from(draft.contentMarkdown).length}} 字符</span><span v-else class="skeleton-block" /></div>
            </div>
            <MarkdownPreview :pending="!draft" :html="preview" :loading="previewLoading" :error="previewError" @retry="retryPreview" />
          </div>
        </section>
      </div>
    </fieldset>
  </form>
</template>
<style scoped>
fieldset{margin:0;border:none;min-width:0;padding:0}
.form-group { display: grid; grid-template-columns: minmax(0, 1fr); }
.editor-statusbar .skeleton-block { width: 5em; height: 1lh; }
</style>
