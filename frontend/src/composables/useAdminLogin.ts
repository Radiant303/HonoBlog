import { computed, onMounted, reactive, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { authApi } from "../admin/api";
import { clearSession, logoutSession, restoreSession, session } from "../admin/session";
import { ApiRequestError } from "../common/api";
import { toastError } from "../common/ui";

const messages: Record<string, string> = {
  expired: "登录已过期，请重新登录。",
  forbidden: "当前 GitHub 账号已登录，但没有后台管理权限。",
  oauth: "GitHub 授权已失效或资料读取失败，请重新登录。",
  cancelled: "已取消 GitHub 授权，未创建账号或会话。",
};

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
      error.value = typeof reason === "string" ? messages[reason] ?? "" : "";
    } catch {
      error.value = "无法读取登录状态，请重试。";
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
      toastError("登录请求失败", cause);
      error.value = cause instanceof ApiRequestError ? cause.message : "无法发起 GitHub 登录，请重试。";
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
