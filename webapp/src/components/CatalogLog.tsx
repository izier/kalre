import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { api } from '../api/client';
import type { Language } from '../i18n/translations';
import { formatNumber } from '../utils/numberFormat';

type Match = Awaited<ReturnType<typeof api.searchMealComponents>>['matches'][number];
const GRAM_PRESETS = [50, 100, 150, 200] as const;

function catalogSourceTag(source: Match['source']): string {
  if (source === 'TKPI') return 'TKPI';
  if (source === 'USDA') return 'USDA';
  return 'Katalog Kalre';
}

export function CatalogLog({ lang, busy, onSave, onClose }: {
  lang: Language;
  busy: boolean;
  onSave: (reference: { query: string; grams: number }) => void;
  onClose: () => void;
}) {
  const id = lang === 'id';
  const searchInputId = useId();
  const gramInputId = useId();
  const [query, setQuery] = useState('');
  const [grams, setGrams] = useState('100');
  const [matches, setMatches] = useState<Match[]>();
  const [selected, setSelected] = useState<Match>();
  const [preview, setPreview] = useState<{ calories: number; proteinG: number; carbsG: number; fatG: number } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState(false);
  const amountField = useRef<HTMLInputElement>(null);
  const searchError = useRef<HTMLParagraphElement>(null);
  const searchSeq = useRef(0);

  useEffect(() => {
    if (selected) amountField.current?.focus();
  }, [selected]);

  useEffect(() => {
    if (failed) searchError.current?.focus();
  }, [failed]);

  useEffect(() => {
    if (selected) return;
    const seq = ++searchSeq.current;
    const trimmed = query.trim();
    const timer = window.setTimeout(() => {
      setSearching(true);
      setFailed(false);
      void api.searchMealComponents(trimmed).then((result) => {
        if (searchSeq.current === seq) {
          setMatches(result.matches);
        }
      }).catch(() => {
        if (searchSeq.current === seq) {
          setFailed(true);
        }
      }).finally(() => {
        if (searchSeq.current === seq) {
          setSearching(false);
        }
      });
    }, trimmed ? 160 : 0);

    return () => {
      window.clearTimeout(timer);
    };
  }, [query, selected]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (selected) {
      const numericGrams = Number(grams);
      if (!Number.isFinite(numericGrams) || numericGrams < 1 || numericGrams > 2000) return;
      onSave({ query: selected.name, grams: numericGrams });
      return;
    }
    const first = matches?.[0];
    if (first) {
      setSelected(first);
      setQuery(first.name);
    }
  }

  const parsedGrams = Number(grams);
  const validGrams = Number.isFinite(parsedGrams) && parsedGrams >= 1 && parsedGrams <= 2000;

  useEffect(() => {
    if (!selected || !validGrams) {
      setPreview(null);
      return;
    }
    let active = true;
    const timer = window.setTimeout(() => {
      setPreviewLoading(true);
      void api.referenceMealComponent(selected.name, parsedGrams).then(({ item }) => {
        if (!active) return;
        setPreview(item ? {
          calories: item.calories,
          proteinG: item.proteinG,
          carbsG: item.carbsG,
          fatG: item.fatG
        } : null);
      }).catch(() => {
        if (active) setPreview(null);
      }).finally(() => {
        if (active) setPreviewLoading(false);
      });
    }, 180);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [selected, parsedGrams, validGrams]);

  return (
    <form className="quick-catalog meal-tools-form" onSubmit={submit} aria-label={id ? 'Katalog makanan' : 'Food catalog'}>
      <fieldset disabled={busy}>
        {!selected ? (
          <>
            <label htmlFor={searchInputId}>
              {id ? 'Cari di katalog TKPI / USDA / Kalre' : 'Search TKPI / USDA / Kalre catalog'}
              <input
                id={searchInputId}
                autoFocus
                className="input"
                type="search"
                maxLength={120}
                style={{ fontSize: 16, minHeight: 44, border: '1px solid var(--control-border)' }}
                placeholder={id ? 'Ketik nama makanan (mis. nasi putih, telur, ayam)' : 'Type a food name (e.g. white rice, egg, chicken)'}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setFailed(false);
                }}
              />
            </label>

            {searching && !matches && (
              <p role="status" className="section-meta">{id ? 'Memuat katalog…' : 'Loading catalog…'}</p>
            )}

            {matches && (
              matches.length > 0 ? (
                <div className="choice-chip-grid" role="listbox" aria-label={id ? 'Pilihan katalog' : 'Catalog suggestions'}>
                  {matches.map((match) => (
                    <button
                      type="button"
                      role="option"
                      aria-selected={false}
                      className="choice-chip"
                      style={{ minHeight: 44 }}
                      key={`${match.source}:${match.name}`}
                      onClick={() => {
                        setSelected(match);
                        setQuery(match.name);
                      }}
                    >
                      <span>{match.name}</span>
                      <span className="meal-badge" style={{ marginBottom: 0 }}>{catalogSourceTag(match.source)}</span>
                    </button>
                  ))}
                </div>
              ) : (
                <p role="status" className="section-meta">
                  {id ? 'Makanan tidak ditemukan. Coba kata kunci lain.' : 'No matches found. Try another keyword.'}
                </p>
              )
            )}
          </>
        ) : (
          <>
            <div className="comparison-choice-top">
              <div>
                <strong>{selected.name}</strong>{' '}
                <span className="meal-badge" style={{ marginBottom: 0 }}>{catalogSourceTag(selected.source)}</span>
              </div>
              <button
                type="button"
                className="context-action"
                style={{ minHeight: 44 }}
                onClick={() => {
                  setSelected(undefined);
                  setQuery('');
                }}
              >
                {id ? 'Ganti' : 'Change'}
              </button>
            </div>

            <div className="choice-chip-grid" role="group" aria-label={id ? 'Pilih berat cepat' : 'Quick weight presets'}>
              {GRAM_PRESETS.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`choice-chip${parsedGrams === preset ? ' active' : ''}`}
                  style={{ minHeight: 44 }}
                  aria-pressed={parsedGrams === preset}
                  onClick={() => setGrams(String(preset))}
                >
                  {preset}g
                </button>
              ))}
            </div>

            <label htmlFor={gramInputId}>
              {id ? 'Berat bagian yang dimakan (g)' : 'Edible weight (g)'}
              <input
                id={gramInputId}
                ref={amountField}
                className="input"
                type="number"
                required
                min={1}
                max={2000}
                step="any"
                style={{ fontSize: 16, minHeight: 44, border: '1px solid var(--control-border)' }}
                value={grams}
                onChange={(event) => setGrams(event.target.value)}
              />
            </label>

            {validGrams && (preview || previewLoading) && (
              <p className="section-meta" role="status" style={{ margin: '0' }}>
                {previewLoading && !preview
                  ? (id ? 'Menghitung estimasi…' : 'Calculating estimate…')
                  : preview
                    ? `${formatNumber(Math.round(preview.calories), lang)} ${id ? 'kkal' : 'kcal'} · P ${formatNumber(preview.proteinG, lang)} g · K ${formatNumber(preview.carbsG, lang)} g · L ${formatNumber(preview.fatG, lang)} g`
                    : null}
              </p>
            )}

            <button
              className="btn btn-primary"
              type="submit"
              style={{ minHeight: 44 }}
              disabled={!validGrams}
            >
              {id
                ? `Catat · ${validGrams ? formatNumber(parsedGrams, lang) : '0'} g`
                : `Log · ${validGrams ? formatNumber(parsedGrams, lang) : '0'} g`}
            </button>
          </>
        )}
      </fieldset>

      {failed && (
        <p tabIndex={-1} ref={searchError} role="alert" className="error-banner">
          {id ? 'Katalog belum bisa dimuat. Coba lagi.' : 'Could not load the catalog. Try again.'}
        </p>
      )}

      <button className="btn btn-secondary" type="button" style={{ minHeight: 44 }} onClick={onClose}>
        {id ? 'Tutup katalog' : 'Close catalog'}
      </button>
    </form>
  );
}
