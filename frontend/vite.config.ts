import vue from "@vitejs/plugin-vue";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { defaultClientConditions, loadEnv, type Plugin } from "vite";
import { defineConfig } from "vitest/config";
import siteDefaults from "../shared/site-defaults.json" with { type: "json" };

function siteRenderer(backendOrigin: string): Plugin {
  return { name: "honoblog-public-ssr", transformIndexHtml: {
    order: "pre",
    handler: html => html.replace("__DEFAULT_AVATAR_URL__", siteDefaults.avatar),
  }, configureServer(server) {
    server.middlewares.use(async (request, response, next) => {
      if (request.method !== "GET" || !request.headers.accept?.includes("text/html") || request.url?.startsWith("/api/")) return next();
      try {
        const target = new URL(request.url!, `http://${request.headers.host ?? "localhost"}`);
        if (target.pathname === "/admin" || target.pathname.startsWith("/admin/")) {
          const [authResponse, settings] = await Promise.all([
            fetch(`${backendOrigin}/api/auth/me`, { headers: { cookie: request.headers.cookie ?? "", accept: "application/json" }, cache: "no-store" }),
            fetch(`${backendOrigin}/api/public/settings`).then(response => response.json() as Promise<{ language?: string }>).catch(() => null),
          ]);
          const auth = await authResponse.json() as { user: { role: string } | null };
          if (target.pathname === "/admin/login") {
            if (auth.user?.role === "admin" && !target.searchParams.has("reason")) { response.statusCode = 302; response.setHeader("location", "/admin/posts"); response.end(); return; }
          } else if (!auth.user) {
            response.statusCode = 302; response.setHeader("location", `/admin/login?returnTo=${encodeURIComponent(target.pathname + target.search)}`); response.end(); return;
          } else if (auth.user.role !== "admin") {
            response.statusCode = 302; response.setHeader("location", "/admin/login?reason=forbidden"); response.end(); return;
          }
          const html = await server.transformIndexHtml(request.url!, await readFile(resolve(import.meta.dirname, "admin.html"), "utf8"));
          response.statusCode = 200; response.setHeader("content-type", "text/html; charset=utf-8");
          response.setHeader("cache-control", "no-store");
          response.setHeader("x-robots-tag", "noindex, nofollow");
          response.end(settings?.language === "en-US" ? html.replace('lang="zh-CN"', 'lang="en-US"') : html);
          return;
        }
        const [{ renderSitePage }, { createRemoteQueries }] = await Promise.all([server.ssrLoadModule("/src/entry-server.ts"), server.ssrLoadModule("/src/api/public.ts")]);
        const queries = createRemoteQueries(backendOrigin);
        const result = await renderSitePage({ url: request.url!, origin: `http://${request.headers.host ?? "localhost"}`, ...queries, development: true });
        response.statusCode = result.status;
        response.setHeader("content-type", "text/html; charset=utf-8");
        response.end(result.html);
      } catch (error) {
        server.ssrFixStacktrace(error as Error);
        next(error);
      }
    });
  } };
}

export default defineConfig(({ mode, isSsrBuild }) => {
  const env = loadEnv(mode, ".", "");
  const backendOrigin = env.BACKEND_ORIGIN || "http://127.0.0.1:15565";
  return { plugins: [vue(), siteRenderer(backendOrigin)],
    // Markdown 的 HTML 实体和公式解析器在 Worker 中不能依赖 document。
    resolve: { conditions: ["worker", ...defaultClientConditions] },
    // 开发环境先预构建 Worker 的依赖，避免首次进入编辑器时 Vite 整页刷新。
    optimizeDeps: { include: ["@honoblog/markdown"] },
    worker: { format: "es" },
    // 发布包只携带 dist。将 Vue 等运行依赖打入 SSR 入口，开发服务器仍按默认方式加载。
    ssr: isSsrBuild ? { noExternal: true } : undefined,
    server: { host: "127.0.0.1", port: 5173, proxy: Object.fromEntries(["/api", "/rss.xml", "/sitemap.xml", "/sitemap-index.xml", "/robots.txt"].map((path) => [path, { target: backendOrigin }])) },
    build: {
      target: "es2022",
      copyPublicDir: !isSsrBuild,
      rollupOptions: { input: { main: resolve(import.meta.dirname, "index.html"), admin: resolve(import.meta.dirname, "admin.html") } },
    },
    test: { environment: "happy-dom", include: ["tests/**/*.spec.ts"] },
  };
});
