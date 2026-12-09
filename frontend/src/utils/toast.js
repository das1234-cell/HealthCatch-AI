export function toast(message, tone = 'default') {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('hc-toast', { detail: { message, tone } }));
  }
}
