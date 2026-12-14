import { createSSRApp } from "vue";
import App from "./App.vue";
import type { SiteState } from "./common/types";
import { SITE_STATE_KEY, NOTIFY_KEY, PAGE_TRANSITION_KEY } from "./common/types";
import { createSiteRouter } from "./router";
import { createThemeStore, THEME_KEY } from "./stores/theme";
import { createBrowserQueries, loadSitePage } from "./api/public";
import { createPageTransition } from "./utils/page-transition";

export function createSiteApp(state: SiteState) {
  const app = createSSRApp(App);
  const pageTransition = createPageTransition();
  app.provide(SITE_STATE_KEY, state);
  app.provide(NOTIFY_KEY, (message: string) => window.dispatchEvent(new CustomEvent("site-notify", { detail: message })));
  app.provide(THEME_KEY, createThemeStore());
  app.provide(PAGE_TRANSITION_KEY, pageTransition);
  const router = createSiteRouter(state, async (path) => {
    const queries = createBrowserQueries();
    return loadSitePage(path, queries.posts, queries.site, state.settings);
  }, pageTransition);
  app.use(router);
  return { app, router };
}
