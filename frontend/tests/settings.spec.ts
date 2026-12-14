import { describe, expect, it } from "vitest";
import { withDefaultAvatar } from "../src/api/public";
import type { SiteSettings } from "../src/common/types";

function settings(avatar: string | null): SiteSettings {
  return { title: "HonoBlog", subtitle: "", description: "", url: null, author: "Hanbing", avatar,
    keywords: [], footer: "", startTime: "2024-04-14T00:00:00.000Z", social: [],
    heroName: "", heroBio: "", heroDescription: "", heroQuote: "", hitokoto: true,
    reward: { alipay: null, wechat: null }, friendsApplication: "" };
}

describe("public site avatar", () => {
  it("uses the local default for empty values without replacing a custom avatar", () => {
    const empty = settings(null);
    expect(withDefaultAvatar(empty).avatar).toBe("/images/hanbing.jpg");
    expect(withDefaultAvatar(settings("")).avatar).toBe("/images/hanbing.jpg");
    expect(withDefaultAvatar(settings("/images/custom.webp")).avatar).toBe("/images/custom.webp");
    expect(empty.avatar).toBeNull();
  });
});
