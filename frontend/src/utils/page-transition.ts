import type { RouterScrollBehavior } from "vue-router";
import type { PageTransitionHooks } from "../common/types";

const FADE_MS = 400;

type Phase = "idle" | "leaving" | "entering";

function nextFrame() {
  return new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 16);
  });
}

export function createPageTransition(duration = FADE_MS): PageTransitionHooks & { scrollBehavior: RouterScrollBehavior } {
  let phase: Phase = "idle";
  let generation = 0;
  let leaveTimer: ReturnType<typeof setTimeout> | null = null;
  let leaveWait: Promise<void> | null = null;
  let resolveLeave: (() => void) | null = null;
  let enterTimer: ReturnType<typeof setTimeout> | null = null;
  let resolveEnter: ((focus: boolean) => void) | null = null;

  function root() {
    return typeof document === "undefined" ? null : document.documentElement;
  }

  function clearClasses() {
    root()?.classList.remove("is-changing", "is-animating", "is-leaving", "is-rendering");
  }

  function releaseLeave() {
    if (leaveTimer !== null) {
      clearTimeout(leaveTimer);
      leaveTimer = null;
    }
    const resolve = resolveLeave;
    resolveLeave = null;
    resolve?.();
  }

  function settleEnter(focus: boolean) {
    if (enterTimer !== null) {
      clearTimeout(enterTimer);
      enterTimer = null;
    }
    const resolve = resolveEnter;
    resolveEnter = null;
    resolve?.(focus);
  }

  function startLeave() {
    let resolve!: () => void;
    leaveWait = new Promise<void>((done) => { resolve = done; });
    resolveLeave = resolve;
    if (duration <= 0) {
      releaseLeave();
      return;
    }
    leaveTimer = setTimeout(() => {
      leaveTimer = null;
      const done = resolveLeave;
      resolveLeave = null;
      done?.();
    }, duration);
  }

  function finishEnter() {
    if (enterTimer !== null) {
      clearTimeout(enterTimer);
      enterTimer = null;
    }
    clearClasses();
    phase = "idle";
    leaveWait = null;
    const resolve = resolveEnter;
    resolveEnter = null;
    resolve?.(true);
  }

  return {
    scrollBehavior(to, _from, saved) {
      return saved ?? (to.hash ? { el: to.hash, top: 64 } : { top: 0 });
    },
    begin() {
      generation++;
      if (typeof document === "undefined" || phase === "leaving") return;
      if (phase === "entering") settleEnter(false);
      phase = "leaving";
      const element = root()!;
      element.classList.remove("is-rendering");
      element.classList.add("is-changing", "is-animating", "is-leaving");
      startLeave();
    },
    async waitLeave() {
      if (phase !== "leaving" || !leaveWait) return true;
      await leaveWait;
      return phase === "leaving";
    },
    async entered() {
      if (typeof document === "undefined" || phase !== "leaving") return true;
      const token = generation;
      phase = "entering";
      const element = root()!;
      element.classList.remove("is-leaving");
      element.classList.add("is-rendering");
      await nextFrame();
      if (generation !== token || phase !== "entering") return false;
      element.classList.remove("is-animating");
      return new Promise<boolean>((resolve) => {
        resolveEnter = resolve;
        if (duration <= 0) {
          finishEnter();
          return;
        }
        enterTimer = setTimeout(() => finishEnter(), duration);
      });
    },
    cancelActive() {
      if (typeof document === "undefined" || phase === "idle") return;
      generation++;
      settleEnter(false);
      releaseLeave();
      leaveWait = null;
      clearClasses();
      phase = "idle";
    },
  };
}
