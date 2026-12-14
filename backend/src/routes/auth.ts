import { Hono } from "hono";
import { AppError } from "../common/common";
import { assertSameOrigin, AuthService, jsonBody } from "../services/auth";

export function createAuthRoutes(auth: AuthService): Hono {
  const routes = new Hono();
  routes.use("*", async (context, next) => { await next(); context.header("cache-control", "no-store"); });
  routes.get("/me", (context) => context.json(auth.me(context.req.header("cookie"))));
  routes.get("/status", (context) => context.json({ configured: auth.configured(), needsSetup: auth.me().needsSetup }));
  routes.post("/github", async (context) => {
    assertSameOrigin(context.req);
    const body = await jsonBody(context.req);
    const result = auth.beginAuthorization(body);
    for (const value of result.cookies) context.header("set-cookie", value, { append: true });
    return context.json({ authorizationUrl: result.authorizationUrl });
  });
  routes.get("/github/callback", async (context) => {
    if (context.req.query("error")) return context.redirect("/admin/login?reason=cancelled", 302);
    try {
      const result = await auth.completeAuthorization({ state: context.req.query("state"),
        code: context.req.query("code"), cookieHeader: context.req.header("cookie") });
      for (const value of result.cookies) context.header("set-cookie", value, { append: true });
      return context.redirect(result.returnTo, 302);
    } catch (error) {
      if (error instanceof AppError && ["OAUTH_INVALID", "GITHUB_AUTH_FAILED", "GITHUB_PROFILE_FAILED"].includes(error.code)) {
        return context.redirect("/admin/login?reason=oauth", 302);
      }
      throw error;
    }
  });
  routes.post("/logout", async (context) => {
    assertSameOrigin(context.req);
    if (context.req.header("content-type")) await jsonBody(context.req);
    context.header("set-cookie", auth.logout(context.req.header("cookie")));
    return context.json({ ok: true });
  });
  return routes;
}
