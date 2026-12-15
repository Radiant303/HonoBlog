import { ref, watch, type CSSProperties, type Ref } from 'vue';

// Popovers are teleported out of the scrollable admin panes.
export function usePopup(submenu?: Ref<HTMLElement | undefined>) {
  const trigger = ref<HTMLButtonElement>(), popup = ref<HTMLElement>();
  const open = ref(false), above = ref(false), position = ref<CSSProperties>({});

  function show(width: number, height: number, margin = 8) {
    const rect = trigger.value!.getBoundingClientRect();
    const below = window.innerHeight - rect.bottom - 12, top = rect.top - 12;
    width = Math.min(width, window.innerWidth - 2 * margin);
    above.value = below < height && top > below;
    position.value = {
      width: width + 'px',
      left: Math.max(margin, Math.min(rect.left, window.innerWidth - width - margin)) + 'px',
      maxHeight: Math.min(320, above.value ? top : below) + 'px',
      ...(above.value ? { bottom: window.innerHeight - rect.top + 4 + 'px' } : { top: rect.bottom + 4 + 'px' }),
    };
    open.value = true;
  }
  function close(restore = false) {
    open.value = false;
    if (restore) trigger.value?.focus({ preventScroll: true });
  }
  watch(open, (visible, _, cleanup) => {
    if (!visible) return;
    const anchor = trigger.value!.getBoundingClientRect();
    function outside(event: Event) {
      const path = event.composedPath();
      if (path.includes(trigger.value!) || path.includes(popup.value!) || (submenu?.value && path.includes(submenu.value))) return;
      if (event.type === 'scroll') {
        // Focusing the trigger can queue a scroll event before the menu opens.
        const rect = trigger.value?.getBoundingClientRect();
        if (rect?.top === anchor.top && rect.left === anchor.left) return;
      }
      close();
    }
    const resize = () => close();
    const events = ['pointerdown', 'focusin', 'scroll'];
    events.forEach(event => document.addEventListener(event, outside, true));
    window.addEventListener('resize', resize);
    cleanup(() => {
      events.forEach(event => document.removeEventListener(event, outside, true));
      window.removeEventListener('resize', resize);
    });
  });
  return { trigger, popup, open, above, position, show, close };
}
