import { LogOut, Moon, Plus, Settings, Shield, Sun } from 'lucide-react';
import type { ComponentType, ReactNode } from 'react';
import { BrandMark } from './BrandMark';
import { IconCircleButton } from './Button';
import { SegmentedControl } from './SegmentedControl';
import type { Language } from '../../i18n/translations';
import type { KalreTheme } from '../../utils/theme';

export interface ShellNavItem {
  key: string;
  label: string;
  Icon: ComponentType<{ size?: number; 'aria-hidden'?: boolean | 'true' | 'false' }>;
}

export function AdaptiveAppShell({
  shellClassName = '',
  navItems,
  activeKey,
  onSelectNav,
  showPrimaryNav = true,
  isSettingsActive,
  isAdminActive,
  showAdmin,
  onOpenSettings,
  onOpenAdmin,
  onSignOut,
  onQuickAction,
  quickActionLabel,
  theme,
  onToggleTheme,
  lang,
  onChangeLang,
  labels,
  children
}: {
  shellClassName?: string;
  navItems: readonly ShellNavItem[];
  activeKey: string;
  onSelectNav: (key: string) => void;
  showPrimaryNav?: boolean;
  isSettingsActive: boolean;
  isAdminActive: boolean;
  showAdmin: boolean;
  onOpenSettings: () => void;
  onOpenAdmin: () => void;
  onSignOut?: () => void;
  onQuickAction?: () => void;
  quickActionLabel: string;
  theme: KalreTheme;
  onToggleTheme: () => void;
  lang: Language;
  onChangeLang: (next: Language) => void;
  labels: {
    navigation: string;
    settings: string;
    admin: string;
    signOut: string;
    themeToggle: string;
    languageGroup: string;
  };
  children: ReactNode;
}) {
  return (
    <div className={`ds-shell ${shellClassName}`.trim()}>
      <a className="ds-skip-link" href="#kalre-main-content">
        {lang === 'id' ? 'Lewati ke konten utama' : 'Skip to main content'}
      </a>
      <aside className="ds-shell-sidebar" aria-label={labels.navigation}>
        <div className="ds-sidebar-brand">
          <BrandMark />
        </div>

        <nav className="ds-sidebar-nav" aria-label={labels.navigation}>
          {showPrimaryNav &&
            navItems.map(({ key, label, Icon }) => {
              const active = activeKey === key;
              return (
                <button
                  key={key}
                  id={`nav-desktop-tab-${key}`}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  aria-label={label}
                  title={label}
                  className={`ds-sidebar-btn${active ? ' is-active' : ''}`}
                  onClick={() => onSelectNav(key)}
                >
                  <Icon size={18} aria-hidden="true" />
                  <span className="ds-sidebar-label">{label}</span>
                </button>
              );
            })}
        </nav>

        <div className="ds-sidebar-divider" />

        <div className="ds-sidebar-utils">
          <button
            type="button"
            aria-current={isSettingsActive ? 'page' : undefined}
            aria-label={labels.settings}
            title={labels.settings}
            className={`ds-sidebar-btn${isSettingsActive ? ' is-active' : ''}`}
            onClick={onOpenSettings}
          >
            <Settings size={18} aria-hidden="true" />
            <span className="ds-sidebar-label">{labels.settings}</span>
          </button>
          {showAdmin && (
            <button
              type="button"
              aria-current={isAdminActive ? 'page' : undefined}
              aria-label={labels.admin}
              title={labels.admin}
              className={`ds-sidebar-btn${isAdminActive ? ' is-active' : ''}`}
              onClick={onOpenAdmin}
            >
              <Shield size={18} aria-hidden="true" />
              <span className="ds-sidebar-label">{labels.admin}</span>
            </button>
          )}
          {onSignOut && (
            <button
              type="button"
              aria-label={labels.signOut}
              title={labels.signOut}
              className="ds-sidebar-btn ds-sidebar-btn--danger"
              onClick={onSignOut}
            >
              <LogOut size={18} aria-hidden="true" />
              <span className="ds-sidebar-label">{labels.signOut}</span>
            </button>
          )}
        </div>

        <div className="ds-sidebar-footer">
          <div className="ds-sidebar-footer-row">
            <IconCircleButton
              onClick={onToggleTheme}
              title={labels.themeToggle}
              aria-label={labels.themeToggle}
            >
              {theme === 'kalre' ? <Moon size={16} aria-hidden="true" /> : <Sun size={16} aria-hidden="true" />}
            </IconCircleButton>
            <SegmentedControl
              size="sm"
              ariaLabel={labels.languageGroup}
              value={lang}
              onChange={onChangeLang}
              options={[
                { value: 'id', label: 'ID', ariaLabel: 'Bahasa Indonesia' },
                { value: 'en', label: 'EN', ariaLabel: 'English' }
              ]}
            />
          </div>
        </div>
      </aside>

      <div className="ds-shell-main">
        <header className="ds-shell-topbar">
          <BrandMark size="sm" />
          <div className="ds-shell-topbar-actions">
            <IconCircleButton
              onClick={onToggleTheme}
              title={labels.themeToggle}
              aria-label={labels.themeToggle}
            >
              {theme === 'kalre' ? <Moon size={16} aria-hidden="true" /> : <Sun size={16} aria-hidden="true" />}
            </IconCircleButton>
            <SegmentedControl
              size="sm"
              ariaLabel={labels.languageGroup}
              value={lang}
              onChange={onChangeLang}
              options={[
                { value: 'id', label: 'ID', ariaLabel: 'Bahasa Indonesia' },
                { value: 'en', label: 'EN', ariaLabel: 'English' }
              ]}
            />
            <IconCircleButton
              active={isSettingsActive || isAdminActive}
              onClick={onOpenSettings}
              title={labels.settings}
              aria-label={labels.settings}
            >
              <Settings size={16} aria-hidden="true" />
            </IconCircleButton>
          </div>
        </header>

        {children}
      </div>

      {showPrimaryNav && (
        <div className="ds-mobile-dock">
          <nav className="ds-mobile-pill-nav" aria-label={labels.navigation}>
            {navItems.map(({ key, label, Icon }) => {
              const active = activeKey === key;
              return (
                <button
                  key={key}
                  id={`nav-mobile-tab-${key}`}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  className={`ds-mobile-nav-item${active ? ' is-active' : ''}`}
                  onClick={() => onSelectNav(key)}
                >
                  <Icon size={18} aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>
          {onQuickAction && (
            <button
              type="button"
              className="ds-mobile-action-orb"
              aria-label={quickActionLabel}
              title={quickActionLabel}
              onClick={onQuickAction}
            >
              <Plus size={24} aria-hidden="true" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
