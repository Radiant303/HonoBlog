export type PostStatus = "draft" | "published";
export type PostSort = "latest" | "home";
export type SearchScope = "all" | "title" | "summary" | "content";
export type MatchedField = Exclude<SearchScope, "all">;

export interface TaxonomyInput {
  name: string;
  slug?: string;
}

export interface TaxonomyRecord {
  id: number;
  name: string;
  slug: string;
}

export interface PublicTaxonomy {
  name: string;
  slug: string;
}

export interface TaxonomyListItem extends PublicTaxonomy {
  postCount: number;
  url: string;
}

export interface PostWriteInput {
  slug: string;
  title: string;
  summary?: string | null;
  cover?: string | null;
  contentMarkdown: string;
  date: string;
  lastMod?: string | null;
  sticky?: number;
  comments?: boolean;
  tags?: TaxonomyInput[];
  categories?: TaxonomyInput[];
}

export interface PostRecord {
  id: number;
  slug: string;
  title: string;
  summary: string | null;
  cover: string | null;
  contentMarkdown: string;
  contentText: string;
  contentHtml: string;
  wordCount: number;
  readingMinutes: number;
  status: PostStatus;
  date: string;
  lastMod: string | null;
  sticky: number;
  comments: boolean;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  version: number;
  tags: TaxonomyRecord[];
  categories: TaxonomyRecord[];
}

export interface PublicPostItem {
  slug: string;
  title: string;
  url: string;
  date: string;
  lastMod: string | null;
  summary: string | null;
  cover: string | null;
  sticky: number;
  comments: boolean;
  wordCount: number;
  readingMinutes: number;
  version: number;
  tags: PublicTaxonomy[];
  categories: PublicTaxonomy[];
}

export interface PublicHeading {
  id: string;
  text: string;
  depth: number;
}

export interface PublicPostDetail extends PublicPostItem {
  contentHtml: string;
  headings: PublicHeading[];
}

export interface PublicPostSearchItem extends PublicPostItem {
  matchedFields: MatchedField[];
  snippet: string;
  matchOffset: number | null;
}

export interface PagedResult<Item> {
  items: Item[];
  page: number;
  pageSize: number;
  total: number;
  hasMore: boolean;
}

export interface PostListQuery {
  page: number;
  pageSize: number;
  sort: PostSort;
  tag?: string;
  category?: string;
}

export interface AdminPostFilters {
  /** 页码。管理路由接受 1～1000 的整数，省略时传入 1。 */
  page: number;
  /** 每页条数。管理路由接受 1～100 的整数，省略时传入 10。 */
  pageSize: number;
  /** 可选标题搜索词，使用字面匹配，省略或空字符串时不过滤。 */
  title?: string;
  /** 可选正文搜索词，使用字面匹配，省略或空字符串时不过滤。 */
  content?: string;
  /** 可选标签名称搜索词，按名称子串忽略大小写匹配，省略或空字符串时不过滤。 */
  tags?: string;
  /** 可选发布状态筛选，只接受 draft 或 published，省略时不按状态过滤。 */
  status?: PostStatus;
  /** 可选分类名称或 slug，忽略大小写匹配，省略或空字符串时不过滤。 */
  category?: string;
  /** 可选起始时间 ISO 字符串，按更新时间或删除时间包含边界过滤。 */
  from?: string;
  /** 可选结束时间 ISO 字符串，按更新时间或删除时间包含边界过滤。 */
  to?: string;
  /** 是否查询回收站，默认 `false` 或未传时查询未删除文章。 */
  trash?: boolean;
}

export interface TaxonomyListQuery {
  page: number;
  pageSize: number;
  keyword?: string;
}

export interface PostSearchQuery {
  page: number;
  pageSize: number;
  query: string;
  scope: SearchScope;
  tag?: string;
  category?: string;
}

export interface PublicPostText {
  slug: string;
  title: string;
  url: string;
  version: number;
  contentText: string;
}
