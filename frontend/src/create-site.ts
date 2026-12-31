import { LOCALE_KEY, resolveLocale } from "./common/i18n";
import { computed, createSSRApp } from "vue";
import App from "./App.vue";
import type { SiteState } from "./common/types";
import { SITE_STATE_KEY, PAGE_TRANSITION_KEY } from "./common/types";
import { createSiteRouter } from "./router";
import { createThemeStore, THEME_KEY } from "./stores/theme";
import { createBrowserQueries, loadSitePage } from "./api/public";
import { createPageTransition } from "./utils/page-transition";

export function createSiteApp(state: SiteState) {
  const app = createSSRApp(App);
  const pageTransition = createPageTransition();
  app.provide(SITE_STATE_KEY, state);
  app.provide(LOCALE_KEY, computed(() => resolveLocale(state.settings.language)));
  app.provide(THEME_KEY, createThemeStore());
  app.provide(PAGE_TRANSITION_KEY, pageTransition);
  const router = createSiteRouter(state, (path, settings, signal) => {
    const queries = createBrowserQueries(signal);
    return loadSitePage(path, queries.posts, queries.site, settings ?? state.settings);
  }, pageTransition, async signal => createBrowserQueries(signal).site.getSettings());
  app.use(router);
  return { app, router, pageTransition };
}
