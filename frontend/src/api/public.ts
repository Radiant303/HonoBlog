import type { PageData, Post, SiteContentQueries, SiteQueries, SiteSettings } from "../common/types";
import { headingsFromHtml } from "../utils/format";

export function withDefaultAvatar(settings: SiteSettings): SiteSettings {
  return { ...settings, avatar: settings.avatar || "/images/hanbing.jpg" };
}

export class HttpError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) { super(message); }
}

export async function requestJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal, headers: { accept: "application/json" } });
  const body = await response.json().catch(() => ({})) as { message?: string; code?: string };
  if (!response.ok) throw new HttpError(response.status, body.code ?? "REQUEST_FAILED", body.message ?? "请求失败，请稍后重试。");
  return body as T;
}

export function queryString(values: object): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value !== undefined) params.set(key, String(value));
  return params.toString();
}

export function createBrowserQueries(): { posts: SiteQueries; site: SiteContentQueries } {
  return {
    posts: {
      listPosts: (query) => requestJson(`/api/public/posts?${queryString(query)}`),
      getPost: (slug) => requestJson(`/api/public/posts/${encodeURIComponent(slug)}`),
      listTaxonomies: (kind, query) => requestJson(`/api/public/${kind}?${queryString(query)}`),
      searchPosts: (query) => requestJson(`/api/public/search?${queryString(query)}`),
    },
    site: {
      getSettings: async () => withDefaultAvatar(await requestJson<SiteSettings>("/api/public/settings")),
      getAbout: async () => (await requestJson<{ page: Awaited<ReturnType<SiteContentQueries["getAbout"]>> }>("/api/public/pages/about")).page,
      listProjects: async () => (await requestJson<{ items: Awaited<ReturnType<SiteContentQueries["listProjects"]>> }>("/api/public/projects")).items,
      listFriends: async () => (await requestJson<{ items: Awaited<ReturnType<SiteContentQueries["listFriends"]>> }>("/api/public/friends")).items,
    },
  };
}

export function createRemoteQueries(origin: string): { posts: SiteQueries; site: SiteContentQueries } {
  const get = async <T,>(path: string): Promise<T> => {
    const response = await fetch(`${origin}${path}`);
    const body = await response.json().catch(() => ({})) as { message?: string; code?: string };
    if (!response.ok) throw new HttpError(response.status, body.code ?? "REQUEST_FAILED", body.message ?? "数据服务暂不可用。");
    return body as T;
  };
  return {
    posts: {
      listPosts: (query) => get(`/api/public/posts?${queryString(query)}`),
      getPost: (slug) => get(`/api/public/posts/${encodeURIComponent(slug)}`),
      listTaxonomies: (kind, query) => get(`/api/public/${kind}?${queryString(query)}`),
      searchPosts: (query) => get(`/api/public/search?${queryString(query)}`),
    },
    site: {
      getSettings: async () => withDefaultAvatar(await get<SiteSettings>("/api/public/settings")),
      getAbout: async () => (await get<{ page: Awaited<ReturnType<SiteContentQueries["getAbout"]>> }>("/api/public/pages/about")).page,
      listProjects: async () => (await get<{ items: Awaited<ReturnType<SiteContentQueries["listProjects"]>> }>("/api/public/projects")).items,
      listFriends: async () => (await get<{ items: Awaited<ReturnType<SiteContentQueries["listFriends"]>> }>("/api/public/friends")).items,
    },
  };
}

function missing(): never { throw new HttpError(404, "NOT_FOUND", "页面不存在或内容未公开。"); }
function decode(value: string): string {
  try { const decoded = decodeURIComponent(value); return decoded.includes("/") ? missing() : decoded; }
  catch { return missing(); }
}
async function allTaxonomies(posts: SiteQueries, kind: "tags" | "categories") {
  const result = await posts.listTaxonomies(kind, { page: 1, pageSize: 50 });
  const items = [...result.items];
  for (let page = 2; items.length < result.total; page++) items.push(...(await posts.listTaxonomies(kind, { page, pageSize: 50 })).items);
  return items;
}
async function allPosts(posts: SiteQueries, filter: { tag?: string; category?: string } = {}): Promise<Post[]> {
  const result = await posts.listPosts({ page: 1, pageSize: 50, sort: "latest", ...filter });
  const items = [...result.items];
  for (let page = 2; items.length < result.total; page++) items.push(...(await posts.listPosts({ page, pageSize: 50, sort: "latest", ...filter })).items);
  return items;
}
function textDescription(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 150);
}

export async function loadSitePage(path: string, posts: SiteQueries, site: SiteContentQueries, settings: SiteSettings): Promise<PageData> {
  let publicPosts: Promise<Post[]> | undefined;
  const getPublicPosts = () => publicPosts ??= allPosts(posts);
  const withTotalWords = async <T extends PageData>(page: T): Promise<T> => ({ ...page,
    totalWords: (await getPublicPosts()).reduce((sum, post) => sum + post.wordCount, 0) });
  try {
    const pathname = path.split(/[?#]/)[0]!.replace(/\/+$/, "") || "/";
    if (pathname === "/" || /^\/page\/\d+$/.test(pathname)) {
      const number = pathname === "/" ? 1 : Number(pathname.slice(6));
      if (number < 1 || number > 1000) missing();
      const [result, tags, categories, total] = await Promise.all([posts.listPosts({ page: number, pageSize: settings.pageSize ?? 10, sort: "home" }),
        allTaxonomies(posts, "tags"), allTaxonomies(posts, "categories"), getPublicPosts()]);
      if (number > Math.max(1, Math.ceil(result.total / result.pageSize))) missing();
      return { kind: "home", title: settings.title, description: settings.description, number,
        posts: result, tags, categories, totalWords: total.reduce((sum, post) => sum + post.wordCount, 0) };
    }
    if (pathname === "/archives") return withTotalWords({ kind: "archives", title: "归档", description: "按时间回顾所有公开文章。", posts: await getPublicPosts() });
    if (pathname === "/tags") return withTotalWords({ kind: "tags", title: "标签", description: "通过标签发现文章。", tags: await allTaxonomies(posts, "tags") });
    const taxonomy = pathname.match(/^\/(tags|categories)\/([^/]+)$/);
    if (taxonomy) {
      const kind = taxonomy[1] as "tags" | "categories";
      const value = decode(taxonomy[2]!).toLowerCase();
      const found = (await allTaxonomies(posts, kind)).find((item) => item.name.toLowerCase() === value || item.slug.toLowerCase() === value);
      if (!found) missing();
      return withTotalWords({ kind: "taxonomy", title: found.name, description: `${found.name} 下的公开文章。`, taxonomy: found,
        posts: await allPosts(posts, kind === "tags" ? { tag: found.slug } : { category: found.slug }) });
    }
    const article = pathname.match(/^\/posts\/([^/]+)$/);
    if (article) {
      const post = await posts.getPost(decode(article[1]!));
      const postsLatest = await getPublicPosts();
      const index = postsLatest.findIndex((item) => item.slug === post.slug);
      return withTotalWords({ kind: "post", title: post.title, description: post.summary ?? textDescription(post.contentHtml), post,
        previous: index > 0 ? postsLatest[index - 1]! : null, next: index >= 0 ? postsLatest[index + 1] ?? null : null });
    }
    if (pathname === "/projects") return withTotalWords({ kind: "projects", title: "项目", description: "这些是我创建或参与的项目，如果你感兴趣不妨去给个 Star。", items: await site.listProjects() });
    if (pathname === "/about") {
      const page = await site.getAbout();
      return withTotalWords({ kind: "about", title: page?.title ?? "自述", description: page?.description ?? "这是一份站长的自述报告，请查收。", page, headings: headingsFromHtml(page?.contentHtml ?? "") });
    }
    if (pathname === "/friends") return withTotalWords({ kind: "friends", title: "朋友们", description: "我的小伙伴们和一些有趣的站点。", items: await site.listFriends(), applicationHtml: "" });
    missing();
  } catch (error) {
    const status = typeof error === "object" && error !== null && "status" in error ? (error as { status: unknown }).status : undefined;
    if (status === 404 || status === 400) {
      return { kind: "notfound", title: "404", description: "这里没有你要找的页面。" };
    }
    throw error;
  }
}
