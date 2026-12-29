import { computed, ref, type ComputedRef, type InjectionKey, type Ref } from "vue";
import type { ThemePreference } from "../common/site";

export type { ThemePreference } from "../common/site";
export interface ThemeStore {
  preference: Ref<ThemePreference>;
  resolved: ComputedRef<"light" | "dark">;
  set(value: ThemePreference): void;
  initialize(): () => void;
}
export const THEME_KEY = Symbol("theme") as InjectionKey<ThemeStore>;
export function createThemeStore(): ThemeStore {
  const preference = ref<ThemePreference>("system");
  const resolved = ref<"light" | "dark">("light");
  function apply() {
    const root = document.documentElement;
    const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const dark = preference.value === "dark" || (preference.value === "system" && systemDark);
    resolved.value = dark ? "dark" : "light";
    root.dataset.theme = resolved.value;
    // 首屏脚本统一处理配色和特殊日期灰度。
    window.dispatchEvent(new Event("site-appearance"));
    if (!("__lightAccent" in window)) {
      root.style.setProperty("--color-accent", dark ? "252 207 49" : "245 85 85");
      root.style.setProperty("--color-bg-root", dark ? "0 2 18" : "250 250 250");
    }
  }
  return { preference, resolved: computed(() => resolved.value), set(value) {
    preference.value = value;
    try { localStorage.setItem("blog-theme", value); } catch { /* 当前访问仍可使用主题。 */ }
    apply();
  }, initialize() {
    try { const saved = localStorage.getItem("blog-theme"); if (saved === "light" || saved === "dark" || saved === "system") preference.value = saved; } catch { /* 使用系统主题。 */ }
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => { if (preference.value === "system") apply(); };
    media.addEventListener("change", listener);
    apply();
    return () => media.removeEventListener("change", listener);
  } };
}
