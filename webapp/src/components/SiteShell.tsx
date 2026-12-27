import { ArrowUpRight, Moon, Sun } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Language } from '../i18n/translations';
import { siteText } from '../i18n/site';
import { saveSiteLanguage, siteLanguage } from '../utils/appLanguage';
import { botUrl, signupUrl } from '../utils/botLink';
import { useKalreTheme } from '../utils/theme';
import { onSpaLinkClick } from '../utils/spaNav';
import { BrandMark, IconCircleButton, LinkButton, SegmentedControl } from './ui';

export function Brand({ href = '/landing' }: { href?: string }) {
  return <BrandMark href={href} onClick={onSpaLinkClick(href)} />;
}

export function useSiteLanguage() {
  const [lang, setLang] = useState<Language>(siteLanguage);
  useEffect(() => {
    document.documentElement.lang = lang;
    saveSiteLanguage(lang);
  }, [lang]);
  return [lang, () => setLang(lang === 'id' ? 'en' : 'id')] as const;
}

export function SiteHeader({
  lang,
  toggleLanguage,
  compact = false
}: {
  lang: Language;
  toggleLanguage: () => void;
  compact?: boolean;
}) {
  const txt = siteText[lang];
  const { theme, toggleTheme } = useKalreTheme();

  return (
    <div className="site-header-wrap ds-glass-header-wrap">
      <header className="site-header page-width">
        <BrandMark href="/landing" onClick={onSpaLinkClick('/landing')} />
        <div className="site-header-actions">
          <SegmentedControl
            size="sm"
            ariaLabel={txt.chooseLanguage}
            value={lang}
            onChange={(next) => {
              if (next !== lang) toggleLanguage();
            }}
            options={[
              { value: 'id', label: 'ID', ariaLabel: 'Bahasa Indonesia' },
              { value: 'en', label: 'EN', ariaLabel: 'English' }
            ]}
          />
          <IconCircleButton
            onClick={toggleTheme}
            title={txt.toggleTheme}
            aria-label={txt.toggleTheme}
          >
            {theme === 'kalre' ? <Moon size={16} aria-hidden="true" /> : <Sun size={16} aria-hidden="true" />}
          </IconCircleButton>
          {!compact && (
            <>
              <LinkButton
                variant="ghost"
                size="sm"
                href="/app?mode=signin"
                onClick={onSpaLinkClick('/app?mode=signin')}
                className="site-nav-signin"
              >
                {txt.signIn}
              </LinkButton>
              <LinkButton
                variant="primary"
                size="sm"
                href={signupUrl}
                onClick={onSpaLinkClick(signupUrl)}
                className="site-header-cta"
              >
                {txt.startFree}
              </LinkButton>
            </>
          )}
        </div>
      </header>
    </div>
  );
}

export function Footer({ lang }: { lang: Language }) {
  const txt = siteText[lang];
  return (
    <footer className="site-footer">
      <div className="page-width site-footer-inner">
        <div className="site-footer-brand-col">
          <BrandMark href="/landing" size="sm" onClick={onSpaLinkClick('/landing')} />
          <p className="site-footer-tagline">{txt.footerTagline}</p>
        </div>
        <nav aria-label={txt.footerInfoLabel}>
          <a href="/terms" onClick={onSpaLinkClick('/terms')}>{txt.terms}</a>
          <a href="/privacy" onClick={onSpaLinkClick('/privacy')}>{txt.privacy}</a>
          <a href={botUrl}>
            {txt.telegramLink} <ArrowUpRight size={14} aria-hidden="true" />
          </a>
        </nav>
      </div>
    </footer>
  );
}
