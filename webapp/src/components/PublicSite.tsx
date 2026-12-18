import { Compass } from 'lucide-react';
import { useEffect, useState } from 'react';
import '../styles/landing.css';
import type { Language } from '../i18n/translations';
import { siteText } from '../i18n/site';
import {
  CapabilitiesLedger,
  FaqSection,
  LandingHero,
  MealComparatorSection,
  MethodsAndBetaSection
} from './LandingShowcase';
import { ensureGrowthVisit, observeGrowthVisit } from '../utils/growth';
import { botUrl, signupUrl } from '../utils/botLink';
import { Footer, SiteHeader, useSiteLanguage } from './SiteShell';
import { classifyPublicRoute, type PublicRoute } from '../utils/publicRoute';
import { EmptyStateView, LinkButton, SurfaceCard } from './ui';

export { classifyPublicRoute, type PublicRoute };

export function Pricing({ lang, showTrial = true }: { lang: Language; showTrial?: boolean }) {
  return <MethodsAndBetaSection lang={lang} signupUrl={signupUrl} telegramLink={botUrl} showTrial={showTrial} />;
}

export function PublicSite() {
  const [lang, toggleLanguage] = useSiteLanguage();
  const id = lang === 'id';
  const txt = siteText[lang];
  const route = classifyPublicRoute(window.location.pathname);
  const privacy = route === 'privacy';
  const terms = route === 'terms';
  const notFound = route === 'not_found';
  const landing = route === 'landing';
  const [visit] = useState(() => (landing ? ensureGrowthVisit('direct') : null));
  const telegramLink = visit ? `${botUrl}?start=g_${visit.id}` : botUrl;

  useEffect(() => {
    if (!landing) return;
    observeGrowthVisit('direct');
  }, [landing]);

  const pageTitle = privacy
    ? txt.pageTitlePrivacy
    : terms
      ? txt.pageTitleTerms
      : notFound
        ? txt.pageTitleNotFound
        : txt.pageTitleLanding;

  useEffect(() => {
    document.title = pageTitle;
  }, [pageTitle]);

  return (
    <div className="public-site">
      <SiteHeader lang={lang} toggleLanguage={toggleLanguage} />
      {notFound ? (
        <main className="page-width policy-page not-found-page">
          <EmptyStateView
            icon={<Compass size={26} aria-hidden="true" />}
            title={txt.notFoundHeading}
            subtitle={txt.notFoundBody}
            action={
              <div className="not-found-actions">
                <LinkButton variant="primary" href="/landing">
                  {txt.notFoundHome}
                </LinkButton>
                <LinkButton variant="secondary" href="/app">
                  {txt.notFoundOpenApp}
                </LinkButton>
              </div>
            }
          />
        </main>
      ) : privacy || terms ? (
        <main className="page-width policy-page">
          <SurfaceCard variant="stage">
            <h1>{pageTitle}</h1>
            {privacy ? (
              <>
                <p>
                  {id
                    ? 'Masuk ke Kalre dengan email atau akun Telegram. Kalre memakai identitas Telegram yang sama saat kamu masuk lewat kode QR atau bot. Profil, catatan makanan, aktivitas, berat badan, dan percakapan dipakai untuk menjalankan fitur Kalre.'
                    : 'Sign in to Kalre with email or your Telegram account. Kalre uses the same Telegram identity when you sign in by QR code or use the bot. Your profile, meals, activity, weigh-ins, and conversations are used to run Kalre.'}
                </p>
                <p>
                  {id
                    ? 'Firebase menangani akun dan penyimpanan Kalre. Teks dan foto yang kamu kirim diproses secara otomatis untuk analisis nutrisi. Jangan masukkan catatan medis atau data pribadi orang lain.'
                    : 'Firebase handles Kalre accounts and storage. Text and photos you submit are processed automatically for nutrition analysis. Keep medical records and other people’s personal information out of your logs.'}
                </p>
                <p>
                  {id
                    ? 'Kamu bisa menghapus catatan makanan dan aktivitas, atau menghapus seluruh akun langsung dari Pengaturan di dasbor.'
                    : 'You can delete individual meal and activity entries, or delete your entire account directly from Settings.'}
                </p>
              </>
            ) : (
              <>
                <p>
                  {id
                    ? 'Kalre adalah layanan pencatatan makanan, aktivitas, dan berat badan untuk pengguna berusia 19 tahun ke atas. Estimasi nutrisi dan konsultasi bersifat edukatif. Untuk diagnosis atau penanganan medis, hubungi tenaga kesehatan.'
                    : 'Kalre is a food, activity, and weight tracking service for adults aged 19 and over. Nutrition estimates and Q&A are educational. For diagnosis or treatment, consult a healthcare professional.'}
                </p>
                <p>
                  {id
                    ? 'Uji coba beta berlangsung 7 hari dengan 15 cek & pindai otomatis serta catat ulang cepat tanpa batas, tanpa kartu kredit dan tanpa tagihan otomatis. Setelahnya, fitur memerlukan akses aktif atau perpanjangan opsional satu kali lewat Telegram Stars.'
                    : 'The beta trial lasts 7 days with 15 automated checks & scans plus unlimited quick repeat logging, with no credit card and no automatic charges. Continued access is optional via one-time Telegram Stars.'}
                </p>
              </>
            )}
          </SurfaceCard>
        </main>
      ) : (
        <main className="lk-main">
          <LandingHero lang={lang} signupUrl={signupUrl} telegramLink={telegramLink} />
          <CapabilitiesLedger lang={lang} />
          <MealComparatorSection lang={lang} signupUrl={signupUrl} />
          <MethodsAndBetaSection lang={lang} signupUrl={signupUrl} telegramLink={telegramLink} />
          <FaqSection lang={lang} />
        </main>
      )}
      <Footer lang={lang} />
    </div>
  );
}
