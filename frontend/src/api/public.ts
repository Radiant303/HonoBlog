import type { ApiErrorPayload } from "../common/api";
import type {
  PageContent, PageData, Paged, Post, PublicLink, SearchResult, SiteContentQueries, SiteQueries, SiteSettings,
} from "../common/types";
import { headingsFromHtml } from "../utils/format";
import { defaultAvatarUrl } from "../common/site";

export function withDefaultAvatar(settings: SiteSettings): SiteSettings {
  return { ...settings, avatar: settings.avatar || defaultAvatarUrl };
}

export class HttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly requestId?: string,
  ) {
    super(message);
  }
}

async function readPublicResponse<T>(
  response: Response,
  fallbackMessage: string,
  signal?: AbortSignal,
  fallbackCode = "REQUEST_FAILED",
): Promise<T> {
  const requestId = response.headers?.get("x-request-id") ?? undefined;
  let body: unknown;
  try {
    body = await response.json();
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof DOMException && error.name === "AbortError") throw error;
    if (response.ok) {
      throw new HttpError(response.status, "INVALID_RESPONSE", "无法读取服务器返回的数据，请稍后重试。", requestId);
    }
  }
  signal?.throwIfAborted();
  if (response.ok) return body as T;

  const failure = body as ApiErrorPayload | null | undefined;
  throw new HttpError(
    response.status,
    failure?.code ?? fallbackCode,
    failure?.message ?? fallbackMessage,
    failure?.requestId ?? requestId,
  );
}

export async function requestJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted();
  const response = await fetch(path, { signal, headers: { accept: "application/json" } });
  return readPublicResponse<T>(response, "请求失败，请稍后重试。", signal);
}

export function queryString(values: object): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) params.set(key, String(value));
  }
  return params.toString();
}

function searchPath(query: Parameters<SiteQueries["searchPosts"]>[0]): string {
  return `/api/public/search?${queryString(query)}`;
}

export async function searchPublicPosts(term: string, signal: AbortSignal): Promise<SearchResult[]> {
  const path = searchPath({ query: term, page: 1, pageSize: 10, scope: "all" });
  const response = await fetch(path, { signal, headers: { accept: "application/json" } });
  const data = await readPublicResponse<{ items?: SearchResult[] }>(response, "搜索暂时失败。", signal, "SEARCH_FAILED");
  return data.items ?? [];
}

export function createBrowserQueries(signal?: AbortSignal) {
  return createQueries(<T>(path: string) => requestJson<T>(path, signal));
}

export function createRemoteQueries(origin: string): { posts: SiteQueries; site: SiteContentQueries } {
  const get = async <T,>(path: string): Promise<T> => {
    const response = await fetch(`${origin}${path}`);
    return readPublicResponse<T>(response, "数据服务暂不可用。");
  };
  return createQueries(get);
}

function createQueries(get: <T>(path: string) => Promise<T>): { posts: SiteQueries; site: SiteContentQueries } {
  return {
    posts: {
      listPosts: (query) => get(`/api/public/posts?${queryString(query)}`),
      getPost: (slug) => get(`/api/public/posts/${encodeURIComponent(slug)}`),
      listTaxonomies: (kind, query) => get(`/api/public/${kind}?${queryString(query)}`),
      searchPosts: (query) => get(searchPath(query)),
    },
    site: {
      getSettings: async () => withDefaultAvatar(await get<SiteSettings>("/api/public/settings")),
      getAbout: async () => {
        const response = await get<{ page: PageContent | null }>("/api/public/pages/about");
        return response.page;
      },
      listProjects: async () => {
        const response = await get<{ items: PublicLink[] }>("/api/public/projects");
        return response.items;
      },
      listFriends: async () => {
        const response = await get<{ items: PublicLink[] }>("/api/public/friends");
        return response.items;
      },
    },
  };
}

function missing(): never {
  throw new HttpError(404, "NOT_FOUND", "页面不存在或内容未公开。");
}

function decode(value: string): string {
  let decoded: string;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    return missing();
  }
  if (decoded.includes("/")) return missing();
  return decoded;
}

const PAGE_SIZE = 50;
const PAGE_BATCH_SIZE = 4;

async function allPages<T>(read: (page: number) => Paged<T> | Promise<Paged<T>>): Promise<T[]> {
  const first = await read(1);
  const pageCount = Math.ceil(first.total / first.pageSize);
  if (!Number.isSafeInteger(pageCount) || pageCount < 0) {
    throw new HttpError(502, "INVALID_PAGINATION", "分页信息无效。");
  }
  const items = [...first.items];
  // 根据第一页计算总页数，分批请求并按页码合并，避免响应乱序影响归档和文章上下篇。
  for (let start = 2; start <= pageCount; start += PAGE_BATCH_SIZE) {
    const length = Math.min(PAGE_BATCH_SIZE, pageCount - start + 1);
    const batch = await Promise.all(Array.from({ length }, (_, offset) => read(start + offset)));
    for (const page of batch) items.push(...page.items);
  }
  return items;
}

function loadAllTaxonomies(posts: SiteQueries, kind: "tags" | "categories") {
  return allPages((page) => posts.listTaxonomies(kind, { page, pageSize: PAGE_SIZE }));
}

function loadAllPosts(posts: SiteQueries) {
  return allPages((page) => posts.listPosts({ page, pageSize: PAGE_SIZE, sort: "latest" }));
}

function countWords(posts: Post[]): number {
  return posts.reduce((sum, post) => sum + post.wordCount, 0);
}

function extractTextDescription(html: string): string {
  return html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 150);
}

async function loadHomePage(
  pathname: string,
  posts: SiteQueries,
  settings: SiteSettings | Promise<SiteSettings>,
): Promise<PageData> {
  const number = pathname === "/" ? 1 : Number(pathname.slice(6));
  if (number < 1 || number > 1000) missing();
  const loadHomePosts = async () => {
    const { pageSize, title, description } = await settings;
    const result = await posts.listPosts({ page: number, pageSize: pageSize ?? 10, sort: "home" });
    if (number > Math.max(1, Math.ceil(result.total / result.pageSize))) missing();
    return { title, description, posts: result };
  };
  const [home, tags, categories, latest] = await Promise.all([
    loadHomePosts(),
    loadAllTaxonomies(posts, "tags"),
    loadAllTaxonomies(posts, "categories"),
    loadAllPosts(posts),
  ]);
  return { kind: "home", ...home, number, tags, categories, totalWords: countWords(latest) };
}

async function loadTaxonomyPage(
  kind: "tags" | "categories",
  encodedValue: string,
  posts: SiteQueries,
): Promise<PageData> {
  const value = decode(encodedValue).toLowerCase();
  const [taxonomies, latest] = await Promise.all([loadAllTaxonomies(posts, kind), loadAllPosts(posts)]);
  const found = taxonomies.find((item) => item.name.toLowerCase() === value || item.slug.toLowerCase() === value);
  if (!found) return missing();
  const filteredPosts = latest.filter((post) => post[kind].some((item) => item.slug === found.slug));
  return {
    kind: "taxonomy",
    title: found.name,
    description: `${found.name} 下的公开文章。`,
    taxonomy: found,
    posts: filteredPosts,
    totalWords: countWords(latest),
  };
}

async function loadPostPage(encodedSlug: string, posts: SiteQueries): Promise<PageData> {
  const [post, latest] = await Promise.all([posts.getPost(decode(encodedSlug)), loadAllPosts(posts)]);
  const index = latest.findIndex((item) => item.slug === post.slug);
  return {
    kind: "post",
    title: post.title,
    description: post.summary ?? extractTextDescription(post.contentHtml),
    post,
    totalWords: countWords(latest),
    previous: index > 0 ? latest[index - 1] ?? null : null,
    next: index >= 0 ? latest[index + 1] ?? null : null,
  };
}

function errorStatus(error: unknown): unknown {
  if (typeof error !== "object" || error === null || !("status" in error)) return undefined;
  return error.status;
}

/**
 * 按公开路径并行加载页面数据，404 和 400 错误转换为站内 404 页面数据。
 * @param path 当前请求路径，可带查询串或片段。
 * @param posts 文章查询接口。
 * @param site 独立页面、友链和项目查询接口。
 * @param settings 已加载的站点设置或其 Promise。
 * @returns 对应路由类型的页面数据。
 * @throws {HttpError} 响应无法解析为 JSON、分页信息无效或上游返回 400 和 404 以外的错误时抛出。
 */
export async function loadSitePage(
  path: string,
  posts: SiteQueries,
  site: SiteContentQueries,
  settings: SiteSettings | Promise<SiteSettings>,
): Promise<PageData> {
  const withPosts = async <T>(content: T | Promise<T>) => {
    const [data, latest] = await Promise.all([content, loadAllPosts(posts)]);
    return { data, latest, totalWords: countWords(latest) };
  };

  try {
    const rawPathname = path.split(/[?#]/)[0] ?? "/";
    const pathname = rawPathname.replace(/\/+$/, "") || "/";
    if (pathname === "/" || /^\/page\/\d+$/.test(pathname)) return await loadHomePage(pathname, posts, settings);
    if (pathname === "/archives") {
      const latest = await loadAllPosts(posts);
      return { kind: "archives", title: "归档", description: "按时间回顾所有公开文章。", posts: latest, totalWords: countWords(latest) };
    }
    if (pathname === "/tags") {
      const { data: tags, totalWords } = await withPosts(loadAllTaxonomies(posts, "tags"));
      return { kind: "tags", title: "标签", description: "通过标签发现文章。", tags, totalWords };
    }

    const taxonomyMatch = pathname.match(/^\/(tags|categories)\/([^/]+)$/);
    if (taxonomyMatch) {
      const kind = taxonomyMatch[1] === "tags" ? "tags" : "categories";
      return await loadTaxonomyPage(kind, taxonomyMatch[2] ?? "", posts);
    }
    const articleMatch = pathname.match(/^\/posts\/([^/]+)$/);
    if (articleMatch) return await loadPostPage(articleMatch[1] ?? "", posts);
    if (pathname === "/projects") {
      const { data: items, totalWords } = await withPosts(site.listProjects());
      return { kind: "projects", title: "项目", description: "这些是我创建或参与的项目，如果你感兴趣不妨去给个 Star。", items, totalWords };
    }
    if (pathname === "/about") {
      const { data: page, totalWords } = await withPosts(site.getAbout());
      return {
        kind: "about",
        title: page?.title ?? "自述",
        description: page?.description ?? "这是一份站长的自述报告，请查收。",
        page,
        headings: headingsFromHtml(page?.contentHtml ?? ""),
        totalWords,
      };
    }
    if (pathname === "/friends") {
      const { data: items, totalWords } = await withPosts(site.listFriends());
      return { kind: "friends", title: "朋友们", description: "我的小伙伴们和一些有趣的站点。", items, applicationHtml: "", totalWords };
    }
    return missing();
  } catch (error) {
    const status = errorStatus(error);
    if (status === 404 || status === 400) {
      return { kind: "notfound", title: "404", description: "这里没有你要找的页面。" };
    }
    throw error;
  }
}
