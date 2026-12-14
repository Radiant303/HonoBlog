<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import UserAvatar from '../../components/shared/UserAvatar.vue';
import { authApi } from "../../admin/api";
import { clearSession, restoreSession, session } from "../../admin/session";
import { ApiRequestError } from "../../common/api";
import { applyTheme, theme } from "../../admin/theme";

const route = useRoute(), router = useRouter(), password = ref(""), loading = ref(false), error = ref(""), showPassword = ref(false);
const user = computed(() => session.user);
const messages: Record<string, string> = { expired:'登录已过期，请重新登录。', forbidden: "当前 GitHub 账号已登录，但没有后台管理权限。", oauth: "GitHub 授权已失效或资料读取失败，请重新登录。", cancelled: "已取消 GitHub 授权，未创建账号或会话。" };
onMounted(async () => { await restoreSession(true); error.value = typeof route.query.reason === "string" ? messages[route.query.reason] ?? "" : ""; });
async function login() {
  error.value = ""; loading.value = true;
  try {
    const returnTo = typeof route.query.returnTo === "string" ? route.query.returnTo : "/admin";
    const result = await authApi.login(returnTo, session.needsSetup ? password.value : undefined);
    password.value = "";
    location.assign(result.authorizationUrl);
  } catch (cause) { error.value = cause instanceof ApiRequestError ? cause.message : "无法发起 GitHub 登录，请重试。"; loading.value = false; }
}
async function logout() { try { await authApi.logout(); } catch { /* 清理本地会话。 */ } clearSession(); await restoreSession(true); await router.replace("/admin/login"); }
</script>
<template>
  <main class="reference-login-page"><div class="reference-login-box"><div class="reference-login-theme"><div class="theme-wrap"><div class="theme-switch" role="radiogroup" aria-label="登录页主题"><div class="theme-thumb" /><div class="theme-buttons"><button v-for="item in ['light','system','dark']" :key="item" type="button" :aria-label="item" :aria-checked="theme === item" role="radio" @click="applyTheme(item as 'light' | 'system' | 'dark')"><i class="iconfont" :class="`icon-${item === 'light' ? 'sun' : item === 'dark' ? 'moon' : 'computer'}`" /></button></div></div></div></div>
    <div class="reference-login-left" aria-hidden="true"><svg viewBox="0 0 640 480" fill="none"><rect x="110" y="90" width="420" height="290" rx="24" fill="rgb(var(--color-bg-primary))" stroke="rgb(var(--color-accent))" stroke-opacity=".22"/><path d="M150 150h180M150 190h310M150 230h270M150 270h200" stroke="rgb(var(--color-accent))" stroke-width="14" stroke-linecap="round" opacity=".16"/><circle cx="470" cy="140" r="46" fill="rgb(var(--color-accent))" opacity=".14"/><path d="m448 140 15 15 30-34" stroke="rgb(var(--color-accent))" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/><path d="M80 400h480" stroke="rgb(var(--color-accent))" stroke-opacity=".12" stroke-width="2"/></svg></div>
    <section class="reference-login-form" aria-labelledby="login-title"><div class="reference-login-logo"><img src="/images/hanbing.jpg" alt="HonoBlog"><h2 id="login-title">Blog Admin</h2></div>
      <template v-if="user?.role === 'user'"><p class="login-permission"><UserAvatar :src="user.avatarUrl"/> 已登录为 <strong>{{ user.displayName }}</strong>（@{{ user.login }}）。此账号可以使用前台身份，但没有后台管理权限。</p><div class="reference-login-buttons"><a class="btn" href="/">返回博客</a><button class="btn btn-primary" type="button" @click="logout">退出账号</button></div></template>
      <form v-else id="admin-login-form" @submit.prevent="login"><div v-if="session.needsSetup" class="form-group"><label class="form-label" for="setup-password">首次初始化口令</label><div class="reference-input"><svg class="input-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" stroke-linecap="round"/></svg><input id="setup-password" v-model="password" class="form-control" :type="showPassword ? 'text' : 'password'" autocomplete="off" required placeholder="部署者设置的一次性口令"><button class="password-toggle" type="button" :aria-label="showPassword ? '隐藏口令' : '显示口令'" @click="showPassword = !showPassword"><i class="iconfont" :class="showPassword ? 'icon-check' : 'icon-ghost'" /></button></div><p class="reference-login-note">仅首次注册使用。GitHub 授权成功后，首个账号成为唯一管理员。</p></div><p v-if="error" class="login-error" role="alert">{{ error }}</p><button class="btn btn-primary github-login" type="submit" :disabled="loading"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.87c-2.78.6-3.37-1.18-3.37-1.18-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.9 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.64-1.34-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.56 9.56 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.86V21c0 .27.18.58.69.48A10 10 0 0 0 12 2Z"/></svg><span>{{ loading ? "正在前往 GitHub…" : session.needsSetup ? "验证并前往 GitHub 注册" : "使用 GitHub 登录" }}</span></button><p class="reference-login-note">仅读取 GitHub 公开账号资料，不使用邮箱判断身份或权限。</p></form>
    </section></div></main>
</template>
