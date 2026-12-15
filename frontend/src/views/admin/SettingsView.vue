<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import GeneralSettings from '../../components/admin/GeneralSettings.vue';
import OAuthSettings from '../../components/admin/OAuthSettings.vue';
import { useGeneralSettings } from '../../composables/useGeneralSettings';
import { useModelConfig } from '../../composables/useModelConfig';

const route = useRoute(), router = useRouter(), model = useModelConfig();
const { draft, oauth, oauthForm, saving, oauthSaving, loading, notice, error, oauthError, load, save, saveOAuth } = useGeneralSettings();
const sections = {basic:'基础信息',hero:'首页 Hero',appearance:'外观主题',services:'外部服务',ai:'AI 模型'};
const icons = {basic:'icon-text',hero:'icon-pantone',appearance:'icon-sun',services:'icon-link'};
const section = computed(()=>Object.keys(sections).find(id=>route.hash==='#settings-'+id) || 'basic');
const highlight = ref(-1);
onMounted(model.restore);
watch(section,async()=>{
  model.showKey.value=false; model.menuOpen.value=false;
  await nextTick();
  const nav = document.querySelector('.settings-nav');
  if(nav?.closest('.admin-content')) nav.closest('.admin-content')!.scrollTop=0;
  nav?.querySelector('.active')?.scrollIntoView?.({block:'nearest',inline:'nearest'});
});
function openModels() {
  model.menuOpen.value=true;
  highlight.value=model.filteredModels.value.findIndex(item=>item.id===model.modelId.value);
}
function modelKeydown(event:KeyboardEvent) {
  if(event.isComposing) return;
  const options = model.filteredModels.value;
  if(event.key==='Escape') model.menuOpen.value=false;
  if(event.key==='Enter') {
    event.preventDefault();
    const option=options[highlight.value];
    if(model.menuOpen.value && option) model.selectModel(option);
  }
  if(event.key==='ArrowDown'||event.key==='ArrowUp') {
    event.preventDefault(); model.menuOpen.value=true;
    highlight.value=Math.max(0,Math.min(options.length-1,highlight.value+(event.key==='ArrowDown'?1:-1)));
    void nextTick(()=>document.getElementById('model-'+highlight.value)?.scrollIntoView({block:'nearest'}));
  }
}
</script>
<template>
  <div class="settings-page">
    <div class="admin-page-head">
      <h1>站点设置</h1>
      <div class="admin-page-actions">
        <button v-if="section==='ai'" class="btn btn-primary" type="button" :disabled="!model.canSave.value" @click="model.save"><i class="iconfont icon-check"/>{{ model.saving.value ? '正在保存…' : '保存模型设置' }}</button>
        <button v-else class="btn btn-primary" type="button" :disabled="!draft || saving" @click="save"><i class="iconfont icon-check"/>{{ saving ? '正在保存…' : '保存全部设置' }}</button>
      </div>
    </div>
    <div class="admin-content"><div class="settings-layout">
      <nav class="admin-card settings-nav" aria-label="设置分类">
        <button v-for="(title,id) in sections" :key="id" type="button" :class="{active:section===id}" :aria-current="section===id?'page':undefined" @click="router.replace({hash:'#settings-'+id})">
          <svg v-if="id==='ai'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true">
            <rect x="5" y="5" width="14" height="14" rx="3"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3"/>
          </svg>
          <i v-else class="iconfont" :class="icons[id]" aria-hidden="true"/>{{title}}
        </button>
      </nav>
      <section v-show="section!=='ai'" :id="'settings-'+(section==='ai'?'basic':section)" class="admin-card settings-panel active" aria-label="站点常规设置">
        <p v-if="loading" class="settings-message" role="status">正在读取设置…</p>
        <p v-if="error" role="alert" class="settings-message error">{{error}} <button v-if="!draft" class="btn" @click="load">重试</button></p>
        <p v-if="notice" role="status" class="settings-message success">{{notice}}</p>
        <GeneralSettings v-if="draft" v-model="draft" :section="section" :busy="saving"/>
        <OAuthSettings v-if="draft && section==='services'" v-model="oauthForm" :oauth="oauth" :saving="oauthSaving" :error="oauthError" @save="saveOAuth"/>
      </section>
      <section v-show="section==='ai'" id="settings-ai" class="admin-card settings-panel active" aria-label="AI 模型">
        <p v-if="!model.ready.value" class="settings-message" role="status">正在读取模型…</p>
        <form v-else class="model-settings" autocomplete="off" @submit.prevent="model.save">
          <fieldset :disabled="model.saving.value">
            <section class="settings-section" aria-labelledby="api-heading">
              <h2 id="api-heading">API 接入</h2>
              <div class="form-grid">
                <label class="form-group"><span class="form-label">API 协议</span><select id="api-protocol" v-model="model.protocol.value" class="form-select" @change="model.connectionChanged('protocol')"><option value="openai">OpenAI</option><option value="openai-responses">OpenAI Responses</option><option value="anthropic">Anthropic Messages</option><option value="gemini">Google Gemini</option></select></label>
                <label class="form-group"><span class="form-label">Base URL</span><input id="base-url" v-model="model.baseUrl.value" class="form-control" type="url" required spellcheck="false" @input="model.connectionChanged('base')"></label>
              </div>
              <div class="form-group">
                <label class="form-label" for="api-key">API Key</label>
                <div class="password-box">
                  <input id="api-key" v-model="model.apiKey.value" class="form-control" :type="model.showKey.value ? 'text' : 'password'" autocomplete="new-password" spellcheck="false" :placeholder="model.hasApiKey.value ? '已保存密钥；留空则沿用' : '请输入 API Key'" @input="model.keyChanged">
                  <button id="reveal-key" type="button" :aria-label="model.showKey.value ? '隐藏 API Key' : '显示 API Key'" :aria-pressed="model.showKey.value" @click="model.showKey.value = !model.showKey.value"><i class="iconfont" :class="model.showKey.value ? 'icon-check' : 'icon-ghost'"/></button>
                </div>
                <span class="form-help">密钥仅提交给本站；配置回读只显示是否已保存。</span>
              </div>
            </section>
            <section class="settings-section" aria-labelledby="model-heading">
              <h2 id="model-heading">模型配置</h2>
              <div class="form-group">
                <label class="form-label" for="model-search">选择模型</label>
                <div class="model-line">
                  <button class="btn" type="button" :disabled="model.loading.value" :aria-busy="model.loading.value" @click="model.fetchModels">{{model.loading.value?'正在获取…':'获取模型列表'}}</button>
                  <div class="model-combobox" @focusout="!($event.currentTarget as HTMLElement).contains($event.relatedTarget as Node) && (model.menuOpen.value=false)">
                    <input id="model-search" v-model="model.modelQuery.value" class="form-control" role="combobox" aria-autocomplete="list" aria-controls="model-options" :aria-expanded="model.menuOpen.value" :aria-activedescendant="highlight>=0 && model.menuOpen.value ? 'model-'+highlight : undefined" :placeholder="model.models.value.length?'搜索并选择一个模型':model.modelId.value || '请先获取模型列表'" :disabled="!model.models.value.length || model.loading.value" @focus="openModels" @click="openModels" @input="model.modelId.value='';openModels()" @keydown="modelKeydown">
                    <div v-if="model.menuOpen.value && model.models.value.length" id="model-options" class="popover-menu model-options open" role="listbox">
                      <button v-for="(item,i) in model.filteredModels.value" :id="'model-'+i" :key="item.id" type="button" role="option" :class="{highlight:i===highlight}" :aria-selected="model.modelId.value===item.id" @click="model.selectModel(item)">{{item.id}}<i v-if="model.modelId.value===item.id" class="iconfont icon-check"/></button>
                      <p v-if="!model.filteredModels.value.length" class="model-empty">没有匹配的模型</p>
                    </div>
                  </div>
                </div>
                <span class="form-help">列表由本站后端获取，支持搜索与单选。</span>
              </div>
              <div class="form-grid">
                <label class="form-group"><span class="form-label">思考等级</span><select id="reasoning" v-model="model.reasoning.value" class="form-select"><option value="auto">跟随模型默认值</option><option value="low">低</option><option value="medium">中</option><option value="high">高</option></select><span class="form-help">仅对支持调节思考等级的模型生效。</span></label>
                <label class="form-group"><span class="form-label">上下文长度</span><span class="token-field"><input id="context-length" v-model.number="model.contextLength.value" class="form-control" type="number" inputmode="numeric" min="1" :max="model.selectedLimit.value ?? undefined" step="1" required><span class="token-unit">Tokens</span></span><span class="form-help">{{model.selectedLimit.value?`当前模型上限：${model.selectedLimit.value.toLocaleString('zh-CN')} Tokens`:'单次请求可使用的上下文上限。'}}</span></label>
              </div>
            </section>
          </fieldset>
          <p v-if="model.error.value" class="settings-message error" role="alert">{{model.error.value}}</p>
          <p v-if="model.notice.value" class="settings-message success" role="status">{{model.notice.value}}</p>
        </form>
      </section>
    </div></div>
  </div>
</template>
<style scoped>
fieldset{border:0;min-width:0;margin:0;padding:0}.highlight{background:rgb(var(--color-accent)/.1)}.settings-nav{min-width:0}.settings-panel{min-width:0}.settings-message{padding:12px 20px}
@media(max-width:767px){.settings-nav{overflow-x:auto}.settings-nav button{white-space:nowrap;width:auto;flex:none}}
</style>
