import { Hono } from "hono";
import type { HealthService } from "../services";
import type { PostQueryService } from "../services/posts/query";
import type { SiteQueryService } from "../services/site";
import type { AuthService } from "../services/auth";
import type { AdminPostService } from "../services/posts/admin";
import type { ModelConfigService } from "../services/models";
import type { ChatService } from "../services/agents/chat";
import type { Operations } from "../services/operations";
import { createPublicRoutes } from "./public";
import { createChatRoutes } from "./chat";
import { createAuthRoutes } from "./auth";
import { createAdminRoutes } from "./admin";
import { createCommentRoutes } from "./comments";
import { createPublicViewHandler } from "./views";

/**
 * API 路由装配参数。
 * 提供 `postQueryService` 时挂载公开文章路由；同时提供认证、后台文章和模型服务时才挂载认证与后台路由。
 * 只有私有服务齐全且提供 `operations` 时，才额外挂载评论和页面访问上报路由。
 */
export interface ApiRoutesOptions {
  healthService: HealthService;
  postQueryService?: PostQueryService;
  siteQueryService?: SiteQueryService;
  authService?: AuthService;
  adminPostService?: AdminPostService;
  modelConfigService?: ModelConfigService;
  operations?: Operations;
  chatService?: ChatService;
}

export function createApiRoutes(options: ApiRoutesOptions): Hono {
  const {
    healthService,
    postQueryService,
    siteQueryService,
    authService,
    adminPostService,
    modelConfigService,
    operations,
    chatService,
  } = options;

  const routes = new Hono();
  routes.route("/chat", createChatRoutes(chatService, authService));
  routes.get("/health", (context) => context.json(healthService.check(context.get("requestId"))));
  if (postQueryService) routes.route("/public", createPublicRoutes(postQueryService, siteQueryService));

  if (authService && adminPostService && modelConfigService) {
    routes.route("/auth", createAuthRoutes(authService));
    if (operations) {
      routes.route("/comments", createCommentRoutes(authService, operations.comments));
      routes.post("/public/views", createPublicViewHandler(authService, operations.overview));
    }
    routes.route("/admin", createAdminRoutes({
      auth: authService,
      posts: adminPostService,
      models: modelConfigService,
      operations,
    }));
  }

  return routes;
}
