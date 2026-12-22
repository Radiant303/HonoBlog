import { Hono, type Context } from "hono";
import { AppError } from "../common/common";
import { assertSameOrigin, type AuthService, jsonBody } from "../services/auth";
import type { ModelConfigService } from "../services/models";
import type { AdminPostService } from "../services/posts/admin";
import type { ModelConfigInput } from "../common/models";
import { clientIp } from "./client-ip";

export function createAdminRoutes(auth: AuthService, posts: AdminPostService, models: ModelConfigService, operations?: import("../services/operations").Operations): Hono {
  const routes = new Hono();
  routes.use("*", async (context, next) => {
    context.set("adminUser", auth.requireAdmin(context.req.header("cookie")));
    await next();
    context.header("cache-control", "no-store");
  });
  const write = async (context: Context) => {
    assertSameOrigin(context.req);
    return jsonBody(context.req);
  };
  const id = (value: string | undefined) => {
    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < 1) throw new AppError("INVALID_ARGUMENT", "文章 ID 无效。", 400);
    return parsed;
  };
  const page = (value: string | undefined, fallback: number, maximum: number) => {
    const parsed = value === undefined ? fallback : Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > maximum) throw new AppError("INVALID_ARGUMENT", "分页参数无效。", 400);
    return parsed;
  };
  const actor = (context: { get(name: "adminUser"): { id: number } }) => context.get("adminUser").id;
  routes.put('/oauth', async c => c.json(auth.saveOAuthConfig(await write(c), actor(c))));
  if (operations) {
    const { comments, management, overview, logs } = operations;
    routes.get('/log-retention', c => c.json(logs.read()));
    routes.put('/log-retention', async c => c.json(logs.save(await write(c), actor(c))));
    routes.get('/overview', c => c.json(overview.read(c.req.query('range'))));
    routes.get('/usage-logs', c => c.json(overview.usage(c.req.query())));
    routes.get('/overview/chat', c => c.json(overview.chatReaders(c.req.query())));
    for (const kind of ['friends','projects'] as const) {
      routes.get(`/${kind}`, c => c.json(management.listLinks(kind,c.req.query())));
      routes.post(`/${kind}`, async c => c.json(management.saveLink(kind,null,await write(c),actor(c)),201));
      routes.put(`/${kind}/:id`, async c => c.json(management.saveLink(kind,Number(c.req.param('id')),await write(c),actor(c))));
      routes.patch(`/${kind}/:id`, async c => c.json(management.changeLink(kind,Number(c.req.param('id')),await write(c),actor(c))));
      routes.delete(`/${kind}/:id`, async c => c.json(management.changeLink(kind,Number(c.req.param('id')),await write(c),actor(c),true)));
    }
    routes.get('/pages/about', c => c.json(management.getAbout()));
    routes.put('/pages/about', async c => c.json(await management.saveAbout(await write(c),actor(c))));
    routes.get('/settings', c => c.json({...management.getSettings(),oauth:auth.oauthStatus()}));
    routes.put('/settings', async c => c.json(management.saveSettings(await write(c),actor(c))));
    routes.get('/comments', c => c.json(comments.admin(c.req.query())));
    routes.get('/comments/pending', c => c.json(comments.pending()));
    routes.post('/comments/review', async c => c.json(comments.review(await write(c),actor(c))));
  }
  routes.get("/posts", (context) => {
    const query = context.req.query(), status = query.status;
    if (query.trash !== undefined && query.trash !== "1") throw new AppError("INVALID_ARGUMENT", "回收站参数无效。", 400);
    if (status && !["draft", "published"].includes(status)) throw new AppError("INVALID_ARGUMENT", "发布状态无效。", 400);
    return context.json(posts.list({ page: page(query.page, 1, 1000), pageSize: page(query.pageSize, 10, 100),
      trash: query.trash === "1", title: posts.filterText(query.title, "title"), content: posts.filterText(query.content, "content"),
      tags: posts.filterText(query.tags, "tags"), category: posts.filterText(query.category, "category"),
      from: posts.filterText(query.from, "from"), to: posts.filterText(query.to, "to"), status: status as "draft" | "published" | undefined }));
  });
  routes.get("/posts/:id", (context) => context.json({ post: posts.get(id(context.req.param("id"))) }));
  routes.post("/posts/:id/restore", async c => {
    const body = await write(c);
    return c.json(posts.trashAction(id(c.req.param("id")), posts.version(body), actor(c), "restore", body.slug, clientIp(c)));
  });
  routes.delete("/posts/:id/permanent", async c => {
    const body = await write(c);
    return c.json(posts.trashAction(id(c.req.param("id")), posts.version(body), actor(c), "purge"));
  });
  routes.post("/posts", async (context) => {
    const body = await write(context), status = posts.status(body);
    const input = posts.postInput(body), ip = clientIp(context);
    const post = status === "draft" ? await posts.write.createDraft(input, ip) : await posts.write.createPublished(input, ip);
    posts.audit(actor(context), `posts.${status === "draft" ? "create_draft" : "publish"}`, post.id, post.version);
    return context.json({ post }, 201);
  });
  routes.put("/posts/:id", async (context) => {
    const body = await write(context), status = posts.status(body), postId = id(context.req.param("id"));
    const input = posts.postInput(body);
    const post = await posts.write.editPost(postId, input, posts.version(body), status, clientIp(context));
    posts.audit(actor(context), `posts.${status === "draft" ? "save_draft" : "update"}`, post.id, post.version);
    return context.json({ post });
  });
  routes.post("/posts/:id/publish", async (context) => {
    const body = await write(context), post = posts.write.publishPost(id(context.req.param("id")), posts.version(body), clientIp(context));
    posts.audit(actor(context), "posts.publish", post.id, post.version);
    return context.json({ post });
  });
  routes.post("/posts/:id/unpublish", async (context) => {
    const body = await write(context), post = posts.write.unpublishPost(id(context.req.param("id")), posts.version(body), clientIp(context));
    posts.audit(actor(context), "posts.unpublish", post.id, post.version);
    return context.json({ post });
  });
  routes.delete("/posts/:id", async (context) => {
    const body = await write(context), post = posts.write.softDeletePost(id(context.req.param("id")), posts.version(body));
    posts.audit(actor(context), "posts.delete", post.id, post.version);
    return context.json({ post });
  });
  routes.post("/posts/bulk-delete", async (context) => {
    const body = await write(context);
    return context.json(posts.bulkDelete(body.items, actor(context)));
  });
  routes.get("/taxonomies", (context) => context.json(posts.taxonomies()));
  routes.delete("/categories/:id", async (context) => {
    await write(context);
    return context.json(posts.deleteCategory(Number(context.req.param("id")), actor(context)));
  });
  routes.post("/preview", async (context) => {
    const body = await write(context);
    return context.json(await posts.preview(body.contentMarkdown));
  });
  routes.get("/model-config", (context) => context.json(models.get()));
  routes.post("/model-config/models", async (context) => {
    const body = await write(context);
    return context.json(await models.list(body as unknown as ModelConfigInput));
  });
  routes.put("/model-config", async (context) => {
    const body = await write(context);
    return context.json(models.save(body as unknown as ModelConfigInput, actor(context)));
  });
  return routes;
}

declare module "hono" {
  interface ContextVariableMap { adminUser: { id: number; role: "admin" | "user" } }
}
