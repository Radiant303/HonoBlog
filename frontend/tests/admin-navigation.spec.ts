import { flushPromises, mount } from "@vue/test-utils";
import { h, nextTick } from "vue";
import { createMemoryHistory, createRouter, type NavigationGuard } from "vue-router";
import { afterEach, expect, test, vi } from "vitest";
import AdminApp from "../src/admin/AdminApp.vue";
import { installNavigationProgress } from "../src/admin/navigation-progress";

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
