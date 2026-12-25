export type ToastKind = 'ok' | 'error';

export function toast(message: string, kind: ToastKind = 'ok') {
  window.dispatchEvent(new CustomEvent('lifeos:toast', { detail: { message, kind } }));
}
