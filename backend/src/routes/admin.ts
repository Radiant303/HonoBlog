import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { AppError } from "../common/common";
import type { AdminPostFilters, PostWriteInput } from "../common/posts";
import type { AuthService } from "../services/auth";
import type { ModelConfigService } from "../services/models";
import type { AdminPostService } from "../services/posts/admin";
import type { Operations } from "../services/operations";
import { assertInteger, assertText } from "../utils/text";
import { clientIp } from "./client-ip";
import { positiveIdParam, readWriteJson } from "./request";

export interface AdminRoutesOptions {
  auth: AuthService;
  posts: AdminPostService;
  models: ModelConfigService;
  /** 扩展运营服务，提供时挂载设置、友链、评论和统计等管理路由；省略时不注册这些路由。 */
  operations?: Operations;
}

function adminActor(context: Context): number {
  return context.get("adminUser").id;
}

function parsePostId(context: Context): number {
  return positiveIdParam(context.req.param("id"), "文章 ID");
}

function parseAdminPageNumber(value: string | undefined, fallback: number, maximum: number): number {
  const parsed = value === undefined ? fallback : Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > maximum) {
    throw new AppError("INVALID_ARGUMENT", "分页参数无效。", 400);
  }
  return parsed;
}

function parsePostInput(body: Record<string, unknown>): PostWriteInput {
  const post = body.post;
  if (!post || typeof post !== "object" || Array.isArray(post)) {
    throw new AppError("INVALID_ARGUMENT", "post 必须是文章对象。", 400);
  }
  return post as PostWriteInput;
}

function parsePostStatus(body: Record<string, unknown>): "draft" | "published" {
  if (body.status !== "draft" && body.status !== "published") {
    throw new AppError("INVALID_ARGUMENT", "status 只能是 draft 或 published。", 400);
  }
  return body.status;
}

function parseVersion(body: Record<string, unknown>): number {
  if (body.version === undefined) throw new AppError("INVALID_ARGUMENT", "version 必须是正整数。", 400);
  return assertInteger(body.version, "version", 1, Number.MAX_SAFE_INTEGER);
}

function parseOptionalFilterText(value: unknown, field: string): string | undefined {
  if (typeof value !== "string" || value.trim() === "") return undefined;
  return assertText(value, field, 200);
}

function parseAdminPostListFilters(query: Record<string, string | undefined>): AdminPostFilters {
  const status = query.status;
  if (query.trash !== undefined && query.trash !== "1") {
    throw new AppError("INVALID_ARGUMENT", "回收站参数无效。", 400);
  }
  if (status && !["draft", "published"].includes(status)) {
    throw new AppError("INVALID_ARGUMENT", "发布状态无效。", 400);
  }
  return {
    page: parseAdminPageNumber(query.page, 1, 1000),
    pageSize: parseAdminPageNumber(query.pageSize, 10, 100),
    trash: query.trash === "1",
    title: parseOptionalFilterText(query.title, "title"),
    content: parseOptionalFilterText(query.content, "content"),
    tags: parseOptionalFilterText(query.tags, "tags"),
    category: parseOptionalFilterText(query.category, "category"),
    from: parseOptionalFilterText(query.from, "from"),
    to: parseOptionalFilterText(query.to, "to"),
    status: status as "draft" | "published" | undefined,
  };
}

function registerOperationsRoutes(routes: Hono, auth: AuthService, operations: Operations): void {
  const { comments, management, overview, logs, transfer } = operations;
  const limitArchive = bodyLimit({
    maxSize: 32 * 1024 * 1024,
    onError: () => { throw new AppError("FILE_TOO_LARGE", "导入文件不能超过 32 MB。", 413); },
  });
  routes.get("/data/export", (context) => {
    const file = transfer.exportContent(adminActor(context), context.req.query("include"));
    context.header("content-disposition", `attachment; filename="honoblog-${file.exportedAt.slice(0, 10)}.json"`);
    return context.json(file);
  });
  routes.post("/data/preview", limitArchive, async (context) => {
    return context.json(transfer.preview(await readWriteJson(context.req)));
  });
  routes.post("/data/import", limitArchive, async (context) => {
    const body = await readWriteJson(context.req);
    return context.json(await transfer.importContent(body, adminActor(context), context.req.header("x-import-preview")));
  });

  routes.get("/log-retention", (context) => context.json(logs.read()));
  routes.put("/log-retention", async (context) => {
    return context.json(await logs.save(await readWriteJson(context.req), adminActor(context)));
  });

  routes.get("/overview", (context) => context.json(overview.read(context.req.query("range"))));
  routes.get("/usage-logs", (context) => context.json(overview.usage(context.req.query())));
  routes.get("/overview/chat", (context) => context.json(overview.chatReaders(context.req.query())));

  for (const kind of ["friends", "projects"] as const) {
    const idLabel = kind === "friends" ? "友链 ID" : "项目 ID";
    routes.get(`/${kind}`, (context) => context.json(management.listLinks(kind, context.req.query())));
    routes.post(`/${kind}`, async (context) => {
      const body = await readWriteJson(context.req);
      return context.json(management.saveLink(kind, null, body, adminActor(context)), 201);
    });
    routes.put(`/${kind}/:id`, async (context) => {
      const body = await readWriteJson(context.req);
      const linkId = positiveIdParam(context.req.param("id"), idLabel);
      return context.json(management.saveLink(kind, linkId, body, adminActor(context)));
    });
    routes.patch(`/${kind}/:id`, async (context) => {
      const body = await readWriteJson(context.req);
      const linkId = positiveIdParam(context.req.param("id"), idLabel);
      return context.json(management.changeLink(kind, linkId, body, adminActor(context)));
    });
    routes.delete(`/${kind}/:id`, async (context) => {
      const body = await readWriteJson(context.req);
      const linkId = positiveIdParam(context.req.param("id"), idLabel);
      return context.json(management.changeLink(kind, linkId, body, adminActor(context), true));
    });
  }

  routes.get("/pages/about", (context) => context.json(management.getAbout()));
  routes.put("/pages/about", async (context) => {
    return context.json(await management.saveAbout(await readWriteJson(context.req), adminActor(context)));
  });
  routes.get("/settings", (context) => {
    return context.json({ ...management.getSettings(), oauth: auth.oauthStatus() });
  });
  routes.put("/settings", async (context) => {
    return context.json(management.saveSettings(await readWriteJson(context.req), adminActor(context)));
  });
  routes.get("/comments", (context) => context.json(comments.admin(context.req.query())));
  routes.get("/comments/pending", (context) => context.json(comments.pending()));
  routes.post("/comments/review", async (context) => {
    return context.json(comments.review(await readWriteJson(context.req), adminActor(context)));
  });
}

function registerPostAdminRoutes(routes: Hono, posts: AdminPostService): void {
  routes.get("/posts", (context) => {
    return context.json(posts.list(parseAdminPostListFilters(context.req.query())));
  });
  routes.get("/posts/:id", (context) => context.json({ post: posts.get(parsePostId(context)) }));
  routes.post("/posts/:id/restore", async (context) => {
    const body = await readWriteJson(context.req);
    const postId = parsePostId(context);
    const version = parseVersion(body);
    return context.json(posts.trashAction(postId, version, adminActor(context), "restore", body.slug, clientIp(context)));
  });
  routes.delete("/posts/:id/permanent", async (context) => {
    const body = await readWriteJson(context.req);
    const postId = parsePostId(context);
    const version = parseVersion(body);
    return context.json(posts.trashAction(postId, version, adminActor(context), "purge"));
  });
  routes.post("/posts", async (context) => {
    const body = await readWriteJson(context.req);
    const status = parsePostStatus(body);
    const input = parsePostInput(body);
    const ip = clientIp(context);
    const post = status === "draft" ? await posts.write.createDraft(input, ip) : await posts.write.createPublished(input, ip);
    posts.audit(adminActor(context), `posts.${status === "draft" ? "create_draft" : "publish"}`, post.id, post.version);
    return context.json({ post }, 201);
  });
  routes.put("/posts/:id", async (context) => {
    const body = await readWriteJson(context.req);
    const status = parsePostStatus(body);
    const postId = parsePostId(context);
    const input = parsePostInput(body);
    const version = parseVersion(body);
    const post = await posts.write.editPost(postId, input, version, status, clientIp(context));
    posts.audit(adminActor(context), `posts.${status === "draft" ? "save_draft" : "update"}`, post.id, post.version);
    return context.json({ post });
  });
  routes.post("/posts/:id/publish", async (context) => {
    const body = await readWriteJson(context.req);
    const postId = parsePostId(context);
    const version = parseVersion(body);
    const post = posts.write.publishPost(postId, version, clientIp(context));
    posts.audit(adminActor(context), "posts.publish", post.id, post.version);
    return context.json({ post });
  });
  routes.post("/posts/:id/unpublish", async (context) => {
    const body = await readWriteJson(context.req);
    const postId = parsePostId(context);
    const version = parseVersion(body);
    const post = posts.write.unpublishPost(postId, version, clientIp(context));
    posts.audit(adminActor(context), "posts.unpublish", post.id, post.version);
    return context.json({ post });
  });
  routes.delete("/posts/:id", async (context) => {
    const body = await readWriteJson(context.req);
    const postId = parsePostId(context);
    const version = parseVersion(body);
    const post = posts.write.softDeletePost(postId, version);
    posts.audit(adminActor(context), "posts.delete", post.id, post.version);
    return context.json({ post });
  });
  routes.post("/posts/bulk-delete", async (context) => {
    const body = await readWriteJson(context.req);
    return context.json(posts.bulkDelete(body.items, adminActor(context)));
  });
  routes.get("/taxonomies", (context) => context.json(posts.taxonomies()));
  routes.delete("/categories/:id", async (context) => {
    await readWriteJson(context.req);
    const categoryId = positiveIdParam(context.req.param("id"), "分类 ID");
    return context.json(posts.deleteCategory(categoryId, adminActor(context)));
  });
  routes.post("/preview", async (context) => {
    const body = await readWriteJson(context.req);
    return context.json(await posts.preview(body.contentMarkdown));
  });
}

function registerModelAdminRoutes(routes: Hono, models: ModelConfigService): void {
  routes.get("/model-config", (context) => context.json(models.get()));
  routes.post("/model-config/models", async (context) => {
    const body = await readWriteJson(context.req);
    return context.json(await models.list(body));
  });
  routes.put("/model-config", async (context) => {
    const body = await readWriteJson(context.req);
    return context.json(models.save(body, adminActor(context)));
  });
}

export function createAdminRoutes(options: AdminRoutesOptions): Hono {
  const { auth, posts, models, operations } = options;
  const routes = new Hono();
  routes.use("*", async (context, next) => {
    context.set("adminUser", auth.requireAdmin(context.req.header("cookie")));
    await next();
    context.header("cache-control", "no-store");
  });

  routes.put("/oauth", async (context) => {
    return context.json(auth.saveOAuthConfig(await readWriteJson(context.req), adminActor(context)));
  });
  if (operations) registerOperationsRoutes(routes, auth, operations);
  registerPostAdminRoutes(routes, posts);
  registerModelAdminRoutes(routes, models);
  return routes;
}

declare module "hono" {
  interface ContextVariableMap { adminUser: { id: number; role: "admin" | "user" } }
}
