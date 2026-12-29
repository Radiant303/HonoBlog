import { describe, expect, it, vi } from "vitest";
import { canonicalUrl, dateProgress, formatAdminDate, formatDate, formatPostDate, formatPublishedDate, headingsFromHtml, isGrayDay, isOutdated, pagePath, shortDate } from "../src/utils/format";
import { beijingDateRange, beijingDateTime, parseBeijingDateTime } from "../src/utils/siteTime";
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
  it("shows publication and modification times in Beijing across a year boundary", () => {
    const timestamp = "2025-12-31T16:05:06.123Z";
    expect(formatAdminDate(timestamp)).toBe("2026-01-01 00:05");
    expect(formatPublishedDate(timestamp)).toBe("2026 年 01 月 01 日 00:05:06");
    expect(formatDate(timestamp)).toBe("2026/01/01");
    expect(shortDate(timestamp)).toBe("01-01");
    expect(formatPostDate(timestamp)).toBe("26 年 1 月 1 日 星期四");
    expect(beijingDateTime(timestamp)).toBe("2026-01-01T00:05:06");
    expect(parseBeijingDateTime("2026-01-01T00:05:06").toISOString()).toBe("2025-12-31T16:05:06.000Z");
    expect(parseBeijingDateTime("2026-01-01T00:05").toISOString()).toBe("2025-12-31T16:05:00.000Z");
  });
  it("uses Beijing calendar boundaries for filter presets", () => {
    const now = new Date("2025-12-31T16:00:00Z");
    expect(beijingDateRange("今天", now)).toEqual({ from: "2026-01-01T00:00:00", to: "2026-01-01T23:59:59" });
    expect(beijingDateRange("本周", now)).toEqual({ from: "2025-12-29T00:00:00", to: "2026-01-04T23:59:59" });
    expect(beijingDateRange("本月", now)).toEqual({ from: "2026-01-01T00:00:00", to: "2026-01-31T23:59:59" });
    expect(beijingDateRange("7 天", now).from).toBe("2025-12-26T00:00:00");
    expect(beijingDateRange("30 天", now).from).toBe("2025-12-03T00:00:00");
  });
  it("computes Beijing calendar progress with five decimal places", () => {
    const progress = dateProgress(new Date("2026-07-01T12:00:00+08:00"));
    expect(progress.dayProgress).toBe(50);
    expect(dateProgress(new Date("2025-12-31T16:00:00Z"))).toMatchObject({ year: 2026, dayOfYear: 0, dayProgress: 0 });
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
