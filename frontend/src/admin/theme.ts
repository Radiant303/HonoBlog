import { ref } from "vue";
import type { ThemePreference } from "../common/site";

export const theme = ref<ThemePreference>("system");
export function applyTheme(value: ThemePreference) {
  theme.value = value;
  const dark = value === "dark" || value === "system" && matchMedia("(prefers-color-scheme: dark)").matches;
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  try { localStorage.setItem("blog-theme", value); } catch { /* 当前页面仍然生效。 */ }
}
export function initializeTheme() {
  try { const saved = localStorage.getItem("blog-theme"); if (saved === "light" || saved === "dark" || saved === "system") theme.value = saved; } catch { /* 使用系统主题。 */ }
  applyTheme(theme.value);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (theme.value === "system") applyTheme("system"); });
}
