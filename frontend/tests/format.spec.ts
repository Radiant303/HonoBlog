import { describe, expect, it } from "vitest";
import { canonicalUrl, dateProgress, isGrayDay, isOutdated, pagePath } from "../src/utils/format";
import { createThemeStore } from "../src/stores/theme";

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
  it("persists only a valid explicit theme and cleans up system listeners", () => {
    const store = createThemeStore(); const cleanup = store.initialize();
    expect(store.preference.value).toBe("system"); store.set("dark");
    expect(document.documentElement.dataset.theme).toBe("dark"); expect(localStorage.getItem("blog-theme")).toBe("dark");
    store.set("system"); expect(["light", "dark"]).toContain(store.resolved.value); cleanup();
  });
});
