export async function copyText(value: string): Promise<void> {
  try { await navigator.clipboard.writeText(value); }
  catch (error) {
    const textarea = document.createElement("textarea");
    textarea.value = value; textarea.style.position = "fixed"; textarea.style.opacity = "0";
    const previous = document.activeElement;
    document.body.append(textarea);
    try {
      textarea.select();
      if (!document.execCommand("copy")) throw error;
    } finally {
      textarea.remove();
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true });
    }
  }
}
