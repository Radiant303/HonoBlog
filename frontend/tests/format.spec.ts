import { describe, expect, it, vi } from "vitest";
import { canonicalUrl, dateProgress, headingsFromHtml, isGrayDay, isOutdated, pagePath } from "../src/utils/format";
import { createThemeStore } from "../src/stores/theme";
import { commentSummary } from "../src/utils/commentMarkdown";

describe("public dates, paths and themes", () => {
  it("uses strictly more than thirty days for outdated notices", () => {
    const now = new Date("2026-12-13T00:00:00.000Z");
    expect(isOutdated("2026-11-13T00:00:00.000Z", null, now)).toBe(false);
    expect(isOutdated("2026-11-13T00:00:00.000Z", "2026-11-13T00:00:00.001Z", now)).toBe(false);
    expect(isOutdated("2026-11-12T23:59:59.999Z", null, now)).toBe(true);
    expect(isOutdated("2020-01-01T00:00:00.000Z", now.toISOString(), now)).toBe(false);
  });
  it("creates canonical page URLs and local memorial dates", () => {
    expect(pagePath(1)).toBe("/"); expect(pagePath(2)).toBe("/page/2");
    expect(canonicalUrl("https://blog.example", "/page/1")).toBe("https://blog.example/");
    expect(canonicalUrl("https://blog.example", "/tags/中文")).toBe("https://blog.example/tags/%E4%B8%AD%E6%96%87");
    expect(isGrayDay(new Date(2026, 11, 13))).toBe(true); expect(isGrayDay(new Date(2026, 11, 14))).toBe(false);
  });
  it("computes calendar progress with five decimal places", () => {
    const progress = dateProgress(new Date(2026, 6, 1, 12));
    expect(progress.dayOfYear).toBe(181); expect(progress.days).toBe(365); expect(progress.yearProgress).toMatch(/^\d+\.\d{5}%$/);
  });
  it("extracts heading text consistently with and without the DOM", () => {
    const html = '<h2 id="intro">标题 <em>甲</em> &amp; 乙</h2><h3 id="escaped">&lt;tag&gt;</h3><h2 id="empty"></h2>';
    expect(headingsFromHtml(html)).toEqual([
      { depth: 2, id: "intro", text: "标题 甲 & 乙" },
      { depth: 3, id: "escaped", text: "<tag>" },
      { depth: 2, id: "empty", text: "" },
    ]);
    try {
      vi.stubGlobal("document", undefined);
      expect(headingsFromHtml(html)).toEqual([
        { depth: 2, id: "intro", text: "标题 甲 & 乙" },
        { depth: 3, id: "escaped", text: "<tag>" },
        { depth: 2, id: "empty", text: "" },
      ]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("persists only a valid explicit theme and cleans up system listeners", () => {
    const store = createThemeStore(); const cleanup = store.initialize();
    expect(store.preference.value).toBe("system"); store.set("dark");
    expect(document.documentElement.dataset.theme).toBe("dark"); expect(localStorage.getItem("blog-theme")).toBe("dark");
    store.set("system"); expect(["light", "dark"]).toContain(store.resolved.value); cleanup();
  });
});

describe("comment summaries", () => {
  it("strips outer Markdown while preserving literal Markdown inside code fences", () => {
    const source = '# 标题\n> **重点** 和 [链接](https://example.com)\n```js\n**保留星号**\n```\n';
    expect(commentSummary(source)).toBe('标题 重点 和 链接 **保留星号**');
  });
});
