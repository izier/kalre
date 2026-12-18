import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, ApiError, type QuickSaveReceipt } from '../api/client';
import type { Language } from '../i18n/translations';
import { lastDraftProfile, listLocalDrafts, makeDraft, removeLocalDraft, saveLocalDraft, submitQuickDraft, type LocalDraft } from '../utils/offlineDrafts';
import { preparePhoto } from '../utils/photo';
import { appLanguage, saveAppLanguage } from '../utils/appLanguage';

export type LocalPhoto = Extract<LocalDraft, { kind: 'photo' }>;

export function OfflineCapture() {
  const [lang, setLang] = useState<Language>(appLanguage);
  const id = lang === 'id';
  const session = lastDraftProfile();
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    document.documentElement.lang = lang;
    saveAppLanguage(lang);
  }, [lang]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  const save = async (file?: File) => {
    if (!session || busy || (!file && !text.trim())) return;
    setBusy(true);
    setMessage('');
    try {
      const parts = new Intl.DateTimeFormat('en-CA', { timeZone: session.timezone, year: 'numeric', month: '2-digit', day: '2-digit' })
        .formatToParts(new Date());
      const dateKey = ['year', 'month', 'day'].map((key) => parts.find(({ type }) => type === key)?.value).join('-');
      const content = file
        ? { kind: 'photo' as const, image: await preparePhoto(file) }
        : { kind: 'text' as const, text: text.trim() };
      await saveLocalDraft(makeDraft(session.owner, dateKey, content));
      if (!file) setText('');
      setMessage(id ? 'Draf tersimpan di perangkat.' : 'Draft saved on this device.');
    } catch { setMessage(id ? 'Draf belum tersimpan. Periksa ruang penyimpanan atau ukuran foto.' :
      'Could not save the draft. Check device storage or photo size.'); }
    finally { setBusy(false); }
  };
  return <main className="offline-page page-width">
    <div className="dashboard-card-heading"><h1>{id ? 'Draf offline Kalre' : 'Kalre offline drafts'}</h1>
      <button
        className="btn"
        type="button"
        aria-label={id ? 'Switch to English' : 'Ganti ke Bahasa Indonesia'}
        onClick={() => setLang(id ? 'en' : 'id')}
      >
        {id ? 'EN' : 'ID'}
      </button></div>
    <p>{session ? (id ? 'Draf baru disimpan di perangkat ini. Masuk ke profil yang sama untuk meninjau dan menyinkronkannya.' :
      'New drafts stay on this device. Sign in to the same profile to review and sync them.') :
      (id ? 'Sambungkan ke internet dan masuk sekali untuk menyiapkan draf offline.' : 'Connect and sign in once to enable offline drafts.')}</p>
    {session && <form className="coach-fields" onSubmit={(event: FormEvent) => { event.preventDefault(); void save(); }}>
      <label>{id ? 'Catatan makan' : 'Meal note'}<textarea className="input" maxLength={1500} rows={3} value={text}
        onChange={(event) => setText(event.target.value)} /></label>
      <button type="submit" className="btn btn-primary" disabled={busy || !text.trim()}>{id ? 'Simpan teks sebagai draf' : 'Save text draft'}</button>
      <label>{id ? 'Foto makanan atau latihan' : 'Food or workout photo'}
        <input type="file" className="input" accept="image/*" capture="environment" disabled={busy} onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void save(file);
        }} />
      </label>
    </form>}
    {message && <p role="status">{message}</p>}
    <button className="btn btn-secondary" type="button" onClick={() => {
      if (online) location.assign(location.pathname); else location.reload();
    }}>
      {online ? (id ? 'Buka Kalre' : 'Open Kalre') : (id ? 'Periksa koneksi' : 'Check connection')}
    </button>
  </main>;
}

export function OfflineDraftQueue({ owner, lang, revision, excludeId, onPhoto, onSaved }: {
  owner: string; lang: Language; revision: number; excludeId?: string; onPhoto: (draft: LocalPhoto) => void;
  onSaved: (receipt: QuickSaveReceipt, requestId: string) => Promise<void>;
}) {
  const id = lang === 'id';
  const [drafts, setDrafts] = useState<LocalDraft[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [reload, setReload] = useState(0);
  const [retryId, setRetryId] = useState<string>();
  const [attentionIds, setAttentionIds] = useState<Set<string>>(() => new Set());
  const status = useRef<HTMLParagraphElement>(null);
  useEffect(() => { if (notice && !busy) status.current?.focus(); }, [notice, busy]);
  useEffect(() => {
    let current = true;
    listLocalDrafts(owner).then((list) => { if (current) setDrafts(list); }).catch(() => {});
    return () => { current = false; };
  }, [owner, revision, reload]);
  const update = async (draft: LocalDraft, action: 'remove' | 'sync' | 'retry') => {
    if (action !== 'remove' && draft.kind === 'photo') { onPhoto(draft); return; }
    setBusy(true);
    setNotice(action === 'remove' ? '' : (id ? 'Memeriksa status penyimpanan…' : 'Checking save status…'));
    try {
      if (action !== 'remove' && draft.kind !== 'photo') {
        let receipt: QuickSaveReceipt | undefined;
        if (draft.attempted) {
          const status = await api.quickSaveStatus(draft.kind === 'text' ? 'food' : 'activity', draft.id);
          if (status.state === 'removed') {
            setAttentionIds((current) => new Set(current).add(draft.id));
            setNotice(id ? 'Catatan ini sudah dihapus. Hapus draf lama ini.' : 'This entry was removed. You can remove the old draft.');
            return;
          }
          if (status.state === 'processing') {
            setRetryId(undefined);
            setNotice(id ? 'Catatan sedang diproses. Periksa status lagi.' : 'The entry is still being processed. Check its status again.');
            return;
          }
          if (status.state === 'saved') receipt = status.receipt;
          else if (action !== 'retry') {
            setRetryId(draft.id);
            setNotice(id ? 'Penyimpanan belum selesai. Coba simpan lagi.' : 'The save is incomplete. Retry to finish it.');
            return;
          }
        }
        if (!receipt) {
          const attempted = { ...draft, attempted: true } as const;
          await saveLocalDraft(attempted);
          setDrafts((list) => list.map((entry) => entry.id === draft.id ? attempted : entry));
          setNotice(id ? 'Menyimpan…' : 'Saving…');
          receipt = await submitQuickDraft(attempted);
        }
        await removeLocalDraft(draft.id).catch(() => {});
        setDrafts((list) => list.filter((entry) => entry.id !== draft.id));
        setRetryId(undefined);
        setNotice('');
        await onSaved(receipt, draft.id);
        return;
      }
      await removeLocalDraft(draft.id);
      setReload((version) => version + 1);
      setNotice(id ? 'Draf dihapus.' : 'Draft removed.');
    } catch (error) {
      if (error instanceof ApiError && (error.status === 410 || ['QUICK_LOG_LEGACY', 'QUICK_LOG_CONFLICT'].includes(error.code ?? ''))) {
        setAttentionIds((current) => new Set(current).add(draft.id));
      }
      setNotice(error instanceof ApiError && error.code ? error.message :
        (id ? 'Penyimpanan perlu diperiksa. Draf masih ada di perangkat.' : 'The save needs attention. The draft is still on this device.'));
      setRetryId(undefined);
    } finally { setBusy(false); }
  };
  const visibleDrafts = drafts.filter((draft) => draft.id !== excludeId);
  if (!visibleDrafts.length && !notice) return null;
  return <section className="card coach-card offline-queue">
    <h2>{id ? 'Draf di perangkat ini' : 'Drafts on this device'}</h2>
    {notice && <p role="status" ref={status} tabIndex={-1}>{notice}</p>}
    {visibleDrafts.map((draft) => <div key={draft.id} className="local-draft">
      <p><strong>{draft.kind === 'photo' ? (id ? 'Foto' : 'Photo') : draft.text.slice(0, 100)}</strong>
        <span className="muted"> · {draft.dateKey}</span></p>
      <div className="coaching-controls">
        {!attentionIds.has(draft.id) && <button type="button" className="btn btn-secondary" disabled={busy}
          onClick={() => void update(draft, retryId === draft.id ? 'retry' : 'sync')}>
          {draft.kind === 'photo' ? (id ? 'Tinjau foto' : 'Review photo')
            : retryId === draft.id ? (id ? 'Coba simpan lagi' : 'Retry save')
            : draft.attempted ? (id ? 'Periksa status penyimpanan' : 'Check save status')
            : (id ? 'Sinkronkan catatan' : 'Sync note')}
        </button>}
        <button type="button" className="btn" disabled={busy} onClick={() => void update(draft, 'remove')}>{id ? 'Hapus draf' : 'Remove draft'}</button>
      </div>
    </div>)}
  </section>;
}
