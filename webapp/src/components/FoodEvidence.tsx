import { useId, useState } from 'react';
import { foodEvidenceDetail, foodEvidenceLabel, foodSourceUrls } from '../../../backend/src/services/foodEvidence';
import type { FoodItem } from '../api/client';
import type { Language } from '../i18n/translations';
import { formatNumber } from '../utils/numberFormat';

export function FoodEvidenceLabel({ item, lang }: { item: FoodItem; lang: Language }) {
  const evidence = item.evidence;
  const label = foodEvidenceLabel(item, lang);
  const detail = foodEvidenceDetail(item);
  const estimatedGrams = evidence && 'estimatedGrams' in evidence && typeof evidence.estimatedGrams === 'number'
    ? evidence.estimatedGrams
    : undefined;
  const gramsSuffix = estimatedGrams !== undefined ? ` · ~${formatNumber(estimatedGrams, lang)} g` : '';
  const preparation = evidence && (evidence.kind === 'reference' || evidence.kind === 'catalog') ? evidence.preparation : undefined;

  const href = evidence && (evidence.kind === 'reference' || evidence.kind === 'catalog') &&
    (evidence.source === 'TKPI' || evidence.source === 'USDA')
    ? foodSourceUrls[evidence.source]
    : undefined;

  if (href) {
    return (
      <span className="food-evidence">
        <a href={href} target="_blank" rel="noreferrer" title={detail}>{label}</a>
        {gramsSuffix}
        {preparation && <span>{preparation}</span>}
      </span>
    );
  }

  return (
    <span className="food-evidence" title={detail}>
      {label}
      {gramsSuffix}
      {preparation && <span>{preparation}</span>}
    </span>
  );
}

export function FoodReferenceNote({ items, lang, personal }: { items: FoodItem[]; lang: Language; personal?: boolean }) {
  const id = lang === 'id';
  const tkpi = items.some((item) => item.evidence?.kind === 'reference' && item.evidence.source === 'TKPI');
  if (!tkpi && !personal) return null;
  return (
    <p className="muted food-source-note">
      {personal && (id ? 'Porsi dari catatan pribadi. ' : 'Serving from your records. ')}
      {tkpi && (id ? 'TKPI memakai berat bagian yang dimakan.' : 'TKPI uses edible weight.')}
    </p>
  );
}

export function ClarifyFood({ question, lang, onRefine }: { question: string; lang: Language; onRefine: (detail: string) => Promise<void> }) {
  const id = lang === 'id';
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function refine() {
    setBusy(true);
    setFailed(false);
    try {
      await onRefine(detail.trim());
      setDetail('');
      setOpen(false);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="food-clarification">
      <p>{question}</p>
      <div className="meal-tools-disclosure">
        <button
          type="button"
          className="context-action"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((current) => !current)}
        >
          {id ? 'Tambah rincian (opsional)' : 'Add a detail (optional)'}
        </button>
        {open && (
          <div id={panelId} className="meal-tools-form">
            <label>
              {id ? 'Rincian makanan' : 'Meal detail'}
              <input
                className="input"
                style={{ fontSize: 16 }}
                value={detail}
                maxLength={300}
                disabled={busy}
                onChange={(event) => setDetail(event.target.value)}
              />
            </label>
            <button
              className="btn btn-secondary"
              type="button"
              style={{ minHeight: 44 }}
              disabled={busy || !detail.trim()}
              onClick={() => void refine()}
            >
              {busy ? (id ? 'Mengecek…' : 'Checking…') : (id ? 'Perbarui estimasi' : 'Update estimate')}
            </button>
            {failed && (
              <p className="error-banner" role="alert">
                {id ? 'Estimasi belum bisa diperbarui.' : 'Could not update the estimate.'}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
