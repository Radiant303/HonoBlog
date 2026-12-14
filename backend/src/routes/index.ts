import { Hono } from "hono";
import type { HealthService } from "../services";
import type { PostQueryService } from "../services/posts/query";
import { createPublicRoutes } from "./public";
import type { SiteQueryService } from "../services/site";

export function createApiRoutes(
  healthService: HealthService,
  postQueryService?: PostQueryService,
  siteQueryService?: SiteQueryService,
): Hono {
  const routes = new Hono();

  routes.get("/health", (context) => {
    return context.json(healthService.check(context.get("requestId")));
  });
  if (postQueryService) routes.route("/public", createPublicRoutes(postQueryService, siteQueryService));

  return routes;
}
