import type { Language } from '../i18n/translations';

const siteKey = 'kalre_site_language';
const appKey = 'kalre_app_language';

function readLanguage(key: string): Language | undefined {
  try {
    const value = localStorage.getItem(key);
    if (value === 'en' || value === 'id') return value;
  } catch { /* The browser may block storage. */ }
}

function saveLanguage(key: string, language: Language) {
  try { localStorage.setItem(key, language); }
  catch { /* The current screen still uses the chosen language. */ }
}

export const siteLanguage = () => readLanguage(siteKey) ?? 'id';
export const appLanguage = () => readLanguage(appKey) ?? siteLanguage();
export const saveSiteLanguage = (language: Language) => saveLanguage(siteKey, language);
export const saveAppLanguage = (language: Language) => saveLanguage(appKey, language);
