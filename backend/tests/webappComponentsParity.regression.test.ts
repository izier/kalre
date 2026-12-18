import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const __dirname = dirname(fileURLToPath(import.meta.url));
const componentsDir = resolve(__dirname, '../../webapp/src/components');

function readComponent(name: string): string {
  return readFileSync(resolve(componentsDir, name), 'utf8');
}

describe('M4 webapp components ARIA & parity regressions', () => {
  it('PhotoLog syncs initialMode, uses role="group" + aria-pressed, and clears/rethrows in refine', () => {
    const src = readComponent('PhotoLog.tsx');

    expect(src).toMatch(
      /useEffect\(\(\) => \{\s*if \(!photo && !pending\) setScanMode\(initialMode\);\s*\}, \[initialMode\]\)/
    );

    expect(src).not.toContain('role="tablist"');
    expect(src).not.toContain('role="tab"');
    expect(src).not.toContain('aria-selected=');
    expect(src).toMatch(/className="segmented"\s+role="group"\s+aria-label=\{id \? 'Mode scan' : 'Scan mode'\}/);
    expect(src).toContain('aria-pressed={scanMode === modeKey}');

    expect(src).toMatch(
      /const refine = async \(detail: string\) => \{[\s\S]*?setPending\('refine'\);\s*setError\(''\);[\s\S]*?catch \(err\) \{\s*throw err;\s*\} finally \{\s*setPending\(undefined\);\s*\}/
    );
  });

  it('PlansTab replaces incomplete tablist/tab with role="group" and aria-pressed via SegmentedControl', () => {
    const src = readComponent('PlansTab.tsx');
    const segSrc = readComponent('ui/SegmentedControl.tsx');

    expect(src).not.toContain('role="tablist"');
    expect(src).not.toContain('role="tab"');
    expect(src).not.toContain('aria-selected=');
    expect(src).not.toContain('tabIndex={subTab');

    expect(src).toContain('<SegmentedControl');
    expect(src).toContain('ariaLabel={txt.tabPlans}');
    expect(src).toContain("value: 'meal'");
    expect(src).toContain("value: 'activity'");
    expect(segSrc).toContain('role="group"');
    expect(segSrc).toContain('aria-pressed={active}');
    expect(segSrc).not.toContain('role="tablist"');
    expect(segSrc).not.toContain('role="tab"');
    expect(segSrc).not.toContain('aria-selected=');
  });

  it('ProgressTab replaces incomplete tablist/tab with role="group" and aria-pressed via SegmentedControl', () => {
    const src = readComponent('ProgressTab.tsx');
    const segSrc = readComponent('ui/SegmentedControl.tsx');

    expect(src).not.toContain('role="tablist"');
    expect(src).not.toContain('role="tab"');
    expect(src).not.toContain('aria-selected=');

    expect(src).toContain('<SegmentedControl');
    expect(src).toContain('ariaLabel={txt.tabProgress}');
    expect(src).toContain("value: 'trends'");
    expect(src).toContain("value: 'reviews'");
    expect(segSrc).toContain('role="group"');
    expect(segSrc).toContain('aria-pressed={active}');
  });

  it('BarcodeScanner announces cameraError with role="alert" instead of role="status"', () => {
    const src = readComponent('BarcodeScanner.tsx');

    expect(src).toContain('{cameraError && <p role="alert" className="section-meta">{cameraError}</p>}');
    expect(src).not.toMatch(/\{cameraError && <p role="status"/);
  });

  it('CoachingSettings hides the reminder Save submit button in privacyOnly mode when reminders are disabled', () => {
    const src = readComponent('CoachingSettings.tsx');

    expect(src).toMatch(
      /\{\(!privacyOnly \|\| settings\.reminder\.enabled\) && \(\s*<button\s+type="submit"[\s\S]*?>\s*\{id \? 'Simpan pengingat' : 'Save reminder'\}\s*<\/button>\s*\)\}/
    );
  });

  it('OfflineDrafts adds a localized aria-label to the OfflineCapture language toggle button', () => {
    const src = readComponent('OfflineDrafts.tsx');

    expect(src).toMatch(
      /<button[\s\S]*?aria-label=\{id \? 'Switch to English' : 'Ganti ke Bahasa Indonesia'\}[\s\S]*?onClick=\{\(\) => setLang\(id \? 'en' : 'id'\)\}[\s\S]*?>\s*\{id \? 'EN' : 'ID'\}\s*<\/button>/
    );
  });
});
