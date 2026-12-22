import type { Context } from "hono";
import type { AuthService } from "../services/auth";
import type { OverviewService } from "../services/overview";
import { readWriteJson } from "./request";

/**
 * 创建公开页面访问上报处理器，成功后按需签发游客 Cookie。
 * @param auth 提供访客标识签发的认证服务。
 * @param overview 接收访问记录的统计服务。
 * @returns 处理 `POST /public/views` 请求的异步函数。
 */
export function createPublicViewHandler(auth: AuthService, overview: OverviewService) {
  return async (context: Context) => {
    const body = await readWriteJson(context.req);
    const visitor = auth.visitor(context.req.header("cookie"));
    overview.record(body, visitor.key);
    if (visitor.cookie) context.header("set-cookie", visitor.cookie);
    context.header("cache-control", "private, no-store");
    return context.json({ ok: true });
  };
}
