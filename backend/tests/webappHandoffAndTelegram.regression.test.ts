import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  initTelegramMiniApp,
  syncTelegramBackButton,
  triggerTelegramHaptic,
  type TelegramWebApp
} from '../../webapp/src/utils/telegram.js';
import {
  clearDemoHandoff,
  readDemoHandoff,
  saveDemoHandoff,
  type DemoPriority
} from '../../webapp/src/utils/demoHandoff.js';
import { buildComparisonCopy, rankChoices } from '../src/services/mealDecisions.js';

function createStorageMock(initial: Record<string, string> = {}) {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => { store.set(key, value); },
    removeItem: (key: string) => { store.delete(key); }
  };
}

function createDocumentMock() {
  const styles = new Map<string, string>();
  const attrs = new Map<string, string>();
  const scriptListeners = new Map<string, Set<() => void>>();
  const sdkElement = {
    addEventListener: vi.fn((event: string, cb: () => void) => {
      if (!scriptListeners.has(event)) scriptListeners.set(event, new Set());
      scriptListeners.get(event)!.add(cb);
    }),
    removeEventListener: vi.fn((event: string, cb: () => void) => {
      scriptListeners.get(event)?.delete(cb);
    }),
    dispatchLoad: () => {
      for (const cb of [...(scriptListeners.get('load') ?? [])]) {
        scriptListeners.get('load')?.delete(cb);
        cb();
      }
    }
  };
  return {
    styles,
    attrs,
    sdkElement,
    documentElement: {
      style: {
        setProperty: vi.fn((name: string, val: string) => { styles.set(name, val); })
      },
      setAttribute: vi.fn((name: string, val: string) => { attrs.set(name, val); })
    },
    getElementById: vi.fn((id: string) => (id === 'telegram-webapp-sdk' ? sdkElement : null))
  };
}

function createMockTelegram(overrides: Partial<TelegramWebApp> = {}) {
  const listeners = new Map<'viewportChanged' | 'themeChanged', Set<() => void>>();
  const backHandlers = new Set<() => void>();
  const ready = vi.fn();
  const expand = vi.fn();
  const show = vi.fn();
  const hide = vi.fn();
  const onClick = vi.fn((cb: () => void) => { backHandlers.add(cb); });
  const offClick = vi.fn((cb: () => void) => { backHandlers.delete(cb); });
  const impactOccurred = vi.fn();
  const notificationOccurred = vi.fn();

  const webApp: TelegramWebApp = {
    initData: 'query_id=test',
    ready,
    expand,
    colorScheme: 'light',
    viewportStableHeight: 640,
    onEvent: vi.fn((event, cb) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event)!.add(cb);
    }),
    offEvent: vi.fn((event, cb) => {
      listeners.get(event)?.delete(cb);
    }),
    BackButton: {
      isVisible: false,
      show,
      hide,
      onClick,
      offClick
    },
    HapticFeedback: {
      impactOccurred,
      notificationOccurred
    },
    ...overrides
  };

  return {
    webApp,
    ready,
    expand,
    show,
    hide,
    onClick,
    offClick,
    impactOccurred,
    notificationOccurred,
    emit: (event: 'viewportChanged' | 'themeChanged') => {
      for (const cb of [...(listeners.get(event) ?? [])]) cb();
    },
    clickBack: () => {
      for (const cb of [...backHandlers]) cb();
    },
    listenerCount: (event: 'viewportChanged' | 'themeChanged') => listeners.get(event)?.size ?? 0,
    backHandlerCount: () => backHandlers.size
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('telegram.ts Mini App SDK wrappers', () => {
  it('is null-safe when Telegram WebApp is absent', () => {
    vi.stubGlobal('window', { localStorage: createStorageMock() });
    vi.stubGlobal('document', createDocumentMock());

    const cleanupInit = initTelegramMiniApp();
    const cleanupBack = syncTelegramBackButton(true, () => {});
    expect(() => triggerTelegramHaptic('light')).not.toThrow();
    expect(() => cleanupBack()).not.toThrow();
    expect(() => cleanupInit()).not.toThrow();
  });

  it('calls ready/expand, updates viewport CSS var, respects local theme override, and cleans up events', () => {
    const mock = createMockTelegram({ colorScheme: 'dark', viewportStableHeight: 712 });
    const doc = createDocumentMock();
    const storage = createStorageMock();
    vi.stubGlobal('window', { localStorage: storage, Telegram: { WebApp: mock.webApp } });
    vi.stubGlobal('document', doc);

    const onThemeFallback = vi.fn();
    const cleanup = initTelegramMiniApp({ onThemeFallback });

    expect(mock.ready).toHaveBeenCalledTimes(1);
    expect(mock.expand).toHaveBeenCalledTimes(1);
    expect(doc.styles.get('--tg-viewport-stable-height')).toBe('712px');
    expect(onThemeFallback).toHaveBeenCalledWith('kalre-dark');

    mock.webApp.viewportStableHeight = 588.4;
    mock.emit('viewportChanged');
    expect(doc.styles.get('--tg-viewport-stable-height')).toBe('588px');

    mock.webApp.colorScheme = 'light';
    mock.emit('themeChanged');
    expect(onThemeFallback).toHaveBeenLastCalledWith('kalre');

    // Once user saves a local theme override, themeChanged must not overwrite it
    storage.setItem('kalre_theme', 'kalre-dark');
    mock.webApp.colorScheme = 'light';
    mock.emit('themeChanged');
    expect(onThemeFallback).toHaveBeenCalledTimes(2);

    cleanup();
    expect(mock.listenerCount('viewportChanged')).toBe(0);
    expect(mock.listenerCount('themeChanged')).toBe(0);
  });

  it('falls back to themeParams.bg_color luminance when colorScheme is omitted and supports deferred SDK script load', () => {
    const doc = createDocumentMock();
    const win: { localStorage: ReturnType<typeof createStorageMock>; Telegram?: { WebApp: TelegramWebApp } } = {
      localStorage: createStorageMock()
    };
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', doc);

    const onThemeFallback = vi.fn();
    const cleanup = initTelegramMiniApp({ onThemeFallback });
    expect(doc.sdkElement.addEventListener).toHaveBeenCalledTimes(1);

    const mock = createMockTelegram({ colorScheme: undefined, themeParams: { bg_color: '#18181b' } });
    win.Telegram = { WebApp: mock.webApp };
    doc.sdkElement.dispatchLoad();

    expect(mock.ready).toHaveBeenCalledTimes(1);
    expect(mock.expand).toHaveBeenCalledTimes(1);
    expect(onThemeFallback).toHaveBeenCalledWith('kalre-dark');

    cleanup();
  });

  it('syncs BackButton visibility/click handlers and maps HapticFeedback calls', () => {
    const mock = createMockTelegram();
    vi.stubGlobal('window', { localStorage: createStorageMock(), Telegram: { WebApp: mock.webApp } });

    const onBack = vi.fn();
    const detach = syncTelegramBackButton(true, onBack);
    expect(mock.show).toHaveBeenCalledTimes(1);
    expect(mock.onClick).toHaveBeenCalledTimes(1);

    mock.clickBack();
    expect(onBack).toHaveBeenCalledTimes(1);

    detach();
    expect(mock.offClick).toHaveBeenCalledTimes(1);
    expect(mock.hide).toHaveBeenCalledTimes(1);
    expect(mock.backHandlerCount()).toBe(0);

    syncTelegramBackButton(false, onBack);
    expect(mock.hide).toHaveBeenCalledTimes(2);

    triggerTelegramHaptic('light');
    triggerTelegramHaptic('medium');
    triggerTelegramHaptic('success');
    expect(mock.impactOccurred).toHaveBeenNthCalledWith(1, 'light');
    expect(mock.impactOccurred).toHaveBeenNthCalledWith(2, 'medium');
    expect(mock.notificationOccurred).toHaveBeenCalledWith('success');
  });
});

describe('DemoHandoff + rankChoices priority and nutrition limit integration', () => {
  it('preserves all 8 DemoPriority values and optional nutrition limits through localStorage handoff', () => {
    const storage = createStorageMock();
    vi.stubGlobal('window', { localStorage: storage });

    const priorities: DemoPriority[] = [
      'score',
      'protein',
      'value',
      'price',
      'low_sugar',
      'low_fat',
      'low_cal',
      'high_fiber'
    ];

    for (const priority of priorities) {
      const saved = saveDemoHandoff({
        budgetIdr: 32000,
        minProteinG: 25,
        maxSugarG: 12,
        maxFatG: 22,
        maxCalories: 600,
        priority
      });
      expect(saved).toBe(true);
      expect(readDemoHandoff()).toMatchObject({
        version: 1,
        budgetIdr: 32000,
        minProteinG: 25,
        maxSugarG: 12,
        maxFatG: 22,
        maxCalories: 600,
        priority
      });
    }

    clearDemoHandoff();
    expect(readDemoHandoff()).toBeNull();
  });

  it('ranks choices using handoff priority and nutrition limits and surfaces every eligibility state', () => {
    const storage = createStorageMock();
    vi.stubGlobal('window', { localStorage: storage });

    saveDemoHandoff({
      budgetIdr: 35000,
      minProteinG: 25,
      maxSugarG: 10,
      maxFatG: 20,
      maxCalories: 600,
      priority: 'high_fiber'
    });
    const handoff = readDemoHandoff()!;

    const choices = [
      { label: 'Low Protein Bowl', priceIdr: 25000, available: true, calories: 420, proteinG: 18, fatG: 10, fiberG: 9, sugarG: 4, components: [] },
      { label: 'Sweet Tea Combo', priceIdr: 28000, available: true, calories: 520, proteinG: 28, fatG: 12, fiberG: 4, sugarG: 22, components: [] },
      { label: 'Oily Fried Combo', priceIdr: 29000, available: true, calories: 560, proteinG: 27, fatG: 29, fiberG: 5, sugarG: 3, components: [] },
      { label: 'Heavy Calorie Plate', priceIdr: 31000, available: true, calories: 690, proteinG: 34, fatG: 16, fiberG: 6, sugarG: 4, components: [] },
      { label: 'Over Budget Salmon', priceIdr: 49000, available: true, calories: 480, proteinG: 36, fatG: 14, fiberG: 7, sugarG: 2, components: [] },
      { label: 'Mystery Price Salad', priceIdr: null, available: true, calories: 410, proteinG: 29, fatG: 11, fiberG: 8, sugarG: 3, components: [] },
      { label: 'Unknown Sugar Grill', priceIdr: 30000, available: true, calories: 490, proteinG: 32, fatG: 14, fiberG: 6, sugarG: null, components: [] },
      { label: 'Unknown Fat Grill', priceIdr: 30000, available: true, calories: 490, proteinG: 32, fatG: undefined, fiberG: 6, sugarG: 2, components: [] },
      { label: 'Balanced High-Fiber Bowl', priceIdr: 32000, available: true, calories: 510, proteinG: 33, fatG: 14, fiberG: 11, sugarG: 4, components: [] }
    ];

    const ranked = rankChoices(
      choices,
      handoff.priority,
      handoff.budgetIdr,
      null,
      '',
      null,
      handoff.minProteinG,
      {
        minProteinG: handoff.minProteinG,
        maxSugarG: handoff.maxSugarG,
        maxFatG: handoff.maxFatG,
        maxCalories: handoff.maxCalories,
        lang: 'en'
      }
    );

    expect(ranked.rows.map((r) => r.eligibility)).toEqual([
      'below-protein',
      'above-sugar',
      'above-fat',
      'above-calories',
      'over-budget',
      'price-unknown',
      'sugar-unknown',
      'fat-unknown',
      'eligible'
    ]);
    expect(ranked.recommended).toBe(8);

    const copy = buildComparisonCopy({
      result: ranked,
      priority: handoff.priority,
      lang: 'en',
      ceiling: handoff.budgetIdr,
      minProteinG: handoff.minProteinG,
      maxSugarG: handoff.maxSugarG,
      maxFatG: handoff.maxFatG,
      maxCalories: handoff.maxCalories
    });
    expect(copy.summary).toContain('Balanced High-Fiber Bowl');
    expect(copy.summary).toContain('highest fiber');
  });
});
