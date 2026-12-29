import { flushPromises, mount } from "@vue/test-utils";
import { createMemoryHistory, createRouter } from "vue-router";
import { afterEach, expect, test, vi } from "vitest";
import { authApi } from "../src/admin/api";
import { clearSession, restoreSession, session } from "../src/admin/session";
import type { MeResponse } from "../src/admin/types";
import LoginView from "../src/views/admin/LoginView.vue";

vi.mock("/images/geeker-admin/login_left.png", () => ({ default: "/images/geeker-admin/login_left.png" }));

async function mountLogin(query: Record<string, string> = {}) {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/admin/login", component: LoginView }] });
  await router.push({ path: "/admin/login", query });
  return mount(LoginView, { global: { plugins: [router] } });
}

afterEach(() => {
  clearSession();
  session.loaded = false;
  session.needsSetup = false;
  vi.restoreAllMocks();
});

test("登录页并发查询会话和 OAuth 配置，状态确认后再显示首次注册表单", async () => {
  let resolve!: (value: MeResponse) => void;
  const me = vi.spyOn(authApi, "me").mockReturnValue(new Promise(done => { resolve = done; }));
  const status = vi.spyOn(authApi, "status").mockResolvedValue({ configured: false, needsSetup: true });
  const view = await mountLogin();
  expect(me).toHaveBeenCalledTimes(1);
  expect(status).toHaveBeenCalledTimes(1);
  expect(view.find("form").exists()).toBe(false);
  resolve({ user: null, needsSetup: true });
  await flushPromises();
  expect(view.find("#setup-password").exists()).toBe(true);
  expect(view.get<HTMLInputElement>("#setup-oauth-callback").element.value).toBe(`${location.origin}/api/auth/github/callback`);
  view.unmount();
});

test("并发恢复和守卫跳转登录页复用同一次会话查询，配置接口失败仍可登录", async () => {
  const me = vi.spyOn(authApi, "me").mockResolvedValue({ user: null, needsSetup: false });
  vi.spyOn(authApi, "status").mockRejectedValue(new Error("offline"));
  await Promise.all([restoreSession(), restoreSession()]);
  const view = await mountLogin();
  await flushPromises();
  expect(me).toHaveBeenCalledTimes(1);
  expect(view.text()).toContain("使用 GitHub 登录");
  view.unmount();
});

test("会话查询失败后可以重试，失败不会被缓存为已加载", async () => {
  const me = vi.spyOn(authApi, "me").mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ user: null, needsSetup: false });
  vi.spyOn(authApi, "status").mockResolvedValue({ configured: true, needsSetup: false });
  const view = await mountLogin();
  await flushPromises();
  expect(session.loaded).toBe(false);
  await view.get('[role="alert"] button').trigger("click");
  await flushPromises();
  expect(me).toHaveBeenCalledTimes(2);
  expect(view.find("form").exists()).toBe(true);
  view.unmount();
});

test("会话到期后显示原因，并将原页面地址传给 GitHub 登录接口", async () => {
  const returnTo = "/admin/posts?page=2#posts";
  vi.spyOn(authApi, "me").mockResolvedValue({ user: null, needsSetup: false });
  vi.spyOn(authApi, "status").mockResolvedValue({ configured: true, needsSetup: false });
  const login = vi.spyOn(authApi, "login").mockResolvedValue({ authorizationUrl: "https://github.example/authorize" });
  const assign = vi.spyOn(location, "assign").mockImplementation(() => {});
  const view = await mountLogin({ reason: "expired", returnTo });
  try {
    await flushPromises();
    expect(view.get('[role="alert"]').text()).toBe("登录已过期，请重新登录。");
    await view.get("form").trigger("submit");
    await flushPromises();
    expect(login).toHaveBeenCalledWith(returnTo, undefined, undefined);
    expect(assign).toHaveBeenCalledWith("https://github.example/authorize");
  } finally {
    view.unmount();
  }
});

test("普通用户在登录页退出失败时，重新向服务器确认会话", async () => {
  const user = { id: 2, role: "user" as const, login: "reader", displayName: "读者", avatarUrl: null, profileUrl: null };
  const me = vi.spyOn(authApi, "me").mockResolvedValue({ user, needsSetup: false });
  vi.spyOn(authApi, "status").mockResolvedValue({ configured: true, needsSetup: false });
  vi.spyOn(authApi, "logout").mockRejectedValue(new Error("offline"));
  const view = await mountLogin();
  try {
    await flushPromises();
    await view.get(".reference-login-buttons button").trigger("click");
    await flushPromises();
    expect(me).toHaveBeenCalledTimes(2);
    expect(session.user).toEqual(user);
    expect(view.text()).toContain("没有后台管理权限");
  } finally {
    view.unmount();
  }
});
