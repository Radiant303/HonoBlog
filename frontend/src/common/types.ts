export interface Taxonomy { name: string; slug: string; }
export interface TaxonomyCount extends Taxonomy { postCount: number; url: string; }
export interface Heading { id: string; text: string; depth: number; }
export interface Post {
  slug: string; title: string; url: string; date: string; lastMod: string | null;
  summary: string | null; cover: string | null; sticky: number; comments: boolean;
  wordCount: number; readingMinutes: number; version: number; tags: Taxonomy[]; categories: Taxonomy[];
}
export interface PostDetail extends Post { contentHtml: string; headings: Heading[]; }
export interface SearchResult extends Post { snippet: string; matchedFields: string[]; matchOffset: number | null; }
export interface Paged<T> { items: T[]; page: number; pageSize: number; total: number; hasMore: boolean; }
export type PostSort = "home" | "latest";
export interface ListQuery { page: number; pageSize: number; sort: PostSort; tag?: string; category?: string; }
export interface TaxonomyQuery { page: number; pageSize: number; keyword?: string; }
export interface Stroke { d: string; width: number; duration: number; filled: boolean }
export interface Signature { mode: 'auto' | 'draw' | 'upload'; paths: Stroke[] }
export interface SiteSettings {
  signature?: Signature; twitter?: string; pageSize?: number; language?: string; accent?: string; grayDays?: boolean; reduceMotion?: boolean;
  title: string; subtitle: string; description: string; url: string | null; author: string;
  avatar: string | null; keywords: string[]; footer: string; startTime: string;
  social: { name: string; url: string; icon?: string; color?: string }[];
  heroName: string; heroBio: string; heroDescription: string; heroQuote: string;
  requireLogin?: boolean; moderateComments?: boolean; friendsComments?: boolean;
  hitokoto: boolean; reward: { alipay: string | null; wechat: string | null }; friendsApplication: string;
}
export interface PageContent { slug: string; title: string; description: string | null; comments: boolean; contentHtml: string; updatedAt: string; }
export interface PublicLink { title: string; description: string | null; link: string; image: string | null; }
export interface SiteQueries {
  listPosts(query: ListQuery): Promise<Paged<Post>> | Paged<Post>;
  getPost(slug: string): Promise<PostDetail> | PostDetail;
  listTaxonomies(kind: "tags" | "categories", query: TaxonomyQuery): Promise<Paged<TaxonomyCount>> | Paged<TaxonomyCount>;
  searchPosts(query: { page: number; pageSize: number; query: string; scope: "all" | "title" | "summary" | "content"; tag?: string; category?: string }): Promise<Paged<SearchResult>> | Paged<SearchResult>;
}
export interface SiteContentQueries {
  getSettings(): Promise<SiteSettings> | SiteSettings;
  getAbout(): Promise<PageContent | null> | PageContent | null;
  listProjects(): Promise<PublicLink[]> | PublicLink[];
  listFriends(): Promise<PublicLink[]> | PublicLink[];
}
export type PageData = { totalWords?: number } & (
  | { kind: "home"; title: string; description: string; number: number; posts: Paged<Post>; tags: TaxonomyCount[]; categories: TaxonomyCount[]; totalWords: number }
  | { kind: "archives"; title: string; description: string; posts: Post[] }
  | { kind: "tags"; title: string; description: string; tags: TaxonomyCount[] }
  | { kind: "taxonomy"; title: string; description: string; taxonomy: TaxonomyCount; posts: Post[] }
  | { kind: "post"; title: string; description: string; post: PostDetail; previous: Post | null; next: Post | null }
  | { kind: "projects"; title: string; description: string; items: PublicLink[] }
  | { kind: "about"; title: string; description: string; page: PageContent | null; headings: Heading[] }
  | { kind: "friends"; title: string; description: string; items: PublicLink[]; applicationHtml: string }
  | { kind: "notfound"; title: string; description: string });
export interface SiteState { path: string; origin: string; page: PageData; settings: SiteSettings; }
export interface HeadMeta { title: string; description: string; keywords: string; author: string; canonical: string; image?: string; noindex: boolean; }
export interface ApiFailure { code: string; message: string; status: number; }
export interface PageTransitionHooks {
  /** 只完成当前导航等待的滚动与焦点，过期页面不能结束新导航。 */
  complete(path: string): boolean;
  cancel(path: string): void;
}
export const SITE_STATE_KEY = Symbol("site-state") as import("vue").InjectionKey<SiteState>;
export const NOTIFY_KEY = Symbol("notify") as import("vue").InjectionKey<(message: string) => void>;
export const PAGE_TRANSITION_KEY = Symbol("page-transition") as import("vue").InjectionKey<PageTransitionHooks>;
