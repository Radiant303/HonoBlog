import { existsSync } from "node:fs";
import { join } from "node:path";
import { Hono, type Context } from "hono";
import { serveStatic } from "@hono/bun";
import { requestId } from "hono/request-id";
import { AppError, type ApiErrorResponse, type ApiErrorStatus } from "./common/common";
import { createApiRoutes } from "./routes";
import type { HealthService } from "./services";
import type { PostQueryService } from "./services/posts/query";
import type { SiteQueryService } from "./services/site";
import type { AuthService } from "./services/auth";
import type { AdminPostService } from "./services/posts/admin";
import type { ModelConfigService } from "./services/models";
import type { ChatService } from "./services/agents/chat";
import { renderRobots, renderRss, renderSitemap, renderSitemapIndex } from "./services/syndication";

export interface SiteRenderContext {
  url: string;
  origin: string;
  posts: PostQueryService;
  site: SiteQueryService;
}
export type SiteRenderer = (context: SiteRenderContext) => Promise<{ html: string; status: number }>;

export interface CreateAppOptions {
  healthService: HealthService;
  postQueryService?: PostQueryService;
  siteQueryService?: SiteQueryService;
  frontendDist?: string;
  renderSite?: SiteRenderer;
  authService?: AuthService;
  adminPostService?: AdminPostService;
  modelConfigService?: ModelConfigService;
  chatService?: ChatService;
  operations?: import("./services/operations").Operations;
  adminHtml?: string;
}

function errorResponse(context: Context, code: string, message: string,
  status: ApiErrorStatus, retryable?: boolean): Response {
  const body: ApiErrorResponse = { code, message, requestId: context.get("requestId"),
    ...(retryable === undefined ? {} : { retryable }) };
  return context.json(body, status);
}

function notFound(context: Context): Response {
  return errorResponse(context, "NOT_FOUND", "请求的资源不存在。", 404);
}

export function createApp(options: CreateAppOptions): Hono {
  const app = new Hono();
  app.use("*", requestId());
  const privateServices = options.authService && options.adminPostService && options.modelConfigService
    ? { auth: options.authService, adminPosts: options.adminPostService, models: options.modelConfigService, operations: options.operations } : undefined;
  const chat = options.chatService && options.authService
    ? { service: options.chatService, auth: options.authService } : undefined;
  app.route("/api", createApiRoutes(options.healthService, options.postQueryService, options.siteQueryService, privateServices, chat));
  app.all("/api/*", notFound);

  app.onError((error, context) => {
    if (error instanceof AppError) return errorResponse(context, error.code, error.message,
      error.status, error.retryable);
    console.error(JSON.stringify({ level: "error", requestId: context.get("requestId"), code: "INTERNAL_ERROR" }));
    return errorResponse(context, "INTERNAL_ERROR", "服务器暂时无法处理请求。", 500, true);
  });

  const { postQueryService: posts, siteQueryService: site } = options;
  if (posts && site) {
    const xml = (body: string) => new Response(body, { headers: { "content-type": "application/xml; charset=utf-8" } });
    app.get("/rss.xml", (context) => xml(renderRss(posts, site, new URL(context.req.url).origin)));
    app.get("/sitemap.xml", (context) => xml(renderSitemap(posts, site, new URL(context.req.url).origin)));
    app.get("/sitemap-index.xml", (context) => xml(renderSitemapIndex(site, new URL(context.req.url).origin)));
    app.get("/robots.txt", (context) => context.text(renderRobots(site, new URL(context.req.url).origin)));
  }

  if (options.authService) {
    const auth = options.authService, html = options.adminHtml;
    const adminResponse = (context: Context) => html ? new Response(html, { headers: {
      "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex, nofollow",
      "referrer-policy": "same-origin" } }) : errorResponse(context, "ADMIN_UNAVAILABLE", "后台资源尚未构建。", 503);
    app.get("/admin/login", (context) => {
      const user = auth.userFromCookies(context.req.header("cookie"));
      if (user?.role === "admin" && !context.req.query("reason")) return context.redirect("/admin", 302);
      return adminResponse(context);
    });
    app.get('/admin.html', context => context.redirect('/admin',302));
    const protectedPage = (context: Context) => {
      const user = auth.userFromCookies(context.req.header("cookie"));
      if (!user) {
        const target = new URL(context.req.url);
        return context.redirect(`/admin/login?returnTo=${encodeURIComponent(target.pathname + target.search)}`, 302);
      }
      if (user.role !== "admin") return context.redirect("/admin/login?reason=forbidden", 302);
      return adminResponse(context);
    };
    app.get('/admin',protectedPage);
    app.get('/admin/*',protectedPage);
  }

  if (options.frontendDist && existsSync(options.frontendDist)) {
    const staticFiles = serveStatic({ root: options.frontendDist });
    app.use("/*", async (context, next) => {
      // The SPA shell is never a public-page response; only SSR owns HTML routes.
      if (context.req.path === "/" || context.req.path.endsWith(".html")) return next();
      return staticFiles(context, next);
    });
  }
  if (options.renderSite && posts && site) {
    app.get("*", async (context) => {
      const target = new URL(context.req.url);
      const rendered = await options.renderSite!({ url: target.pathname + target.search,
        origin: target.origin, posts, site });
      const visitor = rendered.status === 200 && options.operations && options.authService?.visitor(context.req.header('cookie'));
      const headers = new Headers({ 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-cache' });
      if (visitor && visitor.cookie) headers.set('set-cookie',visitor.cookie);
      return new Response(rendered.html, { status: rendered.status, headers });
    });
  } else if (options.frontendDist && existsSync(join(options.frontendDist, "index.html"))) {
    app.get("/", serveStatic({ path: join(options.frontendDist, "index.html") }));
  }
  app.notFound(notFound);
  return app;
}
