import { onBeforeUnmount, onMounted, ref, watch, type Ref } from "vue";
import type { Heading } from "../common/types";

export function calculateReadingProgress(scrollY: number, articleTop: number, articleHeight: number, viewportHeight: number): number {
  const end = articleTop + articleHeight - viewportHeight;
  const ratio = end <= 0 ? (scrollY > 0 ? 1 : 0) : scrollY / end;
  return Math.max(0, Math.min(100, Math.floor(ratio * 100)));
}

export function useReadingProgress(headings: Ref<Heading[]>, toc: Ref<HTMLElement | null>) {
  const progress = ref(0);
  const active = ref("");
  let frame = 0;
  let previousScrollY = 0;

  function update(): void {
    const article = document.getElementById("markdown-wrapper");
    if (!article) return;
    const scrollY = window.scrollY;
    progress.value = calculateReadingProgress(scrollY, article.offsetTop, article.offsetHeight, window.innerHeight);

    let fallbackId = "";
    let fallbackIndex = -1;
    let currentId = "";
    let currentIndex = -1;
    for (let index = 0; index < headings.value.length; index++) {
      const heading = headings.value[index];
      if (!heading) continue;
      const element = document.getElementById(heading.id);
      if (!element) continue;
      if (fallbackIndex < 0) {
        fallbackId = heading.id;
        fallbackIndex = index;
      }
      if (element.getBoundingClientRect().top <= 80) {
        currentId = heading.id;
        currentIndex = index;
      }
    }
    if (currentIndex < 0) {
      currentId = fallbackId;
      currentIndex = fallbackIndex;
    }

    const direction = scrollY >= previousScrollY ? 1 : -1;
    previousScrollY = scrollY;
    active.value = currentId;

    const tocElement = toc.value;
    const item = tocElement?.querySelector<HTMLElement>(`[data-heading-index="${currentIndex}"]`);
    if (item && tocElement) {
      const itemTop = item.offsetTop;
      if (direction < 0 && itemTop < tocElement.scrollTop) {
        tocElement.scrollTop = itemTop - tocElement.clientHeight + item.offsetHeight;
      } else if (direction > 0 && itemTop + item.offsetHeight > tocElement.scrollTop + tocElement.clientHeight) {
        tocElement.scrollTop = itemTop;
      }
    }
  }

  function scheduleUpdate(): void {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(update);
  }

  watch(headings, () => {
    if (typeof window !== "undefined") scheduleUpdate();
  });
  onMounted(() => {
    window.addEventListener("scroll", scheduleUpdate, { passive: true });
    window.addEventListener("resize", scheduleUpdate);
    update();
  });
  onBeforeUnmount(() => {
    cancelAnimationFrame(frame);
    frame = 0;
    window.removeEventListener("scroll", scheduleUpdate);
    window.removeEventListener("resize", scheduleUpdate);
  });
  return { progress, active };
}
