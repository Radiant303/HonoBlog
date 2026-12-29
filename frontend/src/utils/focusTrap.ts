const focusableSelector = 'a[href], button:not([disabled]), input, textarea, select, [tabindex="0"]';

export function trapFocus(container: () => HTMLElement | null, close: () => void) {
  const previous = document.activeElement;
  const overflow = document.body.style.overflow;

  function keydown(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    if (event.key !== "Tab") return;
    const panel = container();
    if (!panel) return;
    const nodes = panel.querySelectorAll<HTMLElement>(focusableSelector);
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    if (!first || !last) {
      event.preventDefault();
      panel.focus();
    } else if (event.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  document.body.style.overflow = "hidden";
  document.addEventListener("keydown", keydown);

  function focus(initial?: HTMLElement | null) {
    const panel = container();
    const target = initial ?? panel?.querySelector<HTMLElement>(focusableSelector) ?? panel;
    target?.focus();
  }

  function release() {
    document.removeEventListener("keydown", keydown);
    document.body.style.overflow = overflow;
    return previous instanceof HTMLElement ? previous : null;
  }

  return { focus, release };
}
