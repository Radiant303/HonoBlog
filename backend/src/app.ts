import { existsSync } from "node:fs";
import { join } from "node:path";
import { Hono, type Context } from "hono";
import { serveStatic } from "@hono/bun";
import { requestId } from "hono/request-id";
import {
  AppError,
  type ApiErrorResponse,
  type ApiErrorStatus,
} from "./common/common";
import { createApiRoutes } from "./routes";
import type { HealthService } from "./services";
import type { PostQueryService } from "./services/posts/query";

export interface CreateAppOptions {
  healthService: HealthService;
  postQueryService?: PostQueryService;
  frontendDist?: string;
}

function errorResponse(
  context: Context,
  code: string,
  message: string,
  status: ApiErrorStatus,
  retryable?: boolean,
): Response {
  const body: ApiErrorResponse = {
    code,
    message,
    requestId: context.get("requestId"),
    ...(retryable === undefined ? {} : { retryable }),
  };
  return context.json(body, status);
}

function notFound(context: Context): Response {
  return errorResponse(context, "NOT_FOUND", "请求的资源不存在。", 404);
}

export function createApp(options: CreateAppOptions): Hono {
  const app = new Hono();

  app.use("*", requestId());
  app.route("/api", createApiRoutes(options.healthService, options.postQueryService));
  app.all("/api/*", notFound);

  app.onError((error, context) => {
    if (error instanceof AppError) {
      return errorResponse(
        context,
        error.code,
        error.message,
        error.status,
        error.retryable,
      );
    }

    console.error(
      JSON.stringify({
        level: "error",
        requestId: context.get("requestId"),
        message: error instanceof Error ? error.message : "Unknown error",
      }),
    );
    return errorResponse(context, "INTERNAL_ERROR", "服务器暂时无法处理请求。", 500, true);
  });

  if (options.frontendDist && existsSync(join(options.frontendDist, "index.html"))) {
    app.use("/*", serveStatic({ root: options.frontendDist }));
    app.get("*", serveStatic({ path: join(options.frontendDist, "index.html") }));
  }

  app.notFound(notFound);
  return app;
}
