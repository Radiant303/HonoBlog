<script setup lang="ts">
import type { OAuthForm, OAuthStatus } from '../../common/management';
const props = defineProps<{ oauth?: OAuthStatus; saving: boolean; error: string }>();
const form = defineModel<OAuthForm>({ required: true });
const emit = defineEmits<{ save: [] }>();
</script>
<template>
  <section class="settings-section oauth-settings">
    <h2>GitHub 登录</h2>
    <p class="form-help">配置保存在 SQLite 中，Client Secret 使用部署时的加密主密钥加密；未配置时，如果评论功能开启，游客无需登录即可评论。</p>
    <span class="oauth-status">状态：{{ props.oauth?.configured ? '已配置' : '未配置' }}</span>
    <label class="form-group" for="oauth-client-id">Client ID
      <input id="oauth-client-id" v-model="form.clientId" class="form-control" autocomplete="off" spellcheck="false" maxlength="200" placeholder="GitHub OAuth App Client ID">
    </label>
    <label class="form-group" for="oauth-client-secret">Client Secret
      <input id="oauth-client-secret" v-model="form.clientSecret" class="form-control" type="password" autocomplete="new-password" spellcheck="false" maxlength="500" :placeholder="props.oauth?.hasClientSecret ? '已保存密钥；留空则沿用' : '请输入 Client Secret'">
    </label>
    <label class="form-group" for="oauth-callback-url">回调地址
      <input id="oauth-callback-url" v-model="form.callbackUrl" class="form-control" type="url" spellcheck="false" maxlength="2048" placeholder="https://你的域名/api/auth/github/callback">
    </label>
    <p v-if="props.error" class="settings-message error" role="alert">{{ props.error }}</p>
    <div><button id="save-oauth" class="btn btn-primary" type="button" :disabled="props.saving" @click="emit('save')">{{ props.saving ? '正在保存…' : '保存 GitHub 登录配置' }}</button></div>
  </section>
</template>
<style scoped>
.oauth-settings{display:grid;gap:16px;grid-template-columns:minmax(0,1fr);font-size:14px}
.form-group{display:grid;gap:6px;margin:0;min-width:0}
.form-help{color:rgb(var(--color-text-secondary));line-height:1.6;margin:0}
.oauth-status{font-weight:600}
</style>
