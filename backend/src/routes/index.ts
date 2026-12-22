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

import { assertSameOrigin, jsonBody } from "./request";
import { createCommentRoutes } from "./comments";
import type { Operations } from "../services/operations";

export interface PrivateServices { auth: AuthService; adminPosts: AdminPostService; models: ModelConfigService; operations?: Operations; }

export function createApiRoutes(
  healthService: HealthService,
  postQueryService?: PostQueryService,
  siteQueryService?: SiteQueryService,
  privateServices?: PrivateServices,
  chat?: { service: ChatService; auth: AuthService },
): Hono {
  const routes = new Hono();
  routes.route("/chat", createChatRoutes(chat?.service, chat?.auth));

  routes.get("/health", (context) => {
    return context.json(healthService.check(context.get("requestId")));
  });
  if (postQueryService) routes.route("/public", createPublicRoutes(postQueryService, siteQueryService));
  if (privateServices) {
    routes.route("/auth", createAuthRoutes(privateServices.auth));
    const { auth, adminPosts, models, operations } = privateServices;
    if (operations) {
      routes.route('/comments', createCommentRoutes(auth, operations.comments));
      routes.post('/public/views',async c=>{
        assertSameOrigin(c.req);
        const visitor=auth.visitor(c.req.header('cookie'));
        operations.overview.record(await jsonBody(c.req),visitor.key);
        if (visitor.cookie) c.header('set-cookie',visitor.cookie);
        c.header('cache-control','private, no-store');
        return c.json({ok:true});
      });
    }
    routes.route("/admin", createAdminRoutes({ auth, posts: adminPosts, models, operations }));
  }

  return routes;
}
