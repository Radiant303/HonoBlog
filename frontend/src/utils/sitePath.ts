// Vue Router 的普通重复参数会漏掉 /missing//page 这样的空路径段。
// 两端都要接收多段未知路径，已注册的 /posts/:slug 等路由仍优先匹配。
export const unmatchedPath = ":pathMatch(.*)*";

export function pathWithoutQueryOrHash(path: string): string {
  return path.split("?", 1)[0]?.split("#", 1)[0] ?? "";
}

export function withoutTrailingSlashes(path: string): string {
  let end = path.length;
  while (end > 0 && path[end - 1] === "/") end--;
  return path.slice(0, end);
}

export function siteBaseUrl(origin: string): string {
  return origin.endsWith("/") ? origin.slice(0, -1) : origin;
}

export function isAdminPath(path: string): boolean {
  return path === "/admin" || path === "/admin.html" || path.startsWith("/admin/");
}
