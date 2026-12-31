<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
import type { OAuthForm, OAuthStatus } from '../../common/management';
const props = defineProps<{ oauth?: OAuthStatus; saving: boolean }>();
const form = defineModel<OAuthForm>({ required: true });
const emit = defineEmits<{ save: [] }>();
</script>
<template>
  <section class="settings-section oauth-settings">
    <h2>{{ t.github }}</h2>
    <span class="oauth-status">{{ t.statusLabel }}<template v-if="oauth">{{ oauth.configured ? t.configured : t.notConfigured }}</template><span v-else class="skeleton-block" /></span>
    <label class="form-group" for="oauth-client-id">Client ID
      <span v-if="!oauth" class="skeleton-block control" />
      <input v-else id="oauth-client-id" v-model="form.clientId" class="form-control" autocomplete="off" spellcheck="false" maxlength="200" placeholder="GitHub OAuth App Client ID">
    </label>
    <label class="form-group" for="oauth-client-secret">Client Secret
      <span v-if="!oauth" class="skeleton-block control" />
      <input v-else id="oauth-client-secret" v-model="form.clientSecret" class="form-control" type="password" autocomplete="new-password" spellcheck="false" maxlength="500" :placeholder="props.oauth?.hasClientSecret ? t.savedKey : t.secret">
    </label>
    <label class="form-group" for="oauth-callback-url">{{ t.callback }}
      <span v-if="!oauth" class="skeleton-block control" />
      <input v-else id="oauth-callback-url" v-model="form.callbackUrl" class="form-control" type="url" spellcheck="false" maxlength="2048" :placeholder="t.callbackPlaceholder">
    </label>
    <div><button id="save-oauth" class="btn btn-primary" type="button" :disabled="!oauth || props.saving" @click="emit('save')">{{ props.saving ? t.saving : t.saveLogin }}</button></div>
  </section>
</template>
<style scoped>
.oauth-settings{display:grid;gap:16px;grid-template-columns:minmax(0,1fr);font-size:14px}
.form-group{display:grid;gap:6px;margin:0;min-width:0}
.oauth-status{font-weight:600}
.oauth-status .skeleton-block { display:inline-block; width:4em; vertical-align:middle; }
</style>
