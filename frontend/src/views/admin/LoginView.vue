<script setup lang="ts">
import { adminMessages as t } from "../../common/i18n/admin";
import { ref } from "vue";
import { applyTheme, theme } from "../../admin/theme";
import { defaultAvatarUrl } from "../../common/site";
import ThemeSwitch from "../../components/shared/ThemeSwitch.vue";
import UserAvatar from "../../components/shared/UserAvatar.vue";
import { useAdminLogin } from "../../composables/useAdminLogin";

const {
  session, user, password, oauthForm, loading, initializing, error, oauthConfigured, needsOAuthSetup,
  initialize, login, logout,
} = useAdminLogin();
const showPassword = ref(false);
const showKey = ref(false);
</script>
<template>
  <main class="reference-login-page"><div class="reference-login-box">
    <div class="reference-login-theme"><div class="theme-wrap">
      <ThemeSwitch :label="t.loginTheme" :preference="theme" @change="applyTheme" />
    </div></div>
    <div class="reference-login-left" aria-hidden="true"><img src="/images/geeker-admin/login_left.png" :alt="t.illustration"></div>
    <section class="reference-login-form" aria-labelledby="login-title"><div class="reference-login-logo"><img :src="defaultAvatarUrl" :alt="t.blogAvatar"><h2 id="login-title">Blog Admin</h2></div>
      <p v-if="initializing" role="status">{{ t.checking }}</p>
      <p v-else-if="!session.loaded" class="login-error" role="alert">{{ error }} <button class="btn" type="button" @click="initialize">{{ t.retry }}</button></p>
      <template v-else-if="user?.role === 'user'"><p class="login-permission"><UserAvatar :src="user.avatarUrl"/> {{ t.signedIn }} <strong>{{ user.displayName }}</strong>{{ t.denied(user.login) }}</p><div class="reference-login-buttons"><a class="btn" href="/">{{ t.back }}</a><button class="btn btn-primary" type="button" @click="logout">{{ t.signOut }}</button></div></template>
      <form v-else id="admin-login-form" :class="{ 'login-setup': needsOAuthSetup }" @submit.prevent="login">
        <template v-if="needsOAuthSetup">
          <div class="form-group">
            <label class="sr-only" for="setup-oauth-client-id">GitHub Client ID</label>
            <div class="reference-input"><svg class="input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4.4 3.6-7 8-7s7.2 2.6 8 7" stroke-linecap="round"/></svg><input id="setup-oauth-client-id" v-model="oauthForm.clientId" class="form-control" autocomplete="off" spellcheck="false" required maxlength="200" placeholder="GitHub Client ID"></div>
          </div>
          <div class="form-group">
            <label class="sr-only" for="setup-oauth-client-secret">GitHub Client Secret</label>
            <div class="reference-input"><svg class="input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" stroke-linecap="round"/></svg><input id="setup-oauth-client-secret" v-model="oauthForm.clientSecret" class="form-control" :type="showKey ? 'text' : 'password'" autocomplete="new-password" required maxlength="500" placeholder="GitHub Client Secret"><button class="password-toggle" type="button" :aria-label="showKey ? t.hideSecret : t.showSecret" @click="showKey = !showKey"><i class="iconfont" :class="showKey ? 'icon-check' : 'icon-ghost'" /></button></div>
          </div>
          <div class="form-group">
            <label class="sr-only" for="setup-oauth-callback">{{ t.callback }}</label>
            <div class="reference-input"><svg class="input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.07 0l2.12-2.12a5 5 0 0 0-7.07-7.07L11 4.93M14 11a5 5 0 0 0-7.07 0L4.81 13.12a5 5 0 0 0 7.07 7.07L13 19.07" stroke-linecap="round"/></svg><input id="setup-oauth-callback" v-model="oauthForm.callbackUrl" class="form-control" type="url" required maxlength="2048" spellcheck="false" :placeholder="t.callback"></div>
          </div>
        </template>
        <div v-if="session.needsSetup" class="form-group">
          <label class="sr-only" for="setup-password">{{ t.setupPassword }}</label>
          <div class="reference-input"><svg class="input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" stroke-linecap="round"/></svg><input id="setup-password" v-model="password" class="form-control" :type="showPassword ? 'text' : 'password'" autocomplete="off" required :placeholder="t.setupPassword"><button class="password-toggle" type="button" :aria-label="showPassword ? t.hidePassword : t.showPassword" @click="showPassword = !showPassword"><i class="iconfont" :class="showPassword ? 'icon-check' : 'icon-ghost'" /></button></div>
        </div>
        <p v-if="error" class="login-error" role="alert">{{ error }}</p>
        <button class="btn btn-primary github-login" type="submit" :disabled="loading || (!session.needsSetup && !oauthConfigured)"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.87c-2.78.6-3.37-1.18-3.37-1.18-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.9 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.64-1.34-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.56 9.56 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.86V21c0 .27.18.58.69.48A10 10 0 0 0 12 2Z"/></svg><span>{{ loading ? t.redirecting : needsOAuthSetup ? t.saveAndRegister : session.needsSetup ? t.verifyAndRegister : t.signIn }}</span></button>
      </form>
    </section></div></main>
</template>
