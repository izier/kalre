import { describe, expect, it } from 'vitest';
import { enDict } from '../src/i18n/en.js';
import { idDict } from '../src/i18n/id.js';
import { escapeHtml, t } from '../src/i18n/index.js';

describe('i18n translations', () => {
  it('has identical keys in Indonesian and English dictionaries', () => {
    const idKeys = Object.keys(idDict).sort();
    const enKeys = Object.keys(enDict).sort();
    expect(idKeys).toEqual(enKeys);
  });

  it('interpolates variables and escapes HTML', () => {
    const text = t('en', 'weightSaved', { weight: 68.5, date: '2026-12-07', delta: ' (-0.5 kg)' });
    expect(text).toContain('68.5 kg');
    expect(text).toContain('2026-12-07');
    expect(escapeHtml('<script>alert("x")</script>')).toBe(
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'
    );
  });
});
