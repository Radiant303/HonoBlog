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
