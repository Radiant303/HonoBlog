<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
import AdminSelect from '../../components/admin/AdminSelect.vue';
import { computed, nextTick, onErrorCaptured, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import GeneralSettings from '../../components/admin/GeneralSettings.vue';
import OAuthSettings from '../../components/admin/OAuthSettings.vue';
import RetentionSettings from './RetentionSettings.vue';
import DataTransfer from './DataTransfer.vue';
import { useGeneralSettings } from '../../composables/useGeneralSettings';
import { useModelConfig } from '../../composables/useModelConfig';

const route = useRoute(), router = useRouter(), model = useModelConfig();
const { draft, oauth, oauthForm, saving, oauthSaving, error, load, save, saveOAuth } = useGeneralSettings();
const panelFailed = ref(false);
const retention = ref<InstanceType<typeof RetentionSettings>>();
const transfer = ref<InstanceType<typeof DataTransfer>>();
const navigation = ref<HTMLElement>();
const sections = computed(() => ({basic:t.value.basic,hero:t.value.hero,appearance:t.value.appearance,services:t.value.services,ai:t.value.ai,logs:t.value.logs,data:t.value.transfer}));
const icons = {basic:'icon-text',hero:'icon-pantone',appearance:'icon-sun',services:'icon-link',logs:'icon-timer',data:'icon-archive'};
const sectionIds = Object.keys(sections.value) as (keyof typeof sections.value)[];
const section = computed(() => sectionIds.find(id => route.hash === '#settings-' + id) || 'basic');
const general = computed(() => !['ai', 'logs', 'data'].includes(section.value));
const pending = computed(() => section.value === 'ai' ? !model.ready.value : general.value && !draft.value && !error.value);
const protocols = { openai:'OpenAI', 'openai-responses':'OpenAI Responses', anthropic:'Anthropic Messages', gemini:'Google Gemini' };
const levels = computed(() => ({ auto:t.value.defaultLevel, low:t.value.low, medium:t.value.medium, high:t.value.high }));
const models = computed(() => Object.fromEntries(model.models.value.map(item => [item.id, item.id])));
function chooseModel(id: string) {
  const selected = model.models.value.find(item => item.id === id);
  if (selected) model.selectModel(selected);
}
onMounted(model.restore);
onErrorCaptured((cause) => {
  panelFailed.value = true;
  console.error(t.value.panelError, cause);
  return false;
});
watch(section,async()=>{
  panelFailed.value=false;
  model.showKey.value=false;
  await nextTick();
  const content = navigation.value?.closest('.admin-content');
  if (content) content.scrollTop = 0;
  // 图标字体加载后，横向导航的按钮宽度才会稳定。
  await document.fonts?.ready;
  navigation.value?.querySelector('.active')?.scrollIntoView?.({block:'nearest',inline:'nearest'});
}, { immediate: true });
</script>
<template>
  <div class="settings-page">
    <div class="admin-page-head">
      <h1>{{ t.settings }}</h1>
      <div class="admin-page-actions">
        <button v-if="section==='data'" class="btn btn-primary" type="submit" form="data-export-form" :disabled="panelFailed || !transfer?.canExport">
          <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
            <path d="M12 3v13m-5-5 5 5 5-5M3 15v3a3 3 0 0 0 3 3h12a3 3 0 0 0 3-3v-3"/>
          </svg>
          {{ transfer?.exporting ? t.exporting : t.exportData }}
        </button>
        <button v-else-if="section==='logs'" class="btn btn-primary" type="submit" form="log-retention-form" :disabled="panelFailed || !retention?.canSave"><i class="iconfont icon-check" aria-hidden="true"/>{{ retention?.saving ? t.saving : t.saveRetention }}</button>
        <button v-else-if="section==='ai'" class="btn btn-primary" type="button" :disabled="panelFailed || !model.canSave.value" @click="model.save"><i class="iconfont icon-check" aria-hidden="true"/>{{ model.saving.value ? t.saving : t.saveModel }}</button>
        <button v-else class="btn btn-primary" type="button" :disabled="panelFailed || !draft || saving" @click="save"><i class="iconfont icon-check" aria-hidden="true"/>{{ saving ? t.saving : t.saveAll }}</button>
      </div>
    </div>
    <div class="admin-content"><div class="settings-layout">
      <nav ref="navigation" class="admin-card settings-nav" :aria-label="t.sections">
        <button v-for="(title,id) in sections" :key="id" type="button" :class="{active:section===id}" :aria-current="section===id?'page':undefined" @click="router.replace({hash:'#settings-'+id})">
          <svg v-if="id==='ai'" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true">
            <rect x="5" y="5" width="14" height="14" rx="3"/><rect x="9" y="9" width="6" height="6" rx="1"/><path d="M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3"/>
          </svg>
          <i v-else class="iconfont" :class="icons[id]" aria-hidden="true"/>{{title}}
        </button>
      </nav>
      <p v-if="panelFailed" role="alert" class="admin-card settings-message error">
        {{ t.panelFailed }} <button type="button" class="btn" @click="panelFailed=false">{{ t.retry }}</button>
      </p>
      <section v-else :id="'settings-'+section" class="admin-card settings-panel active" :aria-busy="pending"
        :aria-label="general ? t.general : sections[section]">
        <span v-if="pending" class="admin-skeleton sr-only" role="status">{{section==='ai' ? t.loadingModel : t.loadingSettings}}</span>
        <KeepAlive>
          <RetentionSettings v-if="section==='logs'" ref="retention" />
          <DataTransfer v-else-if="section==='data'" ref="transfer" />
          <GeneralSettings v-else-if="general && !error" :key="section" v-model="draft" :section="section" :busy="saving"/>
        </KeepAlive>
        <template v-if="general">
          <p v-if="error" role="alert" class="settings-message error">{{error}} <button type="button" class="btn" @click="load">{{ t.retry }}</button></p>
          <OAuthSettings v-else-if="section==='services'" v-model="oauthForm" :oauth="oauth" :saving="oauthSaving" @save="saveOAuth"/>
        </template>
        <form v-else-if="section==='ai'" class="model-settings" autocomplete="off" @submit.prevent="model.save">
          <fieldset :disabled="pending || model.saving.value">
            <section class="settings-section" aria-labelledby="api-heading">
              <h2 id="api-heading">{{ t.api }}</h2>
              <div class="form-grid">
                <div class="form-group">
                  <label class="form-label" for="api-protocol">{{ t.apiProtocol }}</label>
                  <span v-if="pending" class="skeleton-block control" />
                  <AdminSelect v-else id="api-protocol" :label="t.apiProtocol" v-model="model.protocol.value" :options="protocols" @change="model.connectionChanged('protocol')" />
                </div>
                <label class="form-group"><span class="form-label">Base URL</span>
                  <span v-if="pending" class="skeleton-block control" />
                  <input v-else id="base-url" v-model="model.baseUrl.value" class="form-control" type="url" required spellcheck="false" @input="model.connectionChanged('base')">
                </label>
              </div>
              <div class="form-group">
                <label class="form-label" for="api-key">API Key</label>
                <span v-if="pending" class="skeleton-block control" />
                <div v-else class="password-box">
                  <input id="api-key" v-model="model.apiKey.value" class="form-control" :type="model.showKey.value ? 'text' : 'password'" autocomplete="new-password" spellcheck="false" :placeholder="model.hasApiKey.value ? t.savedKey : t.enterKey" @input="model.keyChanged">
                  <button id="reveal-key" type="button" :aria-label="model.showKey.value ? t.hideKey : t.showKey" :aria-pressed="model.showKey.value" @click="model.showKey.value = !model.showKey.value"><i class="iconfont" :class="model.showKey.value ? 'icon-check' : 'icon-ghost'"/></button>
                </div>
              </div>
            </section>
            <section class="settings-section" aria-labelledby="model-heading">
              <h2 id="model-heading">{{ t.modelConfig }}</h2>
              <div class="form-group">
                <label class="form-label" for="model-search">{{ t.chooseModel }}</label>
                <div class="model-line">
                  <button class="btn" type="button" :disabled="model.loading.value" :aria-busy="model.loading.value" @click="model.fetchModels"><span v-if="model.loading.value" class="admin-loader" aria-hidden="true"/>{{model.loading.value?t.fetching:t.fetchModels}}</button>
                  <span v-if="pending || (model.loading.value && !model.modelId.value)" class="skeleton-block control field-select" />
                  <AdminSelect v-else id="model-search" :label="t.chooseModel" :search-label="t.searchModels" :model-value="model.modelId.value" :options="models"
                    :disabled="!model.models.value.length || model.loading.value" :placeholder="model.models.value.length ? t.pickModel : t.fetchFirst"
                    @update:model-value="chooseModel" />
                </div>
              </div>
              <div class="form-group">
                <label class="form-label" for="reasoning">{{ t.reasoning }}</label>
                <span v-if="pending" class="skeleton-block control" />
                <AdminSelect v-else id="reasoning" :label="t.reasoning" v-model="model.reasoning.value" :options="levels" />
              </div>
              <div class="form-grid">
                <div class="form-group">
                  <label class="form-label" for="context-length">{{ t.context }}</label>
                  <span v-if="pending" class="skeleton-block control" />
                  <template v-else>
                    <span class="token-field">
                      <input id="context-length" v-model.number="model.contextLength.value" class="form-control"
                        type="number" inputmode="numeric" min="1" :max="model.selectedLimit.value ?? undefined"
                        step="1" required aria-describedby="context-hint">
                      <span class="token-unit">Tokens</span>
                    </span>
                    <span id="context-hint" class="form-help">
                      {{ model.selectedLimit.value ? t.modelLimit(model.selectedLimit.value.toLocaleString(t.locale)) : t.contextHint }}
                    </span>
                  </template>
                </div>
                <div class="form-group">
                  <label class="form-label" for="max-output-tokens">{{ t.output }}</label>
                  <span v-if="pending" class="skeleton-block control" />
                  <template v-else>
                    <span class="token-field">
                      <input id="max-output-tokens" v-model.number="model.maxOutputTokens.value" class="form-control"
                        type="number" inputmode="numeric" min="1" step="1" required
                        aria-describedby="output-hint" :aria-invalid="!model.validOutput.value">
                      <span class="token-unit">Tokens</span>
                    </span>
                    <span id="output-hint" class="form-help" :class="{ invalid: !model.validOutput.value }" aria-live="polite">
                      {{ model.validOutput.value ? t.outputHint : t.invalidOutput }}
                    </span>
                  </template>
                </div>
              </div>
            </section>
          </fieldset>
        </form>
      </section>
    </div></div>
  </div>
</template>
<style scoped>
fieldset{border:0;min-width:0;margin:0;padding:0}.settings-nav{min-width:0}.settings-panel{min-width:0}.settings-message{padding:12px 20px}
.form-help.invalid{color:rgb(var(--color-danger))}
@media(max-width:767px){.settings-nav{overflow-x:auto}.settings-nav button{white-space:nowrap;width:auto;flex:none}}
</style>
