import { describe, expect, it } from 'vitest';
import { siteText } from '../i18n/site';
import { shellText } from '../i18n/shell';
import { uiText } from '../i18n/translations';
import { dashboardText } from '../i18n/dashboard';
import { readSavedTheme } from '../utils/theme';

describe('Kalre i18n EN/ID key parity', () => {
  it('keeps identical keys across siteText, shellText, uiText, and dashboardText', () => {
    expect(Object.keys(siteText.id).sort()).toEqual(Object.keys(siteText.en).sort());
    expect(Object.keys(shellText.id).sort()).toEqual(Object.keys(shellText.en).sort());
    expect(Object.keys(uiText.id).sort()).toEqual(Object.keys(uiText.en).sort());
    expect(Object.keys(dashboardText.id).sort()).toEqual(Object.keys(dashboardText.en).sort());
  });

  it('defaults to light theme (kalre) when storage is absent', () => {
    expect(readSavedTheme()).toBe('kalre');
  });
});
