import { flushPromises, mount } from "@vue/test-utils";
import { h, nextTick } from "vue";
import { createMemoryHistory, createRouter, type NavigationGuard } from "vue-router";
import { afterEach, expect, test, vi } from "vitest";
import AdminApp from "../src/admin/AdminApp.vue";
import { postsApi } from "../src/admin/api";
import { clearSession, session } from "../src/admin/session";
import { installNavigationProgress } from "../src/admin/navigation-progress";
import * as overview from "../src/api/overview";
import { request } from "../src/api/request";
import { reviewApi } from "../src/api/review";
import AdminLayout from "../src/layouts/AdminLayout.vue";
import PostsView from "../src/views/admin/PostsView.vue";
import UsageLogsView from "../src/views/admin/UsageLogsView.vue";

function deferred() {
  let resolve!: () => void;
  const wait = new Promise<void>(done => { resolve = done; });
  return { wait, resolve };
}

function setup(guard?: NavigationGuard) {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: "/", component: { render: () => h("div", { class: "admin-skeleton" }) } },
    { path: "/:page", component: { render: () => h("main") } },
  ] });
  if (guard) router.beforeResolve(guard);
  const view = mount(AdminApp, {
    global: { plugins: [[installNavigationProgress, router], router], stubs: { ToastHost: true } },
  });
  const bar = () => view.get<HTMLElement>(".admin-progress");
  const percent = () => parseFloat(bar().element.style.getPropertyValue("--progress"));
  return { router, view, bar, percent };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("导航开始即显示进度，每秒递增并等待路由完成，页面骨架独立于进度条", async () => {
  const initial = deferred();
  const { router, view, bar, percent } = setup(() => initial.wait);
  try {
    await flushPromises();
    const start = percent();
    expect(start).toBeGreaterThanOrEqual(10);
    expect(start).toBeLessThanOrEqual(20);
    await vi.advanceTimersByTimeAsync(999);
    expect(percent()).toBe(start);
    await vi.advanceTimersByTimeAsync(1);
    expect(percent()).toBeGreaterThan(start);
    await vi.advanceTimersByTimeAsync(30000);
    expect(percent()).toBeLessThan(95);
    initial.resolve();
    await router.isReady();
    await nextTick();
    expect(percent()).toBe(100);
    expect(bar().classes()).toContain("complete");
    await vi.advanceTimersByTimeAsync(1299);
    expect(percent()).toBe(100);
    await vi.advanceTimersByTimeAsync(1);
    expect(vi.getTimerCount()).toBe(0);
    expect(view.find(".admin-progress").exists()).toBe(false);
    expect(view.find(".admin-skeleton").exists()).toBe(true);
    await router.push("/");
    expect(view.find(".admin-progress").exists()).toBe(false);
  } finally { view.unmount(); }
});

test("快速切页重新开始，旧导航的迟到结果不能结束当前进度", async () => {
  const first = deferred(), second = deferred();
  const { router, view, bar, percent } = setup(to => {
    if (to.path === "/posts") return first.wait;
    if (to.path === "/comments") return second.wait;
  });
  try {
    await router.isReady();
    await nextTick();
    const previous = bar().element;
    const posts = router.push("/posts");
    await flushPromises();
    const active = bar().element;
    expect(active).not.toBe(previous);
    const comments = router.push("/comments");
    await flushPromises();
    first.resolve();
    await posts;
    await vi.advanceTimersByTimeAsync(1400);
    expect(bar().element).toBe(active);
    expect(percent()).toBeLessThan(95);
    second.resolve();
    await comments;
    expect(percent()).toBe(100);
    expect(view.find(".admin-skeleton").exists()).toBe(false);
  } finally { view.unmount(); }
});

test("翻页等待列表请求，保持表格与筛选栏，失败保留原页，重试和后退各请求一次", async () => {
  const slow = deferred();
  const response = (page: number) => ({ items: [], page, pageSize: 10, total: 32, hasMore: true });
  const categories = vi.spyOn(postsApi, "taxonomies").mockResolvedValue({ categories: [], tags: [] });
  const list = vi.spyOn(postsApi, "list").mockImplementation(async query => response(query.page));
  const { router, view, percent } = setup();
  router.addRoute({ path: "/posts", component: PostsView });
  try {
    await router.isReady();
    await router.push("/posts");
    await flushPromises();
    await vi.advanceTimersByTimeAsync(1300);
    const next = view.get('[aria-label="下一页"]');
    const table = view.get("table").element;
    const toolbar = view.get(".filter-toolbar").element;
    const title = view.get<HTMLInputElement>('[placeholder="搜索文章标题…"]');
    await title.setValue("未提交的筛选");
    list.mockImplementationOnce(async () => { await slow.wait; return response(2); });
    await next.trigger("click");
    await flushPromises();
    expect(percent()).toBeGreaterThan(0);
    expect(percent()).toBeLessThan(100);
    expect(view.get(".table-page").classes()).toContain("paging");
    expect(view.find(".table-footer[inert], .admin-skeleton").exists()).toBe(false);
    expect(view.get('[aria-current="page"]').text()).toBe("1");
    await next.trigger("click");
    await flushPromises();
    expect(list).toHaveBeenCalledTimes(2);
    slow.resolve();
    await flushPromises();
    expect(percent()).toBe(100);
    expect(router.currentRoute.value.fullPath).toBe("/posts?page=2");
    expect(view.get("table").element).toBe(table);
    expect(view.get(".filter-toolbar").element).toBe(toolbar);
    expect(title.element.value).toBe("未提交的筛选");
    expect(list.mock.calls[1]![0].title).toBe("");

    list.mockRejectedValueOnce(new Error("读取失败"));
    await next.trigger("click");
    await flushPromises();
    expect(percent()).toBe(100);
    expect(router.currentRoute.value.query.page).toBe("2");
    expect(view.get('[aria-current="page"]').text()).toBe("2");
    await view.get(".admin-error button").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.query.page).toBe("3");
    router.back();
    await flushPromises();
    expect(view.get('[aria-current="page"]').text()).toBe("2");
    await view.get("form.filter-toolbar").trigger("submit");
    await flushPromises();
    expect(router.currentRoute.value.fullPath).toBe("/posts");
    expect(list.mock.calls.map(([query]) => query.page)).toEqual([1, 2, 3, 3, 2, 1]);
    expect(categories).toHaveBeenCalledTimes(1);
  } finally { view.unmount(); }
});

test("日志分组等到数据返回后切换，保留已应用的筛选，支持重试和后退", async () => {
  const slow = deferred();
  const data = {
    items: [], page: 1, pageSize: 20, total: 0, hasMore: false,
    summary: { requests: 0, accounts: 0, guests: 0, incomplete: 0, unattributed: 0, inputTokens: 0, outputTokens: 0 },
  };
  const list = vi.spyOn(overview, "getUsageLogs").mockResolvedValue(data);
  const { router, view, percent } = setup();
  router.addRoute({ path: "/logs", component: UsageLogsView });
  try {
    await router.isReady();
    await router.push("/logs?pageSize=20");
    await flushPromises();
    await view.get('[placeholder="提问者"]').setValue("alice");
    await view.get(".filter-toolbar").trigger("submit");
    await flushPromises();
    await vi.advanceTimersByTimeAsync(1300);
    const table = view.get("table").element;
    const requests = view.get(".modes button:first-child");
    const readers = view.get(".modes button:last-child");
    await requests.trigger("click");
    expect(list).toHaveBeenCalledTimes(2);
    list.mockImplementationOnce(async () => { await slow.wait; return data; });
    await readers.trigger("click");
    await flushPromises();
    expect(percent()).toBeGreaterThan(0);
    expect(percent()).toBeLessThan(100);
    expect(view.get(".table-page").classes()).toContain("paging");
    expect(view.find(".table-skeleton").exists()).toBe(false);
    expect(requests.attributes("aria-pressed")).toBe("true");
    expect(view.get("thead").text()).toContain("IP 地址");
    slow.resolve();
    await flushPromises();
    expect(percent()).toBe(100);
    expect(view.get("table").element).toBe(table);
    expect(readers.attributes("aria-pressed")).toBe("true");
    expect(router.currentRoute.value.query).toEqual({ pageSize: "20", mode: "readers" });
    expect(list.mock.calls[2]![0]).toMatchObject({ mode: "readers", page: 1, pageSize: 20, reader: "alice" });

    list.mockRejectedValueOnce(new Error("读取失败"));
    await requests.trigger("click");
    await flushPromises();
    expect(percent()).toBe(100);
    expect(readers.attributes("aria-pressed")).toBe("true");
    expect(router.currentRoute.value.query.mode).toBe("readers");
    await view.get(".admin-error button").trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.fullPath).toBe("/logs?pageSize=20");
    router.back();
    await flushPromises();
    expect(readers.attributes("aria-pressed")).toBe("true");
    expect(list.mock.calls.map(([q]) => q.mode)).toEqual(["requests", "requests", "readers", "requests", "requests", "readers"]);
  } finally { view.unmount(); }
});

test("后台文章请求收到非 JSON 的 401 时只跳转一次，保留登录原因和原地址", async () => {
  vi.spyOn(reviewApi, "pending").mockResolvedValue({ pending: 0 });
  vi.spyOn(postsApi, "taxonomies").mockResolvedValue({ categories: [], tags: [] });
  vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("未登录", { status: 401 }));
  const assign = vi.spyOn(location, "assign").mockImplementation(() => {});
  session.user = { role: "admin", id: 1, login: "admin", displayName: "管理员", avatarUrl: null, profileUrl: null };
  const { router, view } = setup();
  router.addRoute({ name: "login", path: "/admin/login", component: { render: () => h("main") } });
  router.addRoute({ path: "/admin", component: AdminLayout, children: [{ path: "posts", component: PostsView }] });
  try {
    await router.isReady();
    const replace = vi.spyOn(router, "replace");
    const returnTo = "/admin/posts?page=2#posts";
    await router.push(returnTo);
    await flushPromises();
    expect(session.user).toBeNull();
    expect(replace).toHaveBeenCalledTimes(1);
    expect(assign).not.toHaveBeenCalled();
    expect(router.currentRoute.value).toMatchObject({ name: "login", query: { returnTo, reason: "expired" } });
  } finally {
    view.unmount();
    clearSession();
    session.loaded = false;
  }
});

test("只有后台 401 通知会话失效，其他错误保留状态码和请求标识", async () => {
  const expired = vi.fn();
  window.addEventListener("admin-session-expired", expired);
  vi.spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(Response.json({ code: "FORBIDDEN", message: "没有权限", requestId: "a" }, { status: 403 }))
    .mockResolvedValueOnce(new Response("", { status: 401, headers: { "x-request-id": "b" } }))
    .mockResolvedValueOnce(Response.json({ code: "UNAUTHENTICATED", message: "请登录", requestId: "c" }, { status: 401 }));
  try {
    await expect(request("/api/admin/posts")).rejects.toMatchObject({
      status: 403, code: "FORBIDDEN", message: "没有权限", requestId: "a",
    });
    await expect(request("/api/auth/me")).rejects.toMatchObject({ status: 401, code: "REQUEST_FAILED", requestId: "b" });
    expect(expired).not.toHaveBeenCalled();
    await expect(request("/api/admin/posts")).rejects.toMatchObject({
      status: 401, code: "UNAUTHENTICATED", message: "请登录", requestId: "c",
    });
    expect(expired).toHaveBeenCalledTimes(1);
  } finally {
    window.removeEventListener("admin-session-expired", expired);
  }
});

test("维护分组中的回收站是独立页面，前进后退触发导航进度且不会混用文章列表", async () => {
  vi.spyOn(reviewApi, "pending").mockResolvedValue({ pending: 0 });
  vi.spyOn(postsApi, "taxonomies").mockResolvedValue({ categories: [], tags: [] });
  const list = vi.spyOn(postsApi, "list").mockResolvedValue({ items: [], page: 1, pageSize: 10, total: 0, hasMore: false });
  const { router, view, percent } = setup();
  router.addRoute({ path: "/admin", component: AdminLayout, children: [
    { path: "posts", component: PostsView },
    { path: "trash", component: PostsView, props: { trash: true } },
  ] });
  try {
    await router.isReady();
    await router.push("/admin/posts");
    await flushPromises();
    await vi.advanceTimersByTimeAsync(1300);
    expect(view.findAll(".admin-nav-label").map(label => label.text())).toEqual(["管理", "设置", "维护"]);
    expect(view.get(".admin-page-actions").text()).not.toContain("回收站");
    expect(list.mock.calls[0]![0].trash).toBeUndefined();
    await view.get('.admin-nav a[href="/admin/trash"]').trigger("click");
    await flushPromises();
    expect(router.currentRoute.value.path).toBe("/admin/trash");
    expect(view.get(".admin-nav a.active").text()).toBe("回收站");
    expect(view.get("h1").text()).toBe("文章回收站");
    expect(list.mock.calls[1]![0].trash).toBe("1");
    expect(percent()).toBe(100);
    await vi.advanceTimersByTimeAsync(1300);
    router.back();
    await flushPromises();
    expect(view.get("h1").text()).toBe("文章管理");
    expect(list.mock.calls[2]![0].trash).toBeUndefined();
    expect(percent()).toBe(100);
  } finally { view.unmount(); }
});

test("重定向、守卫中止与异常均能收尾，卸载时停止进度更新", async () => {
  const slow = deferred();
  const { router, view, percent } = setup(to => {
    if (to.path === "/redirect") return "/posts";
    if (to.path === "/abort") return false;
    if (to.path === "/error") throw new Error("导航异常");
    if (to.path === "/slow") return slow.wait;
  });
  await router.isReady();
  await nextTick();
  await vi.advanceTimersByTimeAsync(1300);
  await router.push("/redirect");
  expect(router.currentRoute.value.path).toBe("/posts");
  expect(percent()).toBe(100);
  await vi.advanceTimersByTimeAsync(1300);
  await router.push("/abort");
  expect(percent()).toBe(100);
  await vi.advanceTimersByTimeAsync(1300);
  vi.spyOn(console, "error").mockImplementation(() => {});
  await expect(router.push("/error")).rejects.toThrow("导航异常");
  expect(percent()).toBe(100);
  await vi.advanceTimersByTimeAsync(1300);
  expect(view.find(".admin-progress").exists()).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
  const pending = router.push("/slow");
  await flushPromises();
  expect(vi.getTimerCount()).toBe(1);
  view.unmount();
  expect(vi.getTimerCount()).toBe(0);
  slow.resolve();
  await pending;
});
