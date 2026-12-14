import { computed, ref, type ComputedRef, type InjectionKey, type Ref } from "vue";
import { isGrayDay } from "../utils/format";

export type ThemePreference = "light" | "dark" | "system";
export interface ThemeStore {
  preference: Ref<ThemePreference>;
  resolved: ComputedRef<"light" | "dark">;
  set(value: ThemePreference): void;
  initialize(): () => void;
}
export const THEME_KEY = Symbol("theme") as InjectionKey<ThemeStore>;
type ThemeWindow = Window & { __lightAccent?: string; __darkAccent?: string; __lightRoot?: string; __darkRoot?: string };
export function createThemeStore(): ThemeStore {
  const preference = ref<ThemePreference>("system");
  const resolved = ref<"light" | "dark">("light");
  function apply() {
    const root = document.documentElement, themeWindow = window as ThemeWindow;
    const systemDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    resolved.value = preference.value === "system" ? (systemDark ? "dark" : "light") : preference.value;
    const dark = resolved.value === "dark";
    root.dataset.theme = resolved.value;
    root.classList.toggle("gray", root.dataset.grayDays !== 'false' && isGrayDay(new Date()));
    root.style.setProperty("--color-accent", dark ? themeWindow.__darkAccent || "252 207 49" : themeWindow.__lightAccent || "245 85 85");
    root.style.setProperty("--color-bg-root", dark ? themeWindow.__darkRoot || "0 2 18" : themeWindow.__lightRoot || "250 250 250");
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
