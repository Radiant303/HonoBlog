import siteDefaults from "../../../shared/site-defaults.json";

export const defaultAvatarUrl = siteDefaults.avatar;
export const defaultSiteStartTime = siteDefaults.startTime;

export const siteNavigation = [
  { name: "首页", url: "/", icon: "icon-pantone" },
  { name: "归档", url: "/archives", icon: "icon-archive" },
  { name: "项目", url: "/projects", icon: "icon-flask" },
  { name: "关于", url: "/about", icon: "icon-ghost" },
  { name: "友链", url: "/friends", icon: "icon-hearts" },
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
  quote: "当第一颗卫星飞向大气层外，我们便以为自己终有一日会征服宇宙。",
};
