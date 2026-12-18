import { useCallback, useEffect, useState } from 'react';

export type KalreTheme = 'kalre' | 'kalre-dark';

const THEME_STORAGE_KEY = 'kalre_theme';

export function readSavedTheme(): KalreTheme {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'kalre-dark' || raw === 'obsidian') return 'kalre-dark';
  } catch {
    // ignore storage access issues
  }
  return 'kalre';
}

export function applyThemeAttribute(theme: KalreTheme): void {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
  }
}

export function persistTheme(theme: KalreTheme): void {
  applyThemeAttribute(theme);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // ignore storage access issues
  }
}

export function useKalreTheme() {
  const [theme, setThemeState] = useState<KalreTheme>(() => {
    const initial = readSavedTheme();
    applyThemeAttribute(initial);
    return initial;
  });

  useEffect(() => {
    applyThemeAttribute(theme);
  }, [theme]);

  const setTheme = useCallback((next: KalreTheme) => {
    setThemeState(next);
    persistTheme(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next: KalreTheme = prev === 'kalre' ? 'kalre-dark' : 'kalre';
      persistTheme(next);
      return next;
    });
  }, []);

  return { theme, setTheme, toggleTheme } as const;
}
