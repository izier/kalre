import { Camera, Check, ImagePlus, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { api, ApiError, type ComponentSelection, type FoodItem, type Goal, type PhotoDraft } from '../api/client';
import { componentTotals, scaleComponent } from '../../../backend/src/services/foodComponents';
import type { DailyTargets } from '../../../backend/src/types/domain';
import { apiErrorMessage } from '../i18n/apiFeedback';
import { activityDurationLabel, nutrientLabel } from '../i18n/labels';
import type { Language } from '../i18n/translations';
import { formatDisplayDate } from '../utils/dateFormat';
import { formatNumber } from '../utils/numberFormat';
import { draftRequest, makeDraft, removeLocalDraft, saveLocalDraft } from '../utils/offlineDrafts';
import { encodePhoto, preparePhoto } from '../utils/photo';
import { BarcodeScanner } from './BarcodeScanner';
import { ComponentEditor } from './ComponentEditor';
import { ClarifyFood, FoodEvidenceLabel, FoodReferenceNote } from './FoodEvidence';
import type { LocalPhoto } from './OfflineDrafts';

export type ScanMode = 'photo' | 'barcode' | 'label';
type PortionFactor = 0.5 | 1 | 1.5;
type QuickTweakKey = 'santan' | 'fried' | 'sweet_drink';

const QUICK_TWEAKS: Record<QuickTweakKey, {
  query: string;
  grams: number;
  label: { id: string; en: string };
  preview: (lang: Language) => FoodItem;
}> = {
  santan: {
    query: 'Kuah gulai',
    grams: 45,
    label: { id: '+ Kuah santan', en: '+ Coconut gravy' },
    preview: (lang) => ({
      name: lang === 'id' ? 'Kuah santan / gulai' : 'Coconut curry gravy',
      portion: '45 g',
      calories: 52,
      proteinG: 0.9,
      carbsG: 2.5,
      fatG: 4.3,
      fiberG: 0.2,
      evidence: { kind: 'catalog', source: 'Kalre', code: 'KL086', estimatedGrams: 45 }
    })
  },
  fried: {
    query: 'minyak goreng',
    grams: 10,
    label: { id: '+ Digoreng / berminyak', en: '+ Fried / extra oil' },
    preview: (lang) => ({
      name: lang === 'id' ? 'Minyak goreng' : 'Cooking oil',
      portion: '10 g',
      calories: 88,
      proteinG: 0,
      carbsG: 0,
      fatG: 10,
      fiberG: 0,
      evidence: { kind: 'catalog', source: 'USDA', code: '171015', estimatedGrams: 10 }
    })
  },
  sweet_drink: {
    query: 'Es teh manis',
    grams: 250,
    label: { id: '+ Minuman manis', en: '+ Sweet drink' },
    preview: (lang) => ({
      name: lang === 'id' ? 'Es teh manis' : 'Sweet iced tea',
      portion: '250 g',
      calories: 85,
      proteinG: 0,
      carbsG: 21.5,
      fatG: 0,
      fiberG: 0,
      evidence: { kind: 'catalog', source: 'Kalre', code: 'KL206', estimatedGrams: 250 }
    })
  }
};

function CameraDialog({ lang, onClose, onCapture, onUpload }: {
  lang: Language;
  onClose: () => void;
  onCapture: (image: string) => void;
  onUpload: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const title = useId();
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const id = lang === 'id';

  useEffect(() => {
    let active = true;
    let stream: MediaStream | undefined;
    const element = dialog.current;
    element?.showModal();
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(true);
      return () => { element?.close(); };
    }
    void navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } }).then((media) => {
      stream = media;
      if (active && video.current) video.current.srcObject = stream;
      else stream.getTracks().forEach((track) => track.stop());
    }).catch(() => { if (active) setError(true); });
    return () => {
      active = false;
      stream?.getTracks().forEach((track) => track.stop());
      if (video.current) video.current.srcObject = null;
      element?.close();
    };
  }, []);

  return (
    <dialog ref={dialog} className="plan-confirm camera-dialog" aria-labelledby={title} onCancel={onClose}>
      <h2 id={title}>{id ? 'Ambil foto' : 'Take photo'}</h2>
      <video ref={video} muted autoPlay playsInline hidden={error} onCanPlay={() => setReady(true)} />
      {error && (
        <p role="alert">
          {id ? 'Kamera tidak tersedia. Kamu bisa unggah foto.' : 'The camera is unavailable. You can upload a photo.'}
        </p>
      )}
      <div>
        <button type="button" className="btn btn-secondary" style={{ minHeight: 44 }} onClick={onClose}>
          {id ? 'Batal' : 'Cancel'}
        </button>
        {error ? (
          <button type="button" className="btn btn-primary" style={{ minHeight: 44 }} onClick={onUpload}>
            {id ? 'Unggah foto' : 'Upload photo'}
          </button>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            style={{ minHeight: 44 }}
            disabled={!ready}
            onClick={() => {
              const frame = video.current;
              if (!frame?.videoWidth) return;
              try { onCapture(encodePhoto(frame, frame.videoWidth, frame.videoHeight)); }
              catch { setError(true); }
            }}
          >
            {id ? 'Ambil foto' : 'Capture'}
          </button>
        )}
      </div>
    </dialog>
  );
}

export function PhotoLog({ lang, owner, dateKey, onRefresh, onDraftChange, resume, onResume, initialMode = 'photo' }: {
  lang: Language;
  owner: string;
  dateKey: string;
  targets?: Pick<DailyTargets, 'calories' | 'proteinG' | 'fatG' | 'fiberG'>;
  goal?: Goal;
  onRefresh: () => Promise<void>;
  onDraftChange: () => void;
  resume?: LocalPhoto;
  onResume: () => void;
  initialMode?: ScanMode;
}) {
  const cameraButtonId = useId();
  const uploadId = useId();
  const cameraInput = useRef<HTMLInputElement>(null);
  const uploadInput = useRef<HTMLInputElement>(null);
  const id = lang === 'id';

  const [scanMode, setScanMode] = useState<ScanMode>(initialMode);
  useEffect(() => {
    if (!photo && !pending) setScanMode(initialMode);
  }, [initialMode]);
  const [pending, setPending] = useState<'analyze' | 'save' | 'discard' | 'refine'>();
  const [photo, setPhoto] = useState<PhotoDraft>();
  const [editing, setEditing] = useState(false);
  const [portionFactor, setPortionFactor] = useState<PortionFactor>(1);
  const [quickTweaks, setQuickTweaks] = useState<QuickTweakKey[]>([]);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [localPhotoId, setLocalPhotoId] = useState<string>();

  const resetPreviewTweaks = () => {
    setPortionFactor(1);
    setQuickTweaks([]);
  };

  const analyze = async (image: () => Promise<string> | string, saved?: LocalPhoto) => {
    if (pending || photo) return;
    setPending('analyze');
    setError('');
    setNotice('');
    try {
      const prepared = await image();
      if (!prepared || prepared.length > 1_600_000) throw new Error('Photo too large');
      const local = saved ?? makeDraft(owner, dateKey, { kind: 'photo', image: prepared });
      try {
        if (!navigator.onLine) throw new TypeError('Offline');
        const result = await api.estimateLogPhoto(prepared, local.dateKey, draftRequest(local));
        if (saved && (result.draft as { status?: string }).status === 'confirmed') {
          await removeLocalDraft(saved.id);
          onDraftChange();
          await onRefresh();
          setNotice(`${id ? 'Foto ini sudah tersimpan' : 'This photo was already synced'} · ${formatDisplayDate(result.draft.dateKey, lang)}`);
        } else {
          setLocalPhotoId(saved?.id);
          resetPreviewTweaks();
          setPhoto(result);
        }
      } catch (err) {
        if (!(err instanceof TypeError)) throw err;
        if (!saved) await saveLocalDraft(local);
        onDraftChange();
        setNotice(`${id ? 'Draf foto tersimpan di perangkat' : 'Photo draft saved on this device'} · ${formatDisplayDate(local.dateKey, lang)}`);
      }
    } catch (err) {
      setError(err instanceof ApiError && err.status === 410
        ? (id ? 'Foto ini pernah dihapus. Hapus draf lama ini.' : 'This photo was removed earlier. You can remove the old draft.')
        : err instanceof ApiError
          ? apiErrorMessage(err, lang, 'PHOTO_ANALYSIS_FAILED')
          : (id ? 'Foto belum diproses. Periksa ukuran atau format gambar.' : 'Could not prepare the photo. Check the image size or format.'));
    } finally {
      setPending(undefined);
    }
  };

  useEffect(() => {
    if (!resume || pending || photo) return;
    onResume();
    if (resume.owner === owner) {
      setScanMode('photo');
      cameraInput.current?.closest('.photo-log')?.scrollIntoView({ block: 'nearest' });
      void analyze(() => resume.image, resume);
    }
  }, [resume, pending, photo, owner, onResume]);

  const choose = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (file) void analyze(() => preparePhoto(file));
  };

  const previewMeal = useMemo(() => {
    if (photo?.kind !== 'food') return null;
    const scaled = photo.draft.items.map((item) => scaleComponent(item, portionFactor));
    const additions = quickTweaks.map((key) => QUICK_TWEAKS[key].preview(lang));
    const items = [...scaled, ...additions];
    const totals = portionFactor === 1 && additions.length === 0
      ? photo.draft.totals
      : componentTotals(items);
    return { items, totals };
  }, [lang, photo, portionFactor, quickTweaks]);

  const finish = async (save: boolean, selection?: ComponentSelection) => {
    if (!photo || pending) return;
    setPending(save ? 'save' : 'discard');
    setError('');
    try {
      const dateKey = photo.draft.dateKey;
      if (photo.kind === 'food') {
        const draft = photo.draft;
        if (save) {
          let finalSelection = selection;
          if (!finalSelection && (portionFactor !== 1 || quickTweaks.length > 0)) {
            finalSelection = {
              revision: draft.revision ?? 0,
              edits: [
                ...draft.items.map((_, index) => ({
                  kind: 'existing' as const,
                  index,
                  factor: portionFactor
                })),
                ...quickTweaks.map((key) => ({
                  kind: 'reference' as const,
                  query: QUICK_TWEAKS[key].query,
                  grams: QUICK_TWEAKS[key].grams,
                  factor: 1
                }))
              ]
            };
          }
          await api.confirmFoodPhoto(draft.id, finalSelection);
        } else {
          await api.deleteFoodLog(draft.id, true);
        }
      } else if (save) {
        await api.confirmActivityPhoto(photo.draft.id);
      } else {
        await api.deleteActivityLog(photo.draft.id);
      }
      setPhoto(undefined);
      setEditing(false);
      resetPreviewTweaks();
      if (localPhotoId) {
        await removeLocalDraft(localPhotoId);
        setLocalPhotoId(undefined);
        onDraftChange();
      }
      if (save) {
        setNotice(`${id ? 'Catatan tersimpan' : 'Entry saved'} · ${formatDisplayDate(dateKey, lang)}`);
        await onRefresh();
      }
    } catch {
      setError(id ? 'Perubahan belum tersimpan. Coba lagi.' : 'Could not finish. Try again.');
    } finally {
      setPending(undefined);
    }
  };

  const refine = async (detail: string) => {
    if (pending || photo?.kind !== 'food') return;
    setPending('refine');
    setError('');
    try {
      const draft = await api.updateFoodLog(photo.draft.id, { correction: detail });
      resetPreviewTweaks();
      setPhoto({ kind: 'food', draft });
    } catch (err) {
      throw err;
    } finally {
      setPending(undefined);
    }
  };

  const toggleQuickTweak = (key: QuickTweakKey) => {
    setQuickTweaks((current) =>
      current.includes(key) ? current.filter((item) => item !== key) : [...current, key]
    );
  };

  return (
    <div className="photo-log">
      {notice && <p role="status">{notice}</p>}

      {!photo && (
        <div
          className="segmented"
          role="group"
          aria-label={id ? 'Mode scan' : 'Scan mode'}
          style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', width: '100%', marginBottom: 10 }}
        >
          {([
            ['photo', id ? 'Foto Makanan' : 'Meal Photo'],
            ['barcode', 'Barcode'],
            ['label', id ? 'Label Gizi' : 'Nutrition Label']
          ] as const).map(([modeKey, label]) => (
            <button
              key={modeKey}
              type="button"
              aria-pressed={scanMode === modeKey}
              className={scanMode === modeKey ? 'active' : ''}
              style={{ minHeight: 44, paddingInline: 6 }}
              disabled={Boolean(pending)}
              onClick={() => {
                setError('');
                setScanMode(modeKey);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {cameraOpen && (
        <CameraDialog
          lang={lang}
          onClose={() => setCameraOpen(false)}
          onCapture={(image) => { setCameraOpen(false); void analyze(() => image); }}
          onUpload={() => { setCameraOpen(false); uploadInput.current?.click(); }}
        />
      )}

      {!photo && scanMode === 'photo' && (
        <div className="photo-actions">
          <input
            aria-labelledby={cameraButtonId}
            aria-hidden="true"
            ref={cameraInput}
            className="photo-input"
            type="file"
            accept="image/*"
            capture="environment"
            tabIndex={-1}
            disabled={Boolean(pending)}
            onChange={choose}
          />
          <button
            id={cameraButtonId}
            className="context-action"
            type="button"
            style={{ minHeight: 44 }}
            disabled={Boolean(pending)}
            onClick={() => {
              if (window.matchMedia('(pointer: fine)').matches && typeof navigator.mediaDevices?.getUserMedia === 'function') setCameraOpen(true);
              else cameraInput.current?.click();
            }}
          >
            <Camera size={17} aria-hidden="true" />
            {id ? 'Ambil foto' : 'Take photo'}
          </button>
          <input
            id={uploadId}
            ref={uploadInput}
            className="photo-input"
            type="file"
            accept="image/*"
            disabled={Boolean(pending)}
            onChange={choose}
          />
          <label className="context-action" style={{ minHeight: 44 }} htmlFor={uploadId}>
            <ImagePlus size={17} aria-hidden="true" />
            {id ? 'Unggah foto' : 'Upload photo'}
          </label>
        </div>
      )}

      {!photo && (scanMode === 'barcode' || scanMode === 'label') && (
        <BarcodeScanner
          lang={lang}
          dateKey={dateKey}
          mode={scanMode}
          onModeChange={(nextMode) => setScanMode(nextMode)}
          onLogged={onRefresh}
        />
      )}

      {pending === 'analyze' && (
        <p className="section-meta" role="status">
          {id ? 'Mengenali makanan atau ringkasan olahraga…' : 'Detecting a meal or workout summary…'}
        </p>
      )}

      {photo && (
        <div className="photo-draft">
          <p className="section-meta">
            {id ? 'Simpan ke catatan' : 'Save to diary'} · <time dateTime={photo.draft.dateKey}>
              {formatDisplayDate(photo.draft.dateKey, lang)}
            </time>
          </p>

          {photo.kind === 'food' && previewMeal ? (
            <>
              <strong>{id ? 'Tinjau estimasi makanan' : 'Review meal estimate'}</strong>
              <ul>
                {previewMeal.items.map((item, index) => (
                  <li key={index}>
                    {item.name} · {item.portion} · {formatNumber(Math.round(item.calories), lang)} {id ? 'kkal' : 'kcal'}
                    <FoodEvidenceLabel item={item} lang={lang} />
                  </li>
                ))}
              </ul>
              <p>
                <strong>{formatNumber(Math.round(previewMeal.totals.calories), lang)} {id ? 'kkal' : 'kcal'}</strong> ·{' '}
                {nutrientLabel('protein', previewMeal.totals.proteinG, lang)} ·{' '}
                {nutrientLabel('carbs', previewMeal.totals.carbsG, lang)} ·{' '}
                {nutrientLabel('fat', previewMeal.totals.fatG, lang)} ·{' '}
                {nutrientLabel('fiber', previewMeal.totals.fiberG ?? 0, lang)}
              </p>

              {!editing && (
                <>
                  <div className="choice-chip-grid" role="group" aria-label={id ? 'Pengali porsi' : 'Portion multiplier'}>
                    {([
                      [0.5, '½x'],
                      [1, '1x'],
                      [1.5, '1.5x']
                    ] as const).map(([factor, label]) => (
                      <button
                        key={factor}
                        type="button"
                        className={`choice-chip${portionFactor === factor ? ' active' : ''}`}
                        style={{ minHeight: 44 }}
                        aria-pressed={portionFactor === factor}
                        disabled={Boolean(pending)}
                        onClick={() => setPortionFactor(factor)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="choice-chip-grid" role="group" aria-label={id ? 'Tambahan cepat' : 'Quick additions'}>
                    {(['santan', 'fried', 'sweet_drink'] as const).map((tweakKey) => {
                      const active = quickTweaks.includes(tweakKey);
                      return (
                        <button
                          key={tweakKey}
                          type="button"
                          className={`choice-chip${active ? ' active' : ''}`}
                          style={{ minHeight: 44 }}
                          aria-pressed={active}
                          disabled={Boolean(pending)}
                          onClick={() => toggleQuickTweak(tweakKey)}
                        >
                          {QUICK_TWEAKS[tweakKey].label[lang]}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              <FoodReferenceNote items={previewMeal.items} lang={lang} />
              {!editing && photo.draft.clarification && (
                <ClarifyFood key={photo.draft.revision} lang={lang} question={photo.draft.clarification} onRefine={refine} />
              )}
            </>
          ) : photo.kind === 'activity' ? (
            <>
              <strong>{id ? 'Tinjau ringkasan olahraga' : 'Review workout summary'}</strong>
              <p>{photo.draft.name} · {activityDurationLabel(photo.draft, lang)} · {formatNumber(photo.draft.caloriesBurned, lang)} {id ? 'kkal' : 'kcal'}</p>
            </>
          ) : null}

          {editing && photo.kind === 'food' ? (
            <ComponentEditor
              lang={lang}
              items={photo.draft.items}
              totals={photo.draft.totals}
              revision={photo.draft.revision}
              onSave={(selection) => finish(true, selection)}
              onCancel={() => setEditing(false)}
            />
          ) : (
            <div className="meal-tools-actions">
              <button type="button" className="btn btn-primary" style={{ minHeight: 44 }} disabled={Boolean(pending)} onClick={() => void finish(true)}>
                <Check size={16} aria-hidden="true" />
                {id ? 'Simpan' : 'Save'}
              </button>
              {photo.kind === 'food' && (
                <button
                  type="button"
                  className="btn btn-secondary"
                  style={{ minHeight: 44 }}
                  disabled={Boolean(pending)}
                  onClick={() => {
                    resetPreviewTweaks();
                    setEditing(true);
                  }}
                >
                  {id ? 'Ubah komponen' : 'Edit components'}
                </button>
              )}
              <button type="button" className="btn btn-secondary" style={{ minHeight: 44 }} disabled={Boolean(pending)} onClick={() => void finish(false)}>
                <X size={16} aria-hidden="true" />
                {id ? 'Buang' : 'Discard'}
              </button>
            </div>
          )}
        </div>
      )}

      {error && <p role="alert" className="error-banner">{error}</p>}
    </div>
  );
}
