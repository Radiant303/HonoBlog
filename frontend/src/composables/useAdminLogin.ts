import { adminMessages as t } from "../common/i18n/admin";
import { computed, onMounted, reactive, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { authApi } from "../admin/api";
import { clearSession, logoutSession, restoreSession, session } from "../admin/session";
import { ApiRequestError } from "../common/api";
import { toastError } from "../common/ui";

function loginMessages(): Record<string, string> {
  return {
    expired: t.value.expired,
    forbidden: t.value.forbidden,
    oauth: t.value.oauthFailed,
    cancelled: t.value.cancelled,
  };
}

export function useAdminLogin() {
  const route = useRoute();
  const router = useRouter();
  const password = ref("");
  const oauthForm = reactive({ clientId: "", clientSecret: "", callbackUrl: "" });
  const loading = ref(false);
  const initializing = ref(true);
  const error = ref("");
  const oauthConfigured = ref(true);
  const user = computed(() => session.user);
  const needsOAuthSetup = computed(() => session.needsSetup && !oauthConfigured.value);

  async function initialize() {
    initializing.value = true;
    try {
      const [, status] = await Promise.all([restoreSession(), authApi.status().catch(() => null)]);
      oauthConfigured.value = status?.configured ?? true;
      if (needsOAuthSetup.value) oauthForm.callbackUrl = `${location.origin}/api/auth/github/callback`;
      const reason = route.query.reason;
      error.value = typeof reason === "string" ? loginMessages()[reason] ?? "" : "";
    } catch {
      error.value = t.value.sessionFailed;
    } finally {
      initializing.value = false;
    }
  }

  async function login() {
    error.value = "";
    loading.value = true;
    try {
      const returnTo = typeof route.query.returnTo === "string" ? route.query.returnTo : "/admin";
      const result = await authApi.login(
        returnTo,
        session.needsSetup ? password.value : undefined,
        needsOAuthSetup.value ? { ...oauthForm } : undefined,
      );
      password.value = "";
      oauthForm.clientSecret = "";
      location.assign(result.authorizationUrl);
    } catch (cause) {
      toastError(t.value.loginFailed, cause);
      error.value = cause instanceof ApiRequestError ? cause.message : t.value.githubFailed;
      loading.value = false;
    }
  }

  async function logout() {
    try {
      await logoutSession();
    } catch {
      // 登录页允许切换账号。退出失败时也要向服务器重新确认登录状态。
      clearSession();
    }
    await restoreSession(true);
    await router.replace("/admin/login");
  }

  onMounted(initialize);
  return {
    session, user, password, oauthForm, loading, initializing, error, oauthConfigured, needsOAuthSetup,
    initialize, login, logout,
  };
}
