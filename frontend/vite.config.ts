import vue from "@vitejs/plugin-vue";
import { loadEnv, type Plugin } from "vite";
import { defineConfig } from "vitest/config";

function siteRenderer(backendOrigin: string): Plugin {
  return { name: "honoblog-public-ssr", configureServer(server) {
    server.middlewares.use(async (request, response, next) => {
      if (request.method !== "GET" || !request.headers.accept?.includes("text/html") || request.url?.startsWith("/api/")) return next();
      try {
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

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, ".", "");
  const backendOrigin = env.BACKEND_ORIGIN || "http://127.0.0.1:3000";
  return { plugins: [vue(), siteRenderer(backendOrigin)],
    server: { host: "127.0.0.1", port: 5173, proxy: Object.fromEntries(["/api", "/rss.xml", "/sitemap.xml", "/sitemap-index.xml", "/robots.txt"].map((path) => [path, { target: backendOrigin, changeOrigin: true }])) },
    build: { target: "es2022" },
    test: { environment: "happy-dom", include: ["tests/**/*.spec.ts"] },
  };
});
