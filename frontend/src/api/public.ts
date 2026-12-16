import type { PageData, Paged, Post, SiteContentQueries, SiteQueries, SiteSettings } from "../common/types";
import { headingsFromHtml } from "../utils/format";

export function withDefaultAvatar(settings: SiteSettings): SiteSettings {
  return { ...settings, avatar: settings.avatar || "/images/hanbing.jpg" };
}

export class HttpError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) { super(message); }
}

export async function requestJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted();
  const response = await fetch(path, { signal, headers: { accept: "application/json" } });
  const body = await response.json().catch(() => ({})) as { message?: string; code?: string };
  signal?.throwIfAborted();
  if (!response.ok) throw new HttpError(response.status, body.code ?? "REQUEST_FAILED", body.message ?? "请求失败，请稍后重试。");
  return body as T;
}

export function queryString(values: object): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value !== undefined) params.set(key, String(value));
  return params.toString();
}

export function createBrowserQueries(signal?: AbortSignal) {
  return createQueries(<T>(path: string) => requestJson<T>(path, signal));
}

export function createRemoteQueries(origin: string): { posts: SiteQueries; site: SiteContentQueries } {
  const get = async <T,>(path: string): Promise<T> => {
    const response = await fetch(`${origin}${path}`);
    const body = await response.json().catch(() => ({})) as { message?: string; code?: string };
    if (!response.ok) throw new HttpError(response.status, body.code ?? "REQUEST_FAILED", body.message ?? "数据服务暂不可用。");
    return body as T;
  };
  return createQueries(get);
}

function createQueries(get: <T>(path: string) => Promise<T>): { posts: SiteQueries; site: SiteContentQueries } {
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
const PAGE_SIZE = 50;
const PAGE_BATCH_SIZE = 4;

async function allPages<T>(read: (page: number) => Paged<T> | Promise<Paged<T>>): Promise<T[]> {
  const first = await read(1);
  const pageCount = Math.ceil(first.total / first.pageSize);
  if (!Number.isSafeInteger(pageCount) || pageCount < 0) throw new HttpError(502, "INVALID_PAGINATION", "分页信息无效。");
  const items = [...first.items];
  // 根据第一页计算总页数，分批请求并按页码合并，避免响应乱序影响归档和文章上下篇。
  for (let start = 2; start <= pageCount; start += PAGE_BATCH_SIZE) {
    const length = Math.min(PAGE_BATCH_SIZE, pageCount - start + 1);
    const batch = await Promise.all(Array.from({ length }, (_, offset) => read(start + offset)));
    for (const page of batch) items.push(...page.items);
  }
  return items;
}
function allTaxonomies(posts: SiteQueries, kind: "tags" | "categories") {
  return allPages(page => posts.listTaxonomies(kind, { page, pageSize: PAGE_SIZE }));
}
function allPosts(posts: SiteQueries) {
  return allPages(page => posts.listPosts({ page, pageSize: PAGE_SIZE, sort: "latest" }));
}
function countWords(posts: Post[]) {
  return posts.reduce((sum, post) => sum + post.wordCount, 0);
}
function textDescription(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 150);
}

export async function loadSitePage(path: string, posts: SiteQueries, site: SiteContentQueries, settings: SiteSettings | Promise<SiteSettings>): Promise<PageData> {
  const withPosts = async <T>(content: T | Promise<T>) => {
    const [data, latest] = await Promise.all([content, allPosts(posts)]);
    return { data, latest, totalWords: countWords(latest) };
  };
  try {
    const pathname = path.split(/[?#]/)[0]!.replace(/\/+$/, "") || "/";
    if (pathname === "/" || /^\/page\/\d+$/.test(pathname)) {
      const number = pathname === "/" ? 1 : Number(pathname.slice(6));
      if (number < 1 || number > 1000) missing();
      const loadHomePosts = async () => {
        const { pageSize, title, description } = await settings;
        const result = await posts.listPosts({ page: number, pageSize: pageSize ?? 10, sort: "home" });
        if (number > Math.max(1, Math.ceil(result.total / result.pageSize))) missing();
        return { title, description, posts: result };
      };
      const [home, tags, categories, latest] = await Promise.all([
        loadHomePosts(), allTaxonomies(posts, "tags"), allTaxonomies(posts, "categories"), allPosts(posts),
      ]);
      return { kind: "home", ...home, number, tags, categories, totalWords: countWords(latest) };
    }
    if (pathname === "/archives") {
      const latest = await allPosts(posts);
      return { kind: "archives", title: "归档", description: "按时间回顾所有公开文章。", posts: latest, totalWords: countWords(latest) };
    }
    if (pathname === "/tags") {
      const { data: tags, totalWords } = await withPosts(allTaxonomies(posts, "tags"));
      return { kind: "tags", title: "标签", description: "通过标签发现文章。", tags, totalWords };
    }
    const taxonomy = pathname.match(/^\/(tags|categories)\/([^/]+)$/);
    if (taxonomy) {
      const kind = taxonomy[1] as "tags" | "categories";
      const value = decode(taxonomy[2]!).toLowerCase();
      const { data: taxonomies, latest, totalWords } = await withPosts(allTaxonomies(posts, kind));
      const found = taxonomies.find((item) => item.name.toLowerCase() === value || item.slug.toLowerCase() === value);
      if (!found) missing();
      return { kind: "taxonomy", title: found.name, description: `${found.name} 下的公开文章。`, taxonomy: found,
        posts: latest.filter(post => post[kind].some(item => item.slug === found.slug)), totalWords };
    }
    const article = pathname.match(/^\/posts\/([^/]+)$/);
    if (article) {
      const { data: post, latest, totalWords } = await withPosts(posts.getPost(decode(article[1]!)));
      const index = latest.findIndex((item) => item.slug === post.slug);
      return { kind: "post", title: post.title, description: post.summary ?? textDescription(post.contentHtml), post, totalWords,
        previous: index > 0 ? latest[index - 1]! : null, next: index >= 0 ? latest[index + 1] ?? null : null };
    }
    if (pathname === "/projects") {
      const { data: items, totalWords } = await withPosts(site.listProjects());
      return { kind: "projects", title: "项目", description: "这些是我创建或参与的项目，如果你感兴趣不妨去给个 Star。", items, totalWords };
    }
    if (pathname === "/about") {
      const { data: page, totalWords } = await withPosts(site.getAbout());
      return { kind: "about", title: page?.title ?? "自述", description: page?.description ?? "这是一份站长的自述报告，请查收。", page, headings: headingsFromHtml(page?.contentHtml ?? ""), totalWords };
    }
    if (pathname === "/friends") {
      const { data: items, totalWords } = await withPosts(site.listFriends());
      return { kind: "friends", title: "朋友们", description: "我的小伙伴们和一些有趣的站点。", items, applicationHtml: "", totalWords };
    }
    missing();
  } catch (error) {
    const status = typeof error === "object" && error !== null && "status" in error ? (error as { status: unknown }).status : undefined;
    if (status === 404 || status === 400) {
      return { kind: "notfound", title: "404", description: "这里没有你要找的页面。" };
    }
    throw error;
  }
}
