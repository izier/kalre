import { useEffect, useState } from 'react';
import { api } from '../api/client';
import type { Language } from '../i18n/translations';
import { pilotBudgets, trainerRoles, type TrainerInterest } from '../../../backend/src/types/growthPilot';

const roleLabels = { id: ['Pelatih', 'Pengelola komunitas', 'Peserta'], en: ['Trainer', 'Community organizer', 'Participant'] };
const budgetLabels = {
  id: ['Di bawah Rp100.000', 'Rp100.000–249.000', 'Rp250.000 atau lebih', 'Belum tahu'],
  en: ['Under Rp100,000', 'Rp100,000–249,000', 'Rp250,000 or more', 'Unsure']
};

export function TrainerPreview({ lang }: { lang: Language }) {
  const id = lang === 'id';
  const screens = id ? ['Undangan', 'Izin & ringkasan', 'Komunitas', 'Laporan'] : ['Invitation', 'Consent & summary', 'Community', 'Report'];
  const [screen, setScreen] = useState(0);
  const [consent, setConsent] = useState(false);
  const [invitation, setInvitation] = useState(false);
  return <section className="public-example trainer-preview">
    <h1>{id ? 'Kalre untuk pelatih dan komunitas' : 'Kalre for trainers and communities'}</h1>
    <p>{id ? 'Prototipe interaktif dengan data contoh. Undangan, izin, dan umpan balik di sini adalah simulasi.' :
      'Interactive prototype with sample data. Invitations, consent, and feedback here are simulated.'}</p>
    <div className="hero-actions">
      {screens.map((label, index) => <button key={label} type="button" aria-pressed={screen === index}
        className={`site-button ${screen === index ? 'site-button-dark' : 'site-button-outline'}`}
        onClick={() => setScreen(index)}>{label}</button>)}
    </div>
    <div className="example-card">
      {screen === 0 && <>
        <h2>{id ? 'Undang peserta contoh' : 'Invite a sample client'}</h2>
        <p>{id ? 'Studio Langkah · Peserta Mira · 7 hari' : 'Studio Langkah · Client Mira · 7 days'}</p>
        <button type="button" className="site-button site-button-outline" onClick={() => setInvitation(!invitation)}>
          {id ? 'Simulasikan undangan' : 'Simulate invitation'}</button>
        {invitation && <p role="status">{id ? 'Undangan contoh menunggu persetujuan Mira.' : 'Sample invitation awaiting Mira’s approval.'}</p>}
      </>}
      {screen === 1 && <>
        <h2>{id ? 'Izin berbagi ringkasan' : 'Permission to share a summary'}</h2>
        <label className="demo-checkbox"><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
          {id ? 'Simulasikan izin Mira untuk berbagi jumlah hari yang dicatat.' : 'Simulate Mira’s consent to share the number of logged days.'}</label>
        <p>{consent ? (id ? 'Mira mencatat makanan pada 4 dari 7 hari.' : 'Mira logged food on 4 of 7 days.')
          : (id ? 'Ringkasan terkunci sampai peserta memberi izin.' : 'The summary is locked until the client consents.')}</p>
        {consent && <p>{id ? 'Contoh umpan balik pelatih. Pilih satu rutinitas makan yang mudah diulang.' :
          'Sample trainer feedback. Choose one meal routine you can easily repeat.'}</p>}
      </>}
      {screen === 2 && <>
        <h2>{id ? 'Tantangan kelompok contoh' : 'Sample group challenge'}</h2>
        <p>{id ? 'Periksa catatan pada satu hari minggu ini. 6 dari 10 peserta sudah ikut.' :
          'Review one diary day this week. 6 of 10 participants joined in.'}</p>
      </>}
      {screen === 3 && <>
        <h2>{id ? 'Laporan mingguan Studio Langkah' : 'Studio Langkah weekly report'}</h2>
        {consent ? <p>{id ? 'Contoh progres Mira. Empat hari dengan catatan, dua ditinjau.' :
          'Sample progress for Mira. Four logged days and two reviewed.'}</p> :
          <p>{id ? 'Aktifkan izin contoh untuk melihat progres Mira.' : 'Enable sample consent to see Mira’s progress.'}</p>}
        <p>{id ? 'Contoh laporan bermerek · Studio Langkah × Kalre' : 'Example branded report · Studio Langkah × Kalre'}</p>
      </>}
    </div>
    <a className="site-button site-button-dark" href="/app?tab=trainer">
      {id ? 'Nyatakan minat pada pilot berbayar' : 'Register interest in a paid pilot'}
    </a>
  </section>;
}

export function TrainerInterestForm({ lang }: { lang: Language }) {
  const id = lang === 'id';
  const [interest, setInterest] = useState<TrainerInterest | null>();
  const [role, setRole] = useState<TrainerInterest['role']>('trainer');
  const [budget, setBudget] = useState<TrainerInterest['budget']>('unsure');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    api.getTrainerInterest(controller.signal).then(({ interest }) => {
      if (controller.signal.aborted) return;
      setInterest(interest);
      if (interest) { setRole(interest.role); setBudget(interest.budget); }
    }).catch(() => {
      if (!controller.signal.aborted) setNotice(id ? 'Minat sebelumnya belum termuat.' : 'Could not load your previous response.');
    });
    return () => controller.abort();
  }, [id]);
  const save = async (next: TrainerInterest | null) => {
    setBusy(true);
    setNotice('');
    try {
      const result = await api.setTrainerInterest(next);
      setInterest(result.interest);
      setNotice(next ? (id ? 'Minat tersimpan.' : 'Interest saved.') : (id ? 'Minat ditarik.' : 'Interest withdrawn.'));
    } catch { setNotice(id ? 'Perubahan belum tersimpan.' : 'Could not save the change.'); }
    finally { setBusy(false); }
  };
  return <section className="card trainer-form">
    <h2>{id ? 'Minat pilot pelatih dan komunitas' : 'Trainer and community pilot interest'}</h2>
    <p>{id ? 'Beri tahu peran dan kisaran biaya bulanan yang bersedia kamu pertimbangkan. Formulir ini tidak menagih biaya atau membagikan jurnalmu.' :
      'Tell us your role and the monthly price you would consider. This form does not charge you or share your diary.'}</p>
    <form className="coach-fields" onSubmit={(event) => { event.preventDefault(); void save({ role, budget }); }}>
      <label>{id ? 'Peran' : 'Role'}<select className="input" value={role} onChange={(event) => setRole(event.target.value as TrainerInterest['role'])}>
        {trainerRoles.map((value, index) => <option value={value} key={value}>{roleLabels[lang][index]}</option>)}
      </select></label>
      <label>{id ? 'Kisaran biaya per bulan' : 'Monthly budget'}<select className="input" value={budget} onChange={(event) =>
        setBudget(event.target.value as TrainerInterest['budget'])}>
        {pilotBudgets.map((value, index) => <option value={value} key={value}>{budgetLabels[lang][index]}</option>)}
      </select></label>
      <div className="coaching-controls">
        <button type="submit" className="btn btn-primary" disabled={busy}>{id ? 'Simpan minat' : 'Save interest'}</button>
        {interest && <button className="btn" type="button" disabled={busy} onClick={() => void save(null)}>
          {id ? 'Tarik minat' : 'Withdraw interest'}</button>}
      </div>
    </form>
    {notice && <p role="status">{notice}</p>}
    <a href="/trainer" target="_blank" rel="noreferrer">{id ? 'Buka prototipe' : 'Open the prototype'}</a>
  </section>;
}
