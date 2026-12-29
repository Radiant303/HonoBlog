import { nextTick, onBeforeUnmount, watch, type Ref } from "vue";
import { trapFocus } from "../utils/focusTrap";

export function useFocusTrap(open: Ref<boolean>, container: Ref<HTMLElement | null>, close: () => void, initialFocus?: Ref<HTMLElement | null>) {
  let trap: ReturnType<typeof trapFocus> | undefined;

  watch(open, async (visible) => {
    if (typeof document === "undefined") return;
    if (visible) {
      const current = trapFocus(() => container.value, close);
      trap = current;
      await nextTick();
      await nextTick();
      if (trap === current && open.value) current.focus(initialFocus?.value);
      return;
    }
    const trigger = trap?.release();
    trap = undefined;
    if (trigger?.closest("[inert]")) await nextTick();
    if (!open.value) trigger?.focus();
  }, { immediate: true });

  onBeforeUnmount(() => {
    trap?.release()?.focus();
    trap = undefined;
  });
}
