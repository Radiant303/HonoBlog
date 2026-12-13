import { Hono } from "hono";
import { AppError } from "../common/common";
import type { PostSort, SearchScope } from "../common/posts";
import { PostQueryService } from "../services/posts/query";
import { assertInteger, assertText } from "../utils/text";

interface PublicPage {
  page: number;
  pageSize: number;
}

function page(query: Record<string, string | undefined>, defaultPageSize: number): PublicPage {
  const integer = (value: string | undefined, field: string, fallback: number, maximum: number) => {
    if (value === undefined) return fallback;
    if (!/^\d+$/.test(value)) {
      throw new AppError("INVALID_ARGUMENT", `${field} 必须是整数。`, 400);
    }
    return assertInteger(Number(value), field, 1, maximum);
  };
  return {
    page: integer(query.page, "page", 1, 1000),
    pageSize: integer(query.pageSize, "pageSize", defaultPageSize, 50),
  };
}

function optionalText(value: string | undefined, field: string): string | undefined {
  return value === undefined ? undefined : assertText(value, field, 64);
}

function sort(value: string | undefined): PostSort {
  const result = value ?? "home";
  if (result !== "home" && result !== "latest") {
    throw new AppError("INVALID_ARGUMENT", "sort 只能是 home 或 latest。", 400);
  }
  return result;
}

function scope(value: string | undefined): SearchScope {
  const result = value ?? "all";
  if (!["all", "title", "summary", "content"].includes(result)) {
    throw new AppError("INVALID_ARGUMENT", "scope 参数无效。", 400);
  }
  return result as SearchScope;
}

export function createPublicRoutes(posts: PostQueryService): Hono {
  const routes = new Hono();

  routes.get("/posts", (context) => {
    const query = context.req.query();
    return context.json(
      posts.listPosts({
        ...page(query, 10),
        sort: sort(query.sort),
        tag: optionalText(query.tag, "tag"),
        category: optionalText(query.category, "category"),
      }),
    );
  });

  routes.get("/posts/:slug", (context) => {
    return context.json(posts.getPost(context.req.param("slug")));
  });

  routes.get("/tags", (context) => {
    const query = context.req.query();
    return context.json(
      posts.listTaxonomies("tags", {
        ...page(query, 50),
        keyword: optionalText(query.keyword, "keyword"),
      }),
    );
  });

  routes.get("/categories", (context) => {
    const query = context.req.query();
    return context.json(
      posts.listTaxonomies("categories", {
        ...page(query, 50),
        keyword: optionalText(query.keyword, "keyword"),
      }),
    );
  });

  routes.get("/search", (context) => {
    const query = context.req.query();
    return context.json(
      posts.searchPosts({
        ...page(query, 10),
        query: assertText(query.query, "query", 64),
        scope: scope(query.scope),
        tag: optionalText(query.tag, "tag"),
        category: optionalText(query.category, "category"),
      }),
    );
  });

  return routes;
}
