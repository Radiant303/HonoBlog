import { AppError } from "../common/common";
import { defaultSiteSettings, type PublicSiteSettings, type PublicLink, type PublicPage, type SiteImportLink } from "../common/site";
import type { AppDatabase } from "../database/connection";
import { SiteRepository } from "../database/site";
import { assertInteger, assertText, normalizePostSlug, removeSuffix } from "../utils/text";
import { renderMarkdown } from "./markdown";

function externalUrl(value: string): string {
  const url = assertText(value, "链接", 2048);
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("protocol");
    return parsed.href;
  } catch { throw new AppError("INVALID_ARGUMENT", "链接必须是有效的 HTTP(S) 地址。", 400); }
}

export class SiteQueryService {
  constructor(private readonly repository: SiteRepository) {}

  getSettings(): PublicSiteSettings {
    const value = this.repository.getSettings();
    if (!value) return { ...defaultSiteSettings };

    // 旧版配置缺少作者、简介等文案时保留空字符串，避免展示新站的示例内容。
    return {
      ...defaultSiteSettings,
      title: assertText(value.title, "站点名称", 80),
      signature: value.signature ?? defaultSiteSettings.signature,
      twitter: value.twitter ?? defaultSiteSettings.twitter,
      pageSize: value.pageSize ?? defaultSiteSettings.pageSize,
      language: value.language ?? defaultSiteSettings.language,
      grayDays: value.grayDays !== false,
      reduceMotion: value.reduceMotion === true,
      accent: value.accent ?? defaultSiteSettings.accent,
      description: String(value.description ?? ""),
      url: typeof value.url === "string" ? removeSuffix(externalUrl(value.url), "/") : null,
      author: String(value.author ?? ""),
      avatar: value.avatar || defaultSiteSettings.avatar,
      footer: String(value.footer ?? ""),
      startTime: String(value.startTime ?? defaultSiteSettings.startTime),
      social: Array.isArray(value.social)
        ? value.social.slice(0, 20).map((item) => ({
            name: String(item.name ?? ""),
            url: String(item.url ?? ""),
            ...(typeof item.icon === "string" ? { icon: item.icon } : {}),
            ...(typeof item.color === "string" ? { color: item.color } : {}),
          }))
        : [],
      heroName: String(value.heroName ?? ""),
      heroBio: String(value.heroBio ?? ""),
      heroDescription: String(value.heroDescription ?? ""),
      heroQuote: String(value.heroQuote ?? ""),
      hitokoto: value.hitokoto !== false,
      reward: { alipay: value.reward?.alipay ?? null, wechat: value.reward?.wechat ?? null },
      requireLogin: value.requireLogin !== false,
      moderateComments: value.moderateComments !== false,
      friendsComments: value.friendsComments !== false,
      friendsApplication: String(value.friendsApplication ?? ""),
    };
  }

  getAbout(): PublicPage | null { return this.repository.getPage("about"); }
  listProjects(): PublicLink[] { return this.repository.listLinks("projects"); }
  listFriends(): PublicLink[] { return this.repository.listLinks("friends"); }
}

export class SiteImportService {
  constructor(private readonly database: AppDatabase, private readonly repository: SiteRepository) {}
  async importAbout(input: { title: string; description?: string | null; contentMarkdown: string }): Promise<void> {
    const rendered = await renderMarkdown(input.contentMarkdown);
    const now = new Date().toISOString();
    this.database.transaction(() => this.repository.savePage({ slug: normalizePostSlug("about"),
      title: assertText(input.title, "标题", 200), description: input.description ?? null,
      comments: false, contentMarkdown: input.contentMarkdown, contentHtml: rendered.html,
      contentText: rendered.text, updatedAt: now }));
  }
  importLinks(kind: "projects" | "friends", items: SiteImportLink[]): void {
    this.database.transaction(() => items.forEach((item) => this.repository.importLink(kind, {
      ...item, title: assertText(item.title, "名称", 100), link: externalUrl(item.link),
      sortOrder: assertInteger(item.sortOrder ?? 0, "排序", -1000000, 1000000),
    }, new Date().toISOString())));
  }
  saveSettings(settings: PublicSiteSettings): void {
    this.database.transaction(() => this.repository.saveSettings(settings, new Date().toISOString()));
  }
}
