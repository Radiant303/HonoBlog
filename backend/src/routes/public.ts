import { Hono } from "hono";
import { AppError } from "../common/common";
import type { PostSort, SearchScope } from "../common/posts";
import type { PostQueryService } from "../services/posts/query";
import type { SiteQueryService } from "../services/site";
import { assertInteger, assertText, isDecimalInteger } from "../utils/text";

interface PageQuery {
  page: number;
  pageSize: number;
}

function parsePageInteger(
  value: string | undefined,
  field: string,
  fallback: number,
  maximum: number,
): number {
  if (value === undefined) return fallback;
  if (!isDecimalInteger(value)) throw new AppError("INVALID_ARGUMENT", `${field} 必须是整数。`, 400);
  return assertInteger(Number(value), field, 1, maximum);
}

function parsePublicPagination(query: Record<string, string | undefined>, defaultPageSize: number): PageQuery {
  return {
    page: parsePageInteger(query.page, "page", 1, 1000),
    pageSize: parsePageInteger(query.pageSize, "pageSize", defaultPageSize, 50),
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

export function createPublicRoutes(posts: PostQueryService, site?: SiteQueryService): Hono {
  const routes = new Hono();

  if (site) {
    routes.get("/settings", (context) => context.json(site.getSettings()));
    routes.get("/projects", (context) => context.json({ items: site.listProjects() }));
    routes.get("/friends", (context) => context.json({ items: site.listFriends() }));
    routes.get("/pages/about", (context) => context.json({ page: site.getAbout() }));
  }

  routes.get("/posts", (context) => {
    const query = context.req.query();
    return context.json(
      posts.listPosts({
        ...parsePublicPagination(query, 10),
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
        ...parsePublicPagination(query, 50),
        keyword: optionalText(query.keyword, "keyword"),
      }),
    );
  });

  routes.get("/categories", (context) => {
    const query = context.req.query();
    return context.json(
      posts.listTaxonomies("categories", {
        ...parsePublicPagination(query, 50),
        keyword: optionalText(query.keyword, "keyword"),
      }),
    );
  });

  routes.get("/search", (context) => {
    const query = context.req.query();
    return context.json(
      posts.searchPosts({
        ...parsePublicPagination(query, 10),
        query: assertText(query.query, "query", 64),
        scope: scope(query.scope),
        tag: optionalText(query.tag, "tag"),
        category: optionalText(query.category, "category"),
      }),
    );
  });

  return routes;
}
