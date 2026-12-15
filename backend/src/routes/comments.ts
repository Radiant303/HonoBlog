import { Hono, type Context } from "hono";
import { assertSameOrigin, jsonBody, type AuthService } from "../services/auth";
import type { CommentService } from "../services/comments";
import { clientIp } from "./client-ip";

export function createCommentRoutes(auth: AuthService, comments: CommentService) {
  const routes = new Hono();
  routes.use("*", async (c, next) => { await next(); c.header("cache-control", "private, no-store"); });
  function viewer(c: Context) {
    const header = c.req.header("cookie"), { user, needsSetup } = auth.me(header);
    if (user) return { user, needsSetup, actor: `user:${user.id}` };
    const guest = auth.visitor(header);
    if (guest.cookie) c.header("set-cookie",guest.cookie,{ append: true });
    return { user, needsSetup, actor: guest.key };
  }
  routes.get("/", c => {
    const { user, actor, needsSetup } = viewer(c);
    return c.json(comments.list(c.req.query(),user,actor,needsSetup));
  });
  routes.post("/", async c => {
    assertSameOrigin(c.req);
    return c.json(comments.submit(await jsonBody(c.req),auth.userFromCookies(c.req.header("cookie")),clientIp(c)),201);
  });
  routes.put("/:id/like", async c => {
    assertSameOrigin(c.req);
    return c.json(comments.like(Number(c.req.param("id")),await jsonBody(c.req),viewer(c).actor));
  });
  return routes;
}
