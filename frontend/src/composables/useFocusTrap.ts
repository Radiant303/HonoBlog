import { nextTick, onBeforeUnmount, watch, type Ref } from "vue";

export function useFocusTrap(open: Ref<boolean>, container: Ref<HTMLElement | null>, close: () => void, initialFocus?: Ref<HTMLElement | null>) {
  let previous: HTMLElement | null = null;
  let overflow = "";
  const focusable = () => Array.from(container.value?.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, textarea, select, [tabindex="0"]') ?? []);
  const keydown = (event: KeyboardEvent) => {
    if (!open.value) return;
    if (event.key === "Escape") { event.preventDefault(); close(); return; }
    if (event.key !== "Tab") return;
    const nodes = focusable();
    const first = nodes[0], last = nodes.at(-1);
    if (!first || !last) { event.preventDefault(); container.value?.focus(); return; }
    if (event.shiftKey && (document.activeElement === first || !container.value?.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };
  watch(open, async (visible) => {
    if (typeof document === "undefined") return;
    if (visible) {
      previous = document.activeElement as HTMLElement | null;
      overflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      document.addEventListener("keydown", keydown);
      await nextTick();
      await nextTick();
      if (!open.value) return;
      const target = initialFocus?.value ?? focusable()[0] ?? container.value;
      target?.focus();
    } else {
      document.removeEventListener("keydown", keydown);
      if (!previous) return;
      document.body.style.overflow = overflow;
      const trigger = previous;
      previous = null;
      if (trigger.closest('[inert]')) await nextTick();
      if (!open.value) trigger.focus();
    }
  }, { immediate: true });
  onBeforeUnmount(() => { document.removeEventListener("keydown", keydown); if (open.value) { document.body.style.overflow = overflow; previous?.focus(); } });
}
