import { AppError } from "../../common/common";
import type {
  MatchedField,
  PagedResult,
  PostListQuery,
  PostRecord,
  PostSearchQuery,
  PublicPostDetail,
  PublicPostItem,
  PublicPostSearchItem,
  PublicPostText,
  PublicTaxonomy,
  TaxonomyListItem,
  TaxonomyListQuery,
} from "../../common/posts";
import { PostRepository, type TaxonomyKind } from "../../database/posts";
import { extractHeadings } from "../markdown";
import {
  assertInteger,
  literalOffset,
  normalizePostSlug,
  snippetAtOffset,
  truncateCodePoints,
} from "../../utils/text";

function publicTaxonomy(item: { name: string; slug: string }): PublicTaxonomy {
  return { name: item.name, slug: item.slug };
}

export function toPublicPostItem(post: PostRecord): PublicPostItem {
  return {
    slug: post.slug,
    title: post.title,
    url: `/posts/${post.slug}`,
    date: post.date,
    lastMod: post.lastMod,
    summary: post.summary === null ? null : truncateCodePoints(post.summary, 160),
    cover: post.cover,
    sticky: post.sticky,
    comments: post.comments,
    wordCount: post.wordCount,
    readingMinutes: post.readingMinutes,
    version: post.version,
    tags: post.tags.map(publicTaxonomy),
    categories: post.categories.map(publicTaxonomy),
  };
}

function paged<Item>(
  items: Item[],
  page: number,
  pageSize: number,
  total: number,
): PagedResult<Item> {
  return { items, page, pageSize, total, hasMore: page * pageSize < total };
}

export class PostQueryService {
  constructor(private readonly posts: PostRepository) {}

  listPosts(query: PostListQuery): PagedResult<PublicPostItem> {
    const result = this.posts.listPublic(query);
    return paged(
      result.posts.map(toPublicPostItem),
      query.page,
      query.pageSize,
      result.total,
    );
  }

  getPost(slugInput: string): PublicPostDetail {
    const slug = normalizePostSlug(slugInput);
    const post = this.posts.getPublicBySlug(slug);
    if (!post) throw new AppError("NOT_FOUND", "文章不存在或未公开。", 404);
    return { ...toPublicPostItem(post), contentHtml: post.contentHtml,
      headings: extractHeadings(post.contentHtml) };
  }

  listTaxonomies(
    kind: TaxonomyKind,
    query: TaxonomyListQuery,
  ): PagedResult<TaxonomyListItem> {
    const result = this.posts.listPublicTaxonomies(kind, query);
    return paged(
      result.items.map((item) => ({
        name: item.name,
        slug: item.slug,
        postCount: item.postCount,
        url: `/${kind === "tags" ? "tags" : "categories"}/${item.slug}`,
      })),
      query.page,
      query.pageSize,
      result.total,
    );
  }

  searchPosts(query: PostSearchQuery): PagedResult<PublicPostSearchItem> {
    const result = this.posts.searchPublic(query);
    const { scope, query: term } = query;
    const searchTitle = scope === "all" || scope === "title";
    const searchSummary = scope === "all" || scope === "summary";
    const searchContent = scope === "all" || scope === "content";
    const items = result.posts.map((post) => {
      const titleOffset = searchTitle ? literalOffset(post.title, term) : -1;
      const summaryOffset = searchSummary && post.summary ? literalOffset(post.summary, term) : -1;
      const contentOffset = searchContent ? literalOffset(post.contentText, term) : -1;
      const matchedFields: MatchedField[] = [];
      if (titleOffset >= 0) matchedFields.push("title");
      if (summaryOffset >= 0) matchedFields.push("summary");
      if (contentOffset >= 0) matchedFields.push("content");

      // 命中字段按标题、摘要、正文排列，片段优先展示正文中的上下文。
      let snippet: string;
      if (contentOffset >= 0) {
        snippet = snippetAtOffset(post.contentText, contentOffset);
      } else if (titleOffset >= 0) {
        snippet = snippetAtOffset(post.title, titleOffset);
      } else {
        const summary = post.summary ?? "";
        snippet = snippetAtOffset(summary, searchSummary ? summaryOffset : literalOffset(summary, term));
      }
      return {
        ...toPublicPostItem(post),
        matchedFields,
        snippet,
        matchOffset: contentOffset >= 0 ? contentOffset : null,
      };
    });
    return paged(items, query.page, query.pageSize, result.total);
  }

  readPostText(slugInput: string, expectedVersion?: number): PublicPostText {
    const slug = normalizePostSlug(slugInput);
    const post = this.posts.getPublicBySlug(slug);
    if (!post) throw new AppError("NOT_FOUND", "文章不存在或未公开。", 404);
    if (expectedVersion !== undefined) {
      assertInteger(expectedVersion, "version", 1, Number.MAX_SAFE_INTEGER);
      if (post.version !== expectedVersion) {
        throw new AppError("STALE_VERSION", "文章版本已变化，请重新读取。", 409);
      }
    }
    return {
      slug: post.slug,
      title: post.title,
      url: `/posts/${post.slug}`,
      version: post.version,
      contentText: post.contentText,
    };
  }

}
