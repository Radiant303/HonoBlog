import { computed, inject, type InjectionKey, type Ref } from "vue";
import { zhCN } from "./zh-CN";
import { enUS } from "./en-US";

export const languages = { "zh-CN": "简体中文", "en-US": "English" };
export type Locale = keyof typeof languages;
export const LOCALE_KEY: InjectionKey<Readonly<Ref<Locale>>> = Symbol("locale");

export function resolveLocale(language?: string): Locale {
  return language === "en-US" ? language : "zh-CN";
}

export function messagesFor(language?: string) {
  return resolveLocale(language) === "en-US" ? enUS : zhCN;
}

export function useMessages() {
  const locale = inject(LOCALE_KEY, null);
  return computed(() => messagesFor(locale?.value));
}

export function browserMessages() {
  return messagesFor(typeof document === "undefined" ? undefined : document.documentElement.lang);
}
