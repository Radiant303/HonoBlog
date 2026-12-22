import { Hono, type Context } from "hono";
import type { AuthService } from "../services/auth";
import type { CommentService } from "../services/comments";
import { clientIp } from "./client-ip";
import { positiveIdParam, readWriteJson } from "./request";

export function createCommentRoutes(auth: AuthService, comments: CommentService) {
  const routes = new Hono();
  routes.use("*", async (context, next) => {
    await next();
    context.header("cache-control", "private, no-store");
  });

  function viewer(context: Context) {
    const header = context.req.header("cookie");
    const { user, needsSetup } = auth.me(header);
    if (user) return { user, needsSetup, actor: `user:${user.id}` };
    const guest = auth.visitor(header);
    if (guest.cookie) context.header("set-cookie", guest.cookie, { append: true });
    return { user, needsSetup, actor: guest.key };
  }

  routes.get("/", (context) => {
    const { user, actor, needsSetup } = viewer(context);
    return context.json(comments.list(context.req.query(), user, actor, needsSetup));
  });
  routes.post("/", async (context) => {
    const body = await readWriteJson(context.req);
    const user = auth.userFromCookies(context.req.header("cookie"));
    return context.json(comments.submit(body, user, clientIp(context)), 201);
  });
  routes.put("/:id/like", async (context) => {
    const body = await readWriteJson(context.req);
    const id = positiveIdParam(context.req.param("id"), "评论 ID");
    return context.json(comments.like(id, body, viewer(context).actor));
  });
  return routes;
}
