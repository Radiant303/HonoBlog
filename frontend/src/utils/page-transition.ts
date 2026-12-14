import type { RouterScrollBehavior } from "vue-router";
import type { PageTransitionHooks } from "../common/types";

type ScrollResult = Awaited<ReturnType<RouterScrollBehavior>>;

export function createPageTransition(): PageTransitionHooks & { scrollBehavior: RouterScrollBehavior } {
  let pending: { path: string; position: ScrollResult; resolve: (value: ScrollResult) => void } | null = null;

  function settle(path: string, restore: boolean): boolean {
    if (pending?.path !== path) return false;
    const request = pending;
    pending = null;
    request.resolve(restore ? request.position : false);
    return true;
  }

  return {
    scrollBehavior(to, from, saved) {
      const position: ScrollResult = saved ?? (to.hash ? { el: to.hash, top: 64 } : { top: 0 });
      if (typeof window === "undefined" || from.matched.length === 0) return position;
      if (pending) {
        pending.resolve(false);
        pending = null;
      }
      return new Promise<ScrollResult>((resolve) => {
        pending = { path: to.fullPath, position, resolve };
      });
    },
    complete(path) { return settle(path, true); },
    cancel(path) { settle(path, false); },
  };
}
