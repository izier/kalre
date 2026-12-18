import { lazy, StrictMode, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import { api, getTelegramInitData } from './api/client';
import { applyThemeAttribute, readSavedTheme } from './utils/theme';
import '@fontsource-variable/plus-jakarta-sans';
import './styles/tokens.css';
import './styles/app.css';
import './styles/kalre.css';
import './styles/primitives.css';

applyThemeAttribute(readSavedTheme());

const WebAccount = lazy(() => import('./components/WebAccount').then(({ WebAccount }) => ({ default: WebAccount })));
const PublicSite = lazy(() => import('./components/PublicSite').then(({ PublicSite }) => ({ default: PublicSite })));
const App = lazy(() => import('./App').then(({ App }) => ({ default: App })));
const OfflineCapture = lazy(() => import('./components/OfflineDrafts').then(({ OfflineCapture }) => ({ default: OfflineCapture })));
const telegram = Boolean(getTelegramInitData()) || location.pathname === '/miniapp';
const offline = (telegram || location.pathname === '/app') &&
  (!navigator.onLine || new URLSearchParams(location.search).get('offline') === '1');
const loading = () => <div className="page-width account-main" role="status">kalre…</div>;

if (telegram) {
  const sdk = document.createElement('script');
  sdk.id = 'telegram-webapp-sdk';
  sdk.src = 'https://telegram.org/js/telegram-web-app.js';
  sdk.async = true;
  document.head.append(sdk);
}

if (import.meta.env.PROD && !Capacitor.isNativePlatform() && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, { once: true });
}

function RootRouter() {
  const [route, setRoute] = useState<'resolve' | 'app' | 'public'>(() => {
    if (location.pathname === '/app') return 'app';
    if (location.pathname === '/') return 'resolve';
    return 'public';
  });

  useEffect(() => {
    if (route !== 'resolve') return;
    let active = true;

    const resolveRoot = async () => {
      try {
        const { completeRedirectSignIn, webAuth } = await import('./api/browserAuth');
        await completeRedirectSignIn().catch(() => null);
        await webAuth.authStateReady();
        if (webAuth.currentUser) {
          if (!active) return;
          window.history.replaceState(null, '', `/app${location.search}${location.hash}`);
          setRoute('app');
          return;
        }

        // Check Telegram browser session (fast timeout so logged-out visitors never hang)
        let tgSignedIn = false;
        try {
          const tgCheck = await Promise.race([
            api.getTelegramBrowserSession().then((r) => r.signedIn),
            new Promise<boolean>((resolve) => window.setTimeout(() => resolve(false), 1200))
          ]);
          tgSignedIn = tgCheck;
        } catch {
          tgSignedIn = false;
        }

        if (!active) return;
        const nextPath = tgSignedIn ? '/app' : '/landing';
        window.history.replaceState(null, '', `${nextPath}${location.search}${location.hash}`);
        setRoute(tgSignedIn ? 'app' : 'public');
      } catch {
        if (!active) return;
        window.history.replaceState(null, '', `/landing${location.search}${location.hash}`);
        setRoute('public');
      }
    };

    void resolveRoot();
    return () => { active = false; };
  }, [route]);

  if (route === 'resolve') {
    return loading();
  }
  if (route === 'app') {
    return <WebAccount />;
  }
  return <PublicSite />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Suspense fallback={loading()}>{offline ? <OfflineCapture /> : telegram ? <App /> : <RootRouter />}</Suspense>
  </StrictMode>
);
