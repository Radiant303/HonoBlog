import { Hono } from "hono";
import type { HealthService } from "../services";
import type { PostQueryService } from "../services/posts/query";
import { createPublicRoutes } from "./public";
import { createChatRoutes } from "./chat";
import type { ChatService } from "../services/agents/chat";
import type { SiteQueryService } from "../services/site";
import { createAuthRoutes } from "./auth";
import { createAdminRoutes } from "./admin";
import type { AuthService } from "../services/auth";
import type { AdminPostService } from "../services/posts/admin";
import type { ModelConfigService } from "../services/models";

export interface PrivateServices { auth: AuthService; adminPosts: AdminPostService; models: ModelConfigService; }

export function createApiRoutes(
  healthService: HealthService,
  postQueryService?: PostQueryService,
  siteQueryService?: SiteQueryService,
  privateServices?: PrivateServices,
  chatService?: ChatService,
): Hono {
  const routes = new Hono();
  routes.route("/chat", createChatRoutes(chatService));

  routes.get("/health", (context) => {
    return context.json(healthService.check(context.get("requestId")));
  });
  if (postQueryService) routes.route("/public", createPublicRoutes(postQueryService, siteQueryService));
  if (privateServices) {
    routes.route("/auth", createAuthRoutes(privateServices.auth));
    routes.route("/admin", createAdminRoutes(privateServices.auth, privateServices.adminPosts, privateServices.models));
  }

  return routes;
}
