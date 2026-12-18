export type TelegramResolvedTheme = 'kalre' | 'kalre-dark';
export type TelegramHapticKind = 'light' | 'medium' | 'success';

export interface TelegramThemeParams {
  bg_color?: string;
  text_color?: string;
  [key: string]: string | undefined;
}

export interface TelegramBackButton {
  isVisible?: boolean;
  show?: () => void;
  hide?: () => void;
  onClick?: (cb: () => void) => void;
  offClick?: (cb: () => void) => void;
}

export interface TelegramHapticFeedback {
  impactOccurred?: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
  notificationOccurred?: (type: 'error' | 'success' | 'warning') => void;
}

export interface TelegramWebApp {
  initData?: string;
  ready?: () => void;
  expand?: () => void;
  colorScheme?: 'light' | 'dark';
  themeParams?: TelegramThemeParams;
  viewportHeight?: number;
  viewportStableHeight?: number;
  onEvent?: (eventType: 'viewportChanged' | 'themeChanged', callback: () => void) => void;
  offEvent?: (eventType: 'viewportChanged' | 'themeChanged', callback: () => void) => void;
  BackButton?: TelegramBackButton;
  HapticFeedback?: TelegramHapticFeedback;
}

export function getTelegramWebApp(): TelegramWebApp | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as unknown as { Telegram?: { WebApp?: TelegramWebApp } }).Telegram?.WebApp;
}

function parseHexLuminance(hex: string | undefined): number | null {
  if (!hex) return null;
  const clean = hex.trim().replace(/^#/, '');
  let r: number;
  let g: number;
  let b: number;
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    r = parseInt(clean.slice(0, 2), 16);
    g = parseInt(clean.slice(2, 4), 16);
    b = parseInt(clean.slice(4, 6), 16);
  } else if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    r = parseInt(clean[0] + clean[0], 16);
    g = parseInt(clean[1] + clean[1], 16);
    b = parseInt(clean[2] + clean[2], 16);
  } else {
    return null;
  }
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

export function resolveTelegramTheme(tg: TelegramWebApp | undefined): TelegramResolvedTheme | null {
  if (!tg) return null;
  if (tg.colorScheme === 'dark') return 'kalre-dark';
  if (tg.colorScheme === 'light') return 'kalre';
  const lum = parseHexLuminance(tg.themeParams?.bg_color);
  if (lum !== null) return lum < 128 ? 'kalre-dark' : 'kalre';
  return null;
}

export function hasSavedLocalThemeOverride(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage?.getItem('kalre_theme');
    return raw === 'kalre' || raw === 'kalre-dark' || raw === 'obsidian';
  } catch {
    return false;
  }
}

export function initTelegramMiniApp(options?: {
  hasSavedThemeOverride?: () => boolean;
  onThemeFallback?: (theme: TelegramResolvedTheme) => void;
}): () => void {
  let disposed = false;
  let cleanupSdk = () => {};
  let cleanupEvents = () => {};

  const attach = (tg: TelegramWebApp) => {
    try {
      tg.ready?.();
      tg.expand?.();
    } catch {
      // Ignore Telegram SDK lifecycle errors in non-standard environments
    }

    const applyViewport = () => {
      const height = tg.viewportStableHeight ?? tg.viewportHeight;
      if (typeof height === 'number' && Number.isFinite(height) && height > 0 && typeof document !== 'undefined') {
        document.documentElement?.style?.setProperty('--tg-viewport-stable-height', `${Math.round(height)}px`);
      }
    };

    const applyTheme = () => {
      const hasOverride = options?.hasSavedThemeOverride
        ? options.hasSavedThemeOverride()
        : hasSavedLocalThemeOverride();
      if (hasOverride) return;
      const resolved = resolveTelegramTheme(tg);
      if (!resolved) return;
      if (options?.onThemeFallback) {
        options.onThemeFallback(resolved);
      } else if (typeof document !== 'undefined') {
        document.documentElement?.setAttribute('data-theme', resolved);
      }
    };

    applyViewport();
    applyTheme();

    try {
      tg.onEvent?.('viewportChanged', applyViewport);
      tg.onEvent?.('themeChanged', applyTheme);
    } catch {
      // Ignore event subscription errors
    }

    cleanupEvents = () => {
      try {
        tg.offEvent?.('viewportChanged', applyViewport);
        tg.offEvent?.('themeChanged', applyTheme);
      } catch {
        // Ignore cleanup errors
      }
    };
  };

  const immediate = getTelegramWebApp();
  if (immediate) {
    attach(immediate);
  } else if (typeof document !== 'undefined') {
    const sdk = document.getElementById('telegram-webapp-sdk');
    const onLoad = () => {
      if (disposed) return;
      const loaded = getTelegramWebApp();
      if (loaded) attach(loaded);
    };
    sdk?.addEventListener('load', onLoad, { once: true });
    cleanupSdk = () => sdk?.removeEventListener('load', onLoad);
  }

  return () => {
    disposed = true;
    cleanupSdk();
    cleanupEvents();
  };
}

export function syncTelegramBackButton(visible: boolean, onBack?: () => void): () => void {
  const backButton = getTelegramWebApp()?.BackButton;
  if (!backButton) return () => {};

  if (!visible || !onBack) {
    try {
      backButton.hide?.();
    } catch {
      // Ignore SDK errors
    }
    return () => {};
  }

  const handleBack = () => {
    onBack();
  };

  try {
    backButton.onClick?.(handleBack);
    backButton.show?.();
  } catch {
    // Ignore SDK errors
  }

  return () => {
    try {
      backButton.offClick?.(handleBack);
      backButton.hide?.();
    } catch {
      // Ignore SDK errors
    }
  };
}

export function triggerTelegramHaptic(kind: TelegramHapticKind = 'light'): void {
  const haptic = getTelegramWebApp()?.HapticFeedback;
  if (!haptic) return;
  try {
    if (kind === 'success') {
      haptic.notificationOccurred?.('success');
    } else {
      haptic.impactOccurred?.(kind === 'medium' ? 'medium' : 'light');
    }
  } catch {
    // Ignore haptic failures on unsupported hardware
  }
}
