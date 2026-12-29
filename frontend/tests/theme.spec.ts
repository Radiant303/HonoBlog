import { runInNewContext } from "node:vm";
import { mount } from "@vue/test-utils";
import { expect, test, vi } from "vitest";
import themeScript from "../public/theme.js?raw";
import ThemeSwitch from "../src/components/shared/ThemeSwitch.vue";
import { createThemeStore } from "../src/stores/theme";

test("主题选择器上报用户选择，选中状态和滑块跟随传入的偏好", async () => {
  const view = mount(ThemeSwitch, { props: { preference: "system" } });
  expect(view.get('[role="radiogroup"]').attributes("aria-label")).toBe("主题");
  expect(view.get('[data-theme-value="system"]').attributes("aria-checked")).toBe("true");
  await view.get('[data-theme-value="dark"]').trigger("click");
  expect(view.emitted("change")).toEqual([["dark"]]);
  await view.setProps({ preference: "dark", label: "后台主题" });
  expect(view.get('[role="radiogroup"]').attributes("aria-label")).toBe("后台主题");
  expect(view.get('[data-theme-value="dark"]').attributes("aria-checked")).toBe("true");
  expect(view.get(".theme-thumb").attributes("style")).toContain("translateX(68px)");
  view.unmount();
});

test("首屏和主题切换按本地日期及站点开关显示灰度", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const root = document.documentElement;
  root.dataset.accent = "#0396FF";
  vi.setSystemTime(new Date(2026, 3, 4));
  runInNewContext(themeScript, { window, localStorage, document, Date });
  const store = createThemeStore();
  try {
    expect(root.classList.contains("gray")).toBe(true);
    for (const date of [new Date(2026, 4, 12), new Date(2026, 6, 7), new Date(2026, 8, 18), new Date(2026, 11, 13)]) {
      vi.setSystemTime(date);
      store.set("dark");
      expect(root.classList.contains("gray")).toBe(true);
      expect(root.style.getPropertyValue("--color-accent")).toBe("171 220 255");
      date.setDate(date.getDate() + 1);
      vi.setSystemTime(date);
      store.set("light");
      expect(root.classList.contains("gray")).toBe(false);
      expect(root.style.getPropertyValue("--color-accent")).toBe("3 150 255");
    }
    vi.setSystemTime(new Date(2026, 11, 13));
    root.dataset.grayDays = "false";
    window.dispatchEvent(new Event("site-appearance"));
    expect(root.classList.contains("gray")).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});
