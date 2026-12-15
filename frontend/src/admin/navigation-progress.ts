import { reactive, type App, type InjectionKey } from "vue";
import { isNavigationFailure, NavigationFailureType, type RouteLocationNormalized, type Router } from "vue-router";

export const NAVIGATION_PROGRESS: InjectionKey<{ run: number; percent: number }> = Symbol("admin-navigation-progress");
export const PROGRESS_FADE = { delay: 1000, duration: 300 };

export function installNavigationProgress(app: App, router: Router) {
  const progress = reactive({ run: 0, percent: 0 });
  app.provide(NAVIGATION_PROGRESS, progress);

  let target: RouteLocationNormalized | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function advance() {
    const remaining = 100 - progress.percent;
    const min = Math.min(10, remaining / 5);
    const max = Math.min(20, remaining / 3);
    const next = progress.percent + min + Math.random() * (max - min + 1);
    if (next < 95) progress.percent = next;
    timer = setTimeout(advance, 1000);
  }

  const offStart = router.beforeEach(to => {
    if (!target) {
      clearTimeout(timer);
      progress.run++;
      progress.percent = 10 + Math.floor(Math.random() * 11);
      timer = setTimeout(advance, 1000);
    }
    target = to;
  });

  function complete() {
    clearTimeout(timer);
    target = undefined;
    progress.percent = 100;
    timer = setTimeout(() => { progress.percent = 0; }, PROGRESS_FADE.delay + PROGRESS_FADE.duration);
  }

  const offFinish = router.afterEach((to, _from, failure) => {
    if (target === to || (target && isNavigationFailure(failure, NavigationFailureType.duplicated))) complete();
  });
  const offError = router.onError((error, to) => {
    if (target === to) complete();
    console.error(error);
  });

  app.onUnmount(() => {
    offStart();
    offFinish();
    offError();
    clearTimeout(timer);
  });
}
