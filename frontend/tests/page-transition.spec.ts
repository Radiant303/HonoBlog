import { flushPromises, mount } from "@vue/test-utils";
import { defineComponent, h, inject, reactive } from "vue";
import type { RouterScrollBehavior } from "vue-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import App from "../src/App.vue";
import PageOutlet from "../src/components/site/PageOutlet.vue";
import { PAGE_TRANSITION_KEY, SITE_STATE_KEY, type PageData, type SiteState } from "../src/common/types";
import { createSiteRouter } from "../src/router";
import { createThemeStore, THEME_KEY } from "../src/stores/theme";
import { createPageTransition } from "../src/utils/page-transition";

type To = Parameters<RouterScrollBehavior>[0];
type From = Parameters<RouterScrollBehavior>[1];
const to = (fullPath: string, hash = "") => ({ fullPath, hash }) as To;
const previous = { matched: [{}] } as From;
const classes = () => [...document.documentElement.classList];

const settings: SiteState["settings"] = {
  title: "HonoBlog", description: "", url: null, author: "Hanbing", avatar: "/images/hanbing.jpg",
  footer: "", startTime: "2024-04-14T00:00:00.000Z", social: [],
  heroName: "", heroBio: "", heroDescription: "", heroQuote: "", hitokoto: false,
  reward: { alipay: null, wechat: null }, friendsApplication: "",
};
const home: PageData = {
  kind: "home", title: "HonoBlog", description: "首页", number: 1,
  posts: { items: [], page: 1, pageSize: 10, total: 0, hasMore: false }, tags: [], categories: [], totalWords: 0,
};
const about: PageData = {
  kind: "about", title: "自述", description: "关于我", headings: [], totalWords: 0,
  page: { slug: "about", title: "自述", description: "关于我", comments: false, contentHtml: "<p>关于页正文</p>", updatedAt: "2026-01-01" },
};

function state(): SiteState {
  return { path: "/", origin: "http://localhost", page: home, settings };
}

describe("page transition timing and scroll positions", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.documentElement.classList.remove("is-changing", "is-animating", "is-leaving", "is-rendering");
  });

  it("routes unknown paths with empty segments to the 404 page and keeps known paths", () => {
    const router = createSiteRouter(state(), async () => home);
    for (const path of ["/missing", "/missing/page", "/missing//page", "/posts//next"]) {
      expect(router.resolve(path).name).toBe("not-found");
    }
    expect(router.resolve("/").name).toBe("home");
    expect(router.resolve("/posts/hello").params).toEqual({ slug: "hello" });
  });

  it("scrolls to top, hash offsets or saved browser history positions", () => {
    const transition = createPageTransition();
    expect(transition.scrollBehavior(to("/"), previous, null)).toEqual({ top: 0 });
    expect(transition.scrollBehavior(to("/posts/vue#section", "#section"), previous, null))
      .toEqual({ el: "#section", top: 64 });
    const saved = { left: 0, top: 320 };
    expect(transition.scrollBehavior(to("/"), previous, saved)).toEqual(saved);
  });

  it("fades out for 0.4s, removes is-animating on the next frame and fades in", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => frames.push(callback));
    const transition = createPageTransition();
    transition.begin();
    expect(classes()).toEqual(expect.arrayContaining(["is-changing", "is-animating", "is-leaving"]));
    let left: boolean | undefined;
    const leaving = transition.waitLeave().then(value => (left = value));
    await flushPromises();
    expect(left).toBeUndefined();
    await vi.advanceTimersByTimeAsync(399);
    await flushPromises();
    expect(left).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    await leaving;
    expect(left).toBe(true);
    const entering = transition.entered();
    expect(classes()).toEqual(expect.arrayContaining(["is-changing", "is-animating", "is-rendering"]));
    expect(classes()).not.toContain("is-leaving");
    await flushPromises();
    expect(frames).toHaveLength(1);
    expect(classes()).toContain("is-animating");
    frames.shift()!(0);
    await flushPromises();
    expect(classes()).not.toContain("is-animating");
    await vi.advanceTimersByTimeAsync(400);
    await expect(entering).resolves.toBe(true);
    expect(classes()).toEqual([]);
  });

  it("waits for the fade-out even when data returns early", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const source = reactive(state());
    const transition = createPageTransition();
    const router = createSiteRouter(source, async () => about, transition);
    await router.push("/");
    await router.isReady();
    transition.begin();
    const navigation = router.push("/about");
    await flushPromises();
    expect(source.path).toBe("/");
    expect(classes()).toEqual(expect.arrayContaining(["is-changing", "is-animating", "is-leaving"]));
    await vi.advanceTimersByTimeAsync(400);
    await navigation;
    expect(source.path).toBe("/about");
    expect(classes()).toContain("is-animating");
    transition.cancelActive();
  });

  it("stays faded out while waiting for slow data after the fade-out finishes", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const source = reactive(state());
    const transition = createPageTransition();
    let resolvePage!: (page: PageData) => void;
    const navigate = vi.fn(() => new Promise<PageData>((resolve) => { resolvePage = resolve; }));
    const router = createSiteRouter(source, navigate, transition);
    await router.push("/");
    await router.isReady();
    transition.begin();
    const navigation = router.push("/about");
    await flushPromises();
    await vi.advanceTimersByTimeAsync(400);
    await flushPromises();
    expect(source.path).toBe("/");
    expect(classes()).toEqual(expect.arrayContaining(["is-changing", "is-animating", "is-leaving"]));
    resolvePage(about);
    await flushPromises();
    await navigation;
    expect(source.path).toBe("/about");
    transition.cancelActive();
  });

  it("clears classes and releases waiting navigation when canceled", async () => {
    const transition = createPageTransition();
    transition.begin();
    const waiting = transition.waitLeave();
    transition.cancelActive();
    await expect(waiting).resolves.toBe(false);
    expect(classes()).toEqual([]);
  });
});

describe("route page snapshots", () => {
  it("starts page loading during settings refresh and falls back to current settings on failure", async () => {
    const source = state();
    let fail!: () => void;
    const refresh = () => new Promise<SiteState["settings"]>((_, reject) => { fail = () => reject(new Error("offline")); });
    const navigate = vi.fn(async () => about);
    const router = createSiteRouter(source, navigate, createPageTransition(), refresh);
    await router.push("/");
    const navigation = router.push("/about");
    await flushPromises();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(source.page).toBe(home);
    fail();
    await navigation;
    expect(source.settings).toBe(settings);
    expect(source.page).toBe(about);
  });

  it("keeps the outgoing page on its own data when shared state changes", async () => {
    const source = reactive(state());
    const Reader = defineComponent({ setup() {
      const pageState = inject(SITE_STATE_KEY)!;
      return () => h("span", `${pageState.path}:${pageState.page.title}`);
    } });
    const wrapper = mount(PageOutlet, {
      props: { path: "/", page: home },
      slots: { default: Reader },
      global: { provide: { [SITE_STATE_KEY as symbol]: source } },
    });
    expect(wrapper.text()).toBe("/:HonoBlog");
    source.path = "/about";
    source.page = about;
    await flushPromises();
    expect(wrapper.text()).toBe("/:HonoBlog");
    wrapper.unmount();
  });

  it("ignores an older response that finishes after the latest navigation", async () => {
    const source = state();
    const transition = createPageTransition();
    let resolveOld!: (page: PageData) => void;
    let resolveLatest!: (page: PageData) => void;
    const navigate = vi.fn((path: string, _settings: unknown, _signal: AbortSignal) => new Promise<PageData>((resolve) => {
      if (path === "/archives") resolveOld = resolve;
      else resolveLatest = resolve;
    }));
    const router = createSiteRouter(source, navigate, transition);
    await router.push("/");
    await router.isReady();
    const oldNavigation = router.push("/archives");
    await flushPromises();
    const latestNavigation = router.push("/projects");
    await flushPromises();
    expect(navigate.mock.calls[0]![2].aborted).toBe(true);
    expect(navigate.mock.calls[1]![2].aborted).toBe(false);
    const projects: PageData = { kind: "projects", title: "项目", description: "", items: [], totalWords: 0 };
    resolveLatest(projects);
    await flushPromises();
    expect(source.page.kind).toBe("projects");
    await latestNavigation;
    resolveOld({ kind: "archives", title: "归档", description: "", posts: [], totalWords: 0 });
    await oldNavigation;
    expect(source.page).toBe(projects);
    expect(source.path).toBe("/projects");
  });

  it("focuses the entered page and switches the reading header at the scroll thresholds", async () => {
    const source = reactive(state());
    const transition = createPageTransition();
    const router = createSiteRouter(source, async () => about, transition);
    await router.push("/");
    await router.isReady();
    const wrapper = mount(App, {
      attachTo: document.body,
      global: {
        plugins: [router],
        provide: {
          [SITE_STATE_KEY as symbol]: source,
          [PAGE_TRANSITION_KEY as symbol]: transition,
          [THEME_KEY as symbol]: createThemeStore(),
        },
        stubs: {
          HomeHero: true, ReadingAside: true, AiPlaceholder: true,
          SearchDialog: true, ToastHost: true, Transition: false,
        },
      },
    });
    await router.push("/about");
    await flushPromises();
    await vi.waitFor(() => expect(wrapper.text()).toContain("关于页正文"));
    await vi.waitFor(() => expect(document.activeElement?.id).toBe("main-content"));
    const menu = wrapper.get(".site-header .main-nav");
    const floating = wrapper.get(".accessible-nav");
    expect(menu.classes()).toContain("pill");
    expect(floating.attributes("inert")).toBeDefined();

    const scrollTo = async (y: number) => {
      window.scrollTo(0, y);
      window.dispatchEvent(new Event("scroll"));
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    };
    try {
      await scrollTo(60);
      expect(menu.classes()).not.toContain("pill");
      expect(menu.attributes("inert")).toBeDefined();
      expect(wrapper.get(".header-meta").classes()).toContain("show");
      await scrollTo(520);
      expect(floating.classes()).not.toContain("show");
      await scrollTo(410);
      expect(floating.classes()).toContain("show");
      expect(floating.attributes("inert")).toBeUndefined();
      await scrollTo(59);
      expect(menu.classes()).toContain("pill");
      expect(menu.attributes("inert")).toBeUndefined();
    } finally {
      window.scrollTo(0, 0);
    }
    wrapper.unmount();
  });

  it("clears the swup-style classes after the new page fades in", async () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => frames.push(callback));
    try {
      const source = reactive(state());
      const transition = createPageTransition(0);
      const router = createSiteRouter(source, async () => about, transition);
      await router.push("/");
      await router.isReady();
      const wrapper = mount(App, {
        attachTo: document.body,
        global: {
          plugins: [router],
          provide: {
            [SITE_STATE_KEY as symbol]: source,
            [PAGE_TRANSITION_KEY as symbol]: transition,
            [THEME_KEY as symbol]: createThemeStore(),
          },
          stubs: {
            HomeHero: true, ReadingAside: true, AiPlaceholder: true,
            SearchDialog: true, ToastHost: true, Transition: false,
          },
        },
      });
      transition.begin();
      expect(classes()).toEqual(expect.arrayContaining(["is-changing", "is-animating", "is-leaving"]));
      const navigation = router.push("/about");
      await flushPromises();
      await vi.waitFor(() => expect(wrapper.text()).toContain("关于页正文"));
      expect(classes()).toEqual(expect.arrayContaining(["is-changing", "is-animating", "is-rendering"]));
      expect(classes()).not.toContain("is-leaving");
      frames.shift()!(0);
      await flushPromises();
      await navigation;
      expect(classes()).toEqual([]);
      await vi.waitFor(() => expect(document.activeElement?.id).toBe("main-content"));
      wrapper.unmount();
    } finally {
      vi.unstubAllGlobals();
      document.documentElement.classList.remove("is-changing", "is-animating", "is-leaving", "is-rendering");
    }
  });
});
