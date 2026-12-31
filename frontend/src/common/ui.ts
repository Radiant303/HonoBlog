import { browserMessages } from "./i18n";
export type ToastType = 'success' | 'error' | 'warning' | 'info' | 'default' | 'loading';
export interface ToastOptions {
  type?: ToastType;
  duration?: number;
  description?: string;
}
export interface ToastMessage {
  id: number;
  message: string;
  type: ToastType;
  description?: string;
  duration: number;
}

let sequence = 0;

function toast(message: string, options: ToastOptions = {}) {
  const type = options.type ?? 'success';
  const detail: ToastMessage = {
    id: ++sequence,
    message,
    type,
    description: options.description,
    duration: type === 'loading' ? Infinity : options.duration ?? 5000,
  };
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('blog:toast', { detail }));
  return detail.id;
}

function dismissToast(id: number) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('blog:dismiss', { detail: id }));
}

export const UI = { toast, dismissToast };

export function toastError(title: string, cause?: unknown) {
  const detail = cause instanceof Error ? cause.message : typeof cause === 'string' ? cause : '';
  const description = detail.split('\n', 1)[0]?.trim() || browserMessages().retryLater;
  return UI.toast(title, { type: 'error', description });
}

declare global {
  interface Window { UI?: typeof UI }
}
