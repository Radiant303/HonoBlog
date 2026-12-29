import type { ObjectDirective } from "vue";
import { trapFocus } from "../../utils/focusTrap";

const traps = new WeakMap<HTMLElement, ReturnType<typeof trapFocus>>();

export const vFocusTrap: ObjectDirective<HTMLElement, () => void> = {
  mounted(element, { value: close }) {
    const trap = trapFocus(() => element, close);
    traps.set(element, trap);
    trap.focus();
  },
  beforeUnmount(element) {
    traps.get(element)?.release()?.focus();
    traps.delete(element);
  },
};
