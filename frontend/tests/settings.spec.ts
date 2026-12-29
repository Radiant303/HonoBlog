import { afterEach, describe, expect, it, vi } from "vitest";
import { flushPromises, mount } from "@vue/test-utils";
import HomeHero from "../src/components/site/HomeHero.vue";
import HomeView from "../src/views/site/HomeView.vue";
import { withDefaultAvatar } from "../src/api/public";
import { SITE_STATE_KEY, type SiteSettings, type SiteState } from "../src/common/types";

function settings(avatar: string | null): SiteSettings {
  return { title: "HonoBlog", description: "", url: null, author: "Hanbing", avatar,
    footer: "", startTime: "2024-04-14T00:00:00.000Z", social: [],
    heroName: "", heroBio: "", heroDescription: "", heroQuote: "", hitokoto: true,
    reward: { alipay: null, wechat: null }, friendsApplication: "" };
}

it("首页简介留空时不显示旧副标题或多余换行", async () => {
  const site = { ...settings(null), hitokoto: false, subtitle: "旧副标题", heroDescription: "首页描述" };
  const view = mount(HomeHero, { props: { settings: site } });
  expect(view.get("h1").text()).not.toContain(site.subtitle);
  expect(view.find("h1 br").exists()).toBe(false);
  expect(view.get(".hero-description").text()).toBe("首页描述");
  await view.setProps({ settings: { ...site, heroBio: "个人简介" } });
  expect(view.get("h1").text()).toContain("个人简介");
  expect(view.findAll("h1 br")).toHaveLength(1);
  view.unmount();
});

describe("public site avatar", () => {
  it("uses the local default for empty values without replacing a custom avatar", () => {
    const empty = settings(null);
    expect(withDefaultAvatar(empty).avatar).toBe("/images/hanbing.jpg");
    expect(withDefaultAvatar(settings("")).avatar).toBe("/images/hanbing.jpg");
    expect(withDefaultAvatar(settings("/images/custom.webp")).avatar).toBe("/images/custom.webp");
    expect(empty.avatar).toBeNull();
  });
});

describe("首页一言", () => {
  function mountHome(site: SiteSettings, pageNumber = 1) {
    const state: SiteState = {
      settings: site,
      path: pageNumber === 1 ? "/" : "/page/2",
      origin: "https://blog.example",
      page: {
        kind: "home", number: pageNumber, title: site.title, description: "", totalWords: 0,
        tags: [], categories: [], posts: { page: pageNumber, pageSize: 10, items: [], total: 0, hasMore: false },
      },
    };
    return mount(HomeView, { global: { provide: { [SITE_STATE_KEY as symbol]: state } } });
  }

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("设置固定引言、关闭一言或进入后续页时跳过请求", () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const fixed = mountHome({ ...settings(null), heroQuote: "固定引言" });
    expect(fixed.get(".hero-quote p").text()).toBe("固定引言");
    fixed.unmount();
    const disabled = mountHome({ ...settings(null), hitokoto: false });
    expect(disabled.get(".hero-quote p").text()).toContain("当第一颗卫星");
    disabled.unmount();
    const second = mountHome(settings(null), 2);
    expect(second.find(".hero").exists()).toBe(false);
    second.unmount();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("仅请求一次，收到一言后显示正文和出处", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ hitokoto: "远山", from: "作者" }));
    vi.stubGlobal("fetch", fetch);
    const view = mountHome(settings(null));
    await flushPromises();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(view.get(".hero-quote p").text()).toBe("远山——作者");
    view.unmount();
  });

  it("超时或页面卸载时取消请求，保留本地引言", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const fetch = vi.fn((_url: string, options: RequestInit) => new Promise<Response>((_, reject) => {
      options.signal?.addEventListener("abort", () => reject(new Error("取消请求")));
    }));
    vi.stubGlobal("fetch", fetch);
    const view = mountHome(settings(null));
    await vi.advanceTimersByTimeAsync(3000);
    expect(fetch.mock.calls[0]![1].signal?.aborted).toBe(true);
    expect(view.get(".hero-quote p").text()).toContain("当第一颗卫星");
    view.unmount();
    const next = mountHome(settings(null));
    next.unmount();
    expect(fetch.mock.calls[1]![1].signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
