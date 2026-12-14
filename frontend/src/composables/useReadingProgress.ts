import { onBeforeUnmount, onMounted, ref, watch, type Ref } from "vue";
import type { Heading } from "../common/types";

export function calculateReadingProgress(scrollY: number, articleTop: number, articleHeight: number, viewportHeight: number): number {
  const end = articleTop + articleHeight - viewportHeight;
  const ratio = end <= 0 ? (scrollY > 0 ? 1 : 0) : scrollY / end;
  return Math.max(0, Math.min(100, Math.floor(ratio * 100)));
}

export function useReadingProgress(headings: Ref<Heading[]>, toc: Ref<HTMLElement | null>) {
  const progress = ref(0), active = ref("");
  let frame = 0, previous = 0;
  function update() {
    const article = document.getElementById("markdown-wrapper");
    if (!article) return;
    progress.value = calculateReadingProgress(window.scrollY, article.offsetTop, article.offsetHeight, window.innerHeight);
    const elements = headings.value.map((heading) => ({ heading, element: document.getElementById(heading.id) })).filter((item) => item.element);
    let current = elements.find((item) => item.element!.getBoundingClientRect().top <= 80)?.heading.id ?? elements[0]?.heading.id ?? "";
    for (const item of elements) if (item.element!.getBoundingClientRect().top <= 80) current = item.heading.id;
    const direction = window.scrollY >= previous ? 1 : -1;
    previous = window.scrollY;
    active.value = current;
    const item = toc.value?.querySelector<HTMLElement>(`[data-heading-index="${headings.value.findIndex((h) => h.id === current)}"]`);
    if (item && toc.value) {
      if (direction < 0 && item.offsetTop < toc.value.scrollTop) toc.value.scrollTop = item.offsetTop - toc.value.clientHeight + item.offsetHeight;
      else if (direction > 0 && item.offsetTop + item.offsetHeight > toc.value.scrollTop + toc.value.clientHeight) toc.value.scrollTop = item.offsetTop;
    }
  }
  function scroll() { cancelAnimationFrame(frame); frame = requestAnimationFrame(update); }
  watch(headings, () => { if (typeof window !== "undefined") requestAnimationFrame(update); });
  onMounted(() => { window.addEventListener("scroll", scroll, { passive: true }); window.addEventListener("resize", scroll); update(); });
  onBeforeUnmount(() => { cancelAnimationFrame(frame); window.removeEventListener("scroll", scroll); window.removeEventListener("resize", scroll); });
  return { progress, active };
}
