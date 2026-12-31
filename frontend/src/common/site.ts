import siteDefaults from "../../../shared/site-defaults.json";

export const defaultAvatarUrl = siteDefaults.avatar;
export const defaultSiteStartTime = siteDefaults.startTime;

export const siteNavigation = [
  { name: "home", url: "/", icon: "icon-pantone" },
  { name: "archives", url: "/archives", icon: "icon-archive" },
  { name: "projects", url: "/projects", icon: "icon-flask" },
  { name: "about", url: "/about", icon: "icon-ghost" },
  { name: "friendLinks", url: "/friends", icon: "icon-hearts" },
] as const;

export type ThemePreference = "light" | "dark" | "system";

export interface HomeQuote {
  text: string;
  source: string;
}

// 这些文案只供首页展示，后台保留用户留空的字段。
export const heroDefaults = {
  name: siteDefaults.author,
  description: "Clean, Cute, Fast.",
};
