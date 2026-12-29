import { reactive } from "vue";
import { reportView } from './api/views';
import { createSiteApp } from "./create-site";
import type { SiteState } from "./common/types";
import { isAdminPath } from "./utils/sitePath";
import "./styles/main.css";

const serialized = document.getElementById("__HONOBLOG_STATE__")?.textContent;
if (!serialized) throw new Error("缺少公开站点首屏数据。");
const state = reactive(JSON.parse(serialized) as SiteState);
const { app, router, pageTransition } = createSiteApp(state);
await router.isReady();
app.mount("#app");
if (state.page.kind !== 'notfound') void reportView(state.path);
router.afterEach((to,from,failure) => {
  if (!failure && to.path !== from.path && state.page.kind !== 'notfound') void reportView(to.path);
});

document.addEventListener("click", (event) => {
  if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const anchor = (event.target as Element).closest<HTMLAnchorElement>("a[href]");
  if (!anchor || anchor.target && anchor.target !== "_self" || anchor.hasAttribute("download") || anchor.hasAttribute("data-native")) return;
  const target = new URL(anchor.href, location.href);
  if (target.origin !== location.origin || isAdminPath(target.pathname)) return;
  if (target.pathname === location.pathname && target.search === location.search && target.hash) return;
  event.preventDefault();
  pageTransition.begin();
  void router.push(target.pathname + target.search + target.hash);
});
window.addEventListener("popstate", () => pageTransition.cancelActive());
