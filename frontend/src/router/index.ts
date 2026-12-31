import { NavigationFailureType, createMemoryHistory, createRouter, createWebHistory, isNavigationFailure } from "vue-router";
import { resolveLocale } from "../common/i18n";
import SiteLayout from "../layouts/SiteLayout.vue";
import HomeView from "../views/site/HomeView.vue";
import ArchivesView from "../views/site/ArchivesView.vue";
import TagsView from "../views/site/TagsView.vue";
import TaxonomyView from "../views/site/TaxonomyView.vue";
import PostView from "../views/site/PostView.vue";
import ProjectsView from "../views/site/ProjectsView.vue";
import AboutView from "../views/site/AboutView.vue";
import FriendsView from "../views/site/FriendsView.vue";
import NotFoundView from "../views/site/NotFoundView.vue";
import type { PageData, SiteState } from "../common/types";
import { applyHead, headFor } from "../utils/seo";
import { createPageTransition } from "../utils/page-transition";
import { unmatchedPath } from "../utils/sitePath";

declare module "vue-router" {
  interface RouteMeta { page?: PageData }
}

export function createSiteRouter(state: SiteState,
  navigate: (path: string, settings: Promise<SiteState["settings"]> | undefined, signal: AbortSignal) => Promise<PageData>,
  pageTransition = createPageTransition(), refresh?: (signal: AbortSignal) => Promise<SiteState["settings"]>) {
  let active: AbortController | undefined;
  const router = createRouter({ history: typeof window === "undefined" ? createMemoryHistory() : createWebHistory(),
    scrollBehavior: pageTransition.scrollBehavior,
    routes: [{ path: "/", component: SiteLayout, children: [
      { path: "", name: "home", component: HomeView }, { path: "page/:number", component: HomeView },
      { path: "archives", component: ArchivesView }, { path: "tags", component: TagsView },
      { path: "tags/:tag", component: TaxonomyView }, { path: "categories/:category", component: TaxonomyView },
      { path: "posts/:slug", component: PostView }, { path: "projects", component: ProjectsView },
      { path: "about", component: AboutView }, { path: "friends", component: FriendsView },
      { path: unmatchedPath, name: "not-found", component: NotFoundView },
    ] }] });
  router.beforeResolve(async (to, from) => {
    if (typeof window !== "undefined" && from.matched.length > 0) {
      active?.abort();
      if (to.path === "/page/1") return { path: "/", replace: true };
      const controller = new AbortController();
      active = controller;
      const { signal } = controller;
      try {
        const pendingSettings = refresh?.(signal).catch(() => state.settings);
        const [settings, page] = await Promise.all([pendingSettings, navigate(to.fullPath, pendingSettings, signal)]);
        if (signal.aborted) return false;
        if (!(await pageTransition.waitLeave())) return false;
        if (signal.aborted) return false;
        if (settings) {
          state.settings = settings;
          const root = document.documentElement;
          root.lang = resolveLocale(settings.language);
          root.dataset.grayDays = String(settings.grayDays !== false);
          root.dataset.reduceMotion = String(!!settings.reduceMotion);
          root.dataset.accent = settings.accent ?? 'random';
          window.dispatchEvent(new Event('site-appearance'));
        }
        to.meta.page = page;
        state.page = page;
        state.path = to.path;
      } catch (error) {
        if (signal.aborted) return false;
        pageTransition.cancelActive();
        throw error;
      } finally {
        // 页面加载失败时，停止同次导航尚未完成的分页查询。
        if (!to.meta.page || to.meta.page.kind === "notfound") controller.abort();
        if (active === controller) active = undefined;
      }
    } else {
      to.meta.page = state.page;
    }
    if (state.page.kind === "notfound" && to.name !== "not-found") {
      return { name: "not-found", params: { pathMatch: to.path.split("/").filter(Boolean) }, replace: true };
    }
    return true;
  });
  router.afterEach((_to, _from, failure) => {
    if (failure) {
      if (isNavigationFailure(failure, NavigationFailureType.duplicated)) {
        active?.abort();
        pageTransition.cancelActive();
      }
      return;
    }
    if (typeof document !== "undefined") applyHead(headFor(state));
  });
  return router;
}
