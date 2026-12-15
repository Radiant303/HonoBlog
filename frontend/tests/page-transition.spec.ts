import { flushPromises, mount } from "@vue/test-utils";
import { defineComponent, h, inject, reactive } from "vue";
import type { RouterScrollBehavior } from "vue-router";
import { describe, expect, it, vi } from "vitest";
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

const settings: SiteState["settings"] = {
  title: "HonoBlog", subtitle: "", description: "", url: null, author: "Hanbing", avatar: "/images/hanbing.jpg",
  keywords: [], footer: "", startTime: "2024-04-14T00:00:00.000Z", social: [],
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

describe("page transition scroll coordination", () => {
  it("does not delay or animate the initial SSR route", () => {
    const transition = createPageTransition();
    const result = transition.scrollBehavior(to("/"), { matched: [] } as unknown as From, null);
    expect(result).toEqual({ top: 0 });
    expect(transition.complete("/")).toBe(false);
  });

  it("waits for the new page before scrolling to its top", async () => {
    const transition = createPageTransition();
    const result = transition.scrollBehavior(to("/about"), previous, null);
    expect(result).toBeInstanceOf(Promise);
    const scrolled = vi.fn();
    void (result as Promise<unknown>).then(scrolled);
    await Promise.resolve();
    expect(scrolled).not.toHaveBeenCalled();
    expect(transition.complete("/posts/other")).toBe(false);
    expect(transition.complete("/about")).toBe(true);
    await expect(result).resolves.toEqual({ top: 0 });
  });

  it("preserves hash offsets and browser history positions", async () => {
    const transition = createPageTransition();
    const hash = transition.scrollBehavior(to("/posts/vue#section", "#section"), previous, null);
    transition.complete("/posts/vue#section");
    await expect(hash).resolves.toEqual({ el: "#section", top: 64 });
    const saved = { left: 0, top: 320 };
    const back = transition.scrollBehavior(to("/"), previous, saved);
    transition.complete("/");
    await expect(back).resolves.toEqual(saved);
  });

  it("releases canceled navigation without restoring its stale scroll", async () => {
    const transition = createPageTransition();
    const result = transition.scrollBehavior(to("/about"), previous, null);
    transition.cancel("/about");
    await expect(result).resolves.toBe(false);
    expect(transition.complete("/about")).toBe(false);
  });
});

describe("route page snapshots", () => {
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
    const navigate = vi.fn((path: string) => new Promise<PageData>((resolve) => {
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
    const projects: PageData = { kind: "projects", title: "项目", description: "", items: [], totalWords: 0 };
    resolveLatest(projects);
    await flushPromises();
    expect(source.page.kind).toBe("projects");
    transition.complete("/projects");
    await latestNavigation;
    resolveOld({ kind: "archives", title: "归档", description: "", posts: [], totalWords: 0 });
    await oldNavigation;
    expect(source.page).toBe(projects);
    expect(source.path).toBe("/projects");
  });

  it("focuses the entered page and switches the reading header at the scroll thresholds", async () => {
    const source = reactive(state());
    const transition = createPageTransition();
    const complete = vi.spyOn(transition, "complete");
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
    expect(complete).toHaveBeenCalledWith("/about");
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
});
