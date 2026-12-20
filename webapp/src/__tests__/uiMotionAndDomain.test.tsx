import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('firebase/auth', () => ({
  deleteUser: vi.fn(),
  onAuthStateChanged: vi.fn(() => () => {}),
  sendEmailVerification: vi.fn()
}));

vi.mock('../api/browserAuth', () => ({
  friendlyAuthError: vi.fn(() => 'Auth error'),
  webAuth: { currentUser: null }
}));

import { PublicSite } from '../components/PublicSite';
import { SettingsPage } from '../components/SettingsPage';
import { InteractiveLandingDemo } from '../components/LandingShowcase';
import { BrandBackdropSlot } from '../components/ui/BrandMark';
import { BottomSheetModal } from '../components/ui/BottomSheetModal';
import type { Language } from '../i18n/translations';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function stubBrowserGlobals(pathname: string, lang: Language) {
  const store = new Map<string, string>([['kalre_lang', lang]]);
  vi.stubGlobal('window', {
    location: { pathname, search: '', origin: 'http://127.0.0.1:4173' },
    matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v); }
    },
    addEventListener: () => {},
    removeEventListener: () => {},
    history: { replaceState: () => {}, pushState: () => {} },
    navigator: { language: lang === 'id' ? 'id-ID' : 'en-US' }
  });
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); }
  });
  vi.stubGlobal('navigator', { language: lang === 'id' ? 'id-ID' : 'en-US' });
  vi.stubGlobal('document', {
    title: '',
    documentElement: { setAttribute: () => {}, lang }
  });
}

describe('Kalre Liquid Native v3.0 landing, clean backdrop & domain isolation', () => {
  it.each<Language>(['en', 'id'])('renders 4-mode interactive landing in %s with clean backdrop and zero Slera references', (lang) => {
    const html = renderToStaticMarkup(
      <InteractiveLandingDemo lang={lang} signupUrl="/app?mode=signup" telegramLink="https://t.me/kalre_bot" />
    );

    expect(html.toLowerCase()).not.toContain('slera');
    expect(html).not.toContain('kalre-lattice-pattern');
    expect(html).toContain('ds-backdrop-slot');
    expect(html).toContain('ds-segmented-thumb');
    expect(html).toContain('lk3-obsidian-hero');
    expect(html).toContain('lk3-mobile-dock');
  });

  it('renders BrandBackdropSlot without retired synthetic SVG logo pattern', () => {
    const html = renderToStaticMarkup(
      <BrandBackdropSlot><span>auth</span></BrandBackdropSlot>
    );
    expect(html).toContain('ds-backdrop-slot');
    expect(html).not.toContain('kalre-lattice-pattern');
    expect(html).not.toContain('<pattern');
  });

  it.each([
    { path: '/', lang: 'en' as const },
    { path: '/privacy', lang: 'en' as const },
    { path: '/terms', lang: 'id' as const }
  ])('renders PublicSite route $path ($lang) cleanly with zero Slera leakage', ({ path, lang }) => {
    stubBrowserGlobals(path, lang);
    const html = renderToStaticMarkup(<PublicSite />);

    expect(html.toLowerCase()).not.toContain('slera');
    expect(html).toContain('public-site');
  });

  it('renders BottomSheetModal dialog semantics only when open', () => {
    const closedHtml = renderToStaticMarkup(
      <BottomSheetModal open={false} onClose={() => {}} title="Quick log">
        <p>Body</p>
      </BottomSheetModal>
    );
    expect(closedHtml).toBe('');

    const openHtml = renderToStaticMarkup(
      <BottomSheetModal open onClose={() => {}} title="Quick log" closeLabel="Dismiss">
        <p>Body</p>
      </BottomSheetModal>
    );
    expect(openHtml).toContain('role="dialog"');
    expect(openHtml).toContain('aria-modal="true"');
    expect(openHtml).toContain('aria-label="Quick log"');
    expect(openHtml).toContain('ds-sheet-drag-zone');
    expect(openHtml).toContain('aria-label="Dismiss"');
  });

  it('renders SettingsPage KPI shortcuts as semantic buttons instead of div[role=button]', () => {
    stubBrowserGlobals('/app', 'en');
    vi.stubGlobal('location', { pathname: '/app', search: '' });
    const html = renderToStaticMarkup(
      <SettingsPage
        data={null}
        lang="en"
        theme="kalre"
        pane="preferences"
        onSelectPane={() => {}}
        onToggleTheme={() => {}}
        onToggleLang={() => {}}
        onRefresh={async () => {}}
      />
    );
    expect(html).toContain('type="button" class="settings-kpi-tile');
    expect(html).not.toContain('role="button"');
  });

  it('keeps primary CTAs visible in dark mode and native dialogs scrollable', () => {
    const cssDir = resolve(process.cwd(), 'src/styles');
    const kalreCss = readFileSync(resolve(cssDir, 'kalre.css'), 'utf8');
    expect(kalreCss).toMatch(/\.ds-shell \.btn-primary[\s\S]*?background:\s*var\(--brand-orange\)/);
    expect(kalreCss).toMatch(/dialog \.btn-primary[\s\S]*?background:\s*var\(--brand-orange\)/);
    expect(kalreCss).toMatch(/\.plan-confirm\s*\{[^}]*max-height:[^;]+;[^}]*overflow-y:\s*auto/);
    expect(kalreCss).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it('enforces WCAG AA contrast tokens, skip link, 375px shell rules, and 44px touch targets', () => {
    const cssDir = resolve(process.cwd(), 'src/styles');
    const tokensCss = readFileSync(resolve(cssDir, 'tokens.css'), 'utf8');
    const primitivesCss = readFileSync(resolve(cssDir, 'primitives.css'), 'utf8');
    const appCss = readFileSync(resolve(cssDir, 'app.css'), 'utf8');

    expect(tokensCss).toContain('--text-tertiary: #5e5e66;');
    expect(tokensCss).toContain('--primary: #a84300;');
    expect(tokensCss).toContain('--text-tertiary: #9898a0;');
    expect(primitivesCss).toContain('.ds-skip-link');
    expect(primitivesCss).toMatch(/@media\s*\(pointer:\s*coarse\)[\s\S]*?min-height:\s*44px/);
    expect(primitivesCss).toMatch(/@media\s*\(max-width:\s*375px\)[\s\S]*?\.ds-shell-topbar/);
    expect(appCss).toMatch(/\.date-picker-btn\s*\{[^}]*min-width:\s*44px;[^}]*min-height:\s*44px;/);
  });
});
