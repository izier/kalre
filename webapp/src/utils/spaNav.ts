import type { MouseEvent } from 'react';

export const SPA_NAV_EVENT = 'kalre:navigate';

export function navigateTo(path: string, { replace = false }: { replace?: boolean } = {}): void {
  if (typeof window === 'undefined') return;
  if (replace) {
    window.history.replaceState(null, '', path);
  } else {
    window.history.pushState(null, '', path);
  }
  window.dispatchEvent(new Event(SPA_NAV_EVENT));
  window.scrollTo({ top: 0, behavior: 'auto' });
}

export function onSpaLinkClick(path: string) {
  return (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    navigateTo(path);
  };
}
