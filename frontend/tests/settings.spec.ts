import { describe, expect, it } from "vitest";
import { mount } from "@vue/test-utils";
import HomeHero from "../src/components/site/HomeHero.vue";
import { withDefaultAvatar } from "../src/api/public";
import type { SiteSettings } from "../src/common/types";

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
