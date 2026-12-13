import { Hono } from "hono";
import type { HealthService } from "../services";

export function createApiRoutes(healthService: HealthService): Hono {
  const routes = new Hono();

  routes.get("/health", (context) => {
    return context.json(healthService.check(context.get("requestId")));
  });

  return routes;
}
