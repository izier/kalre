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
import {
  CapabilitiesLedger,
  FaqSection,
  LandingHero,
  MealComparatorSection,
  MethodsAndBetaSection
} from '../components/LandingShowcase';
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
    history: { replaceState: () => {} },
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

describe('Kalre public landing, motion markup & domain isolation', () => {
  it.each<Language>(['en', 'id'])('renders landing showcase sections in %s with fluid containers and zero Slera references', (lang) => {
    const html = renderToStaticMarkup(
      <>
        <LandingHero lang={lang} signupUrl="/auth" telegramLink="https://t.me/kalre_bot" />
        <CapabilitiesLedger lang={lang} />
        <MealComparatorSection lang={lang} signupUrl="/auth" />
        <MethodsAndBetaSection lang={lang} signupUrl="/auth" telegramLink="https://t.me/kalre_bot" />
        <FaqSection lang={lang} />
      </>
    );

    expect(html.toLowerCase()).not.toContain('slera');
    expect(html).toContain('lk-specimen-body');
    expect(html).toContain('lk-faq-panel');
    expect(html).toContain('aria-expanded="false"');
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
    expect(openHtml).toContain('ds-sheet-backdrop');
    expect(openHtml).toContain('ds-sheet-panel');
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
});
