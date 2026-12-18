import { describe, expect, it } from 'vitest';
import { classifyPublicRoute } from '../utils/publicRoute';

describe('classifyPublicRoute', () => {
  it('routes /, /landing, /privacy, and /terms accurately', () => {
    expect(classifyPublicRoute('/')).toBe('landing');
    expect(classifyPublicRoute('/landing')).toBe('landing');
    expect(classifyPublicRoute('/landing/')).toBe('landing');
    expect(classifyPublicRoute('/privacy')).toBe('privacy');
    expect(classifyPublicRoute('/privacy/')).toBe('privacy');
    expect(classifyPublicRoute('/terms')).toBe('terms');
    expect(classifyPublicRoute('/terms/')).toBe('terms');
  });

  it('classifies unknown public routes as not_found', () => {
    expect(classifyPublicRoute('/pricing')).toBe('not_found');
    expect(classifyPublicRoute('/nonexistent-404')).toBe('not_found');
    expect(classifyPublicRoute('/about')).toBe('not_found');
    expect(classifyPublicRoute('/app/extra')).toBe('not_found');
  });
});
