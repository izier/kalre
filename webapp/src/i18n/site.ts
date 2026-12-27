import type { Language } from './translations';

export interface SiteDictionary {
  navLabel: string;
  navCapabilities: string;
  navTryIt: string;
  navBetaAccess: string;
  chooseLanguage: string;
  toggleTheme: string;
  signIn: string;
  startFree: string;
  footerInfoLabel: string;
  footerTagline: string;
  terms: string;
  privacy: string;
  telegramLink: string;
  taglinePill: string;
  heroTitle: string;
  heroSubtitle: string;
  heroPrimaryCta: string;
  heroSecondaryCta: string;
  continueAsGuest: string;
  heroTrust: string;
  platformsLabel: string;
  modeLog: string;
  modeCheck: string;
  modeChat: string;
  modePlan: string;
  remainingToday: string;
  stripBetaTitle: string;
  stripBetaSub: string;
  stripBasisTitle: string;
  stripBasisSub: string;
  stripFaqTitle: string;
  stripFaqSub: string;
  customLimitsToggle: string;
  carryToSignup: string;
  closeLabel: string;
  pageTitleLanding: string;
  pageTitlePrivacy: string;
  pageTitleTerms: string;
  pageTitleNotFound: string;
  notFoundHeading: string;
  notFoundBody: string;
  notFoundHome: string;
  notFoundOpenApp: string;
  ledgerKicker: string;
  ledgerTitle: string;
  ledgerSubtitle: string;
  comparatorKicker: string;
  comparatorTitle: string;
  comparatorSubtitle: string;
  methodsKicker: string;
  methodsTitle: string;
  pricingKicker: string;
  pricingTitle: string;
  pricingSubtitle: string;
  betaTitle: string;
  betaPrice: string;
  betaTag: string;
  includedTitle: string;
  pricingCta: string;
  pricingNote: string;
  faqKicker: string;
  faqTitle: string;
}

export const siteText: Record<Language, SiteDictionary> = {
  id: {
    navLabel: 'Navigasi utama',
    navCapabilities: 'Fitur',
    navTryIt: 'Coba',
    navBetaAccess: 'Akses Beta',
    chooseLanguage: 'Pilih bahasa',
    toggleTheme: 'Ubah tema terang atau gelap',
    signIn: 'Masuk',
    startFree: 'Coba Gratis',
    footerInfoLabel: 'Informasi Kalre',
    footerTagline: 'Foto. Catat. Web, iOS, Android & Telegram.',
    terms: 'Ketentuan',
    privacy: 'Privasi',
    telegramLink: 'Kalre di Telegram',
    taglinePill: 'Foto. Catat.',
    heroTitle: 'Catat makan, cek menu, dan pantau gizi harian.',
    heroSubtitle:
      'Coba simulasi langsung di samping: foto piring, bandingkan makan siang, chat 1 baris, dan hitung target.',
    heroPrimaryCta: 'Uji coba 7 hari',
    heroSecondaryCta: 'Buka di Telegram',
    continueAsGuest: 'Lanjutkan sebagai Tamu',
    heroTrust: 'Gratis selama beta · Tanpa kartu kredit',
    platformsLabel: 'iOS · Android · Web · Telegram',
    modeLog: 'Catat',
    modeCheck: 'Cek',
    modeChat: 'Chat',
    modePlan: 'Target',
    remainingToday: 'Sisa hari ini',
    stripBetaTitle: 'Uji coba beta 7 hari',
    stripBetaSub: '15 cek otomatis + catat ulang tanpa batas',
    stripBasisTitle: 'Referensi jelas',
    stripBasisSub: 'TKPI, USDA, BPOM Atwater & EER-2023',
    stripFaqTitle: 'Pertanyaan umum',
    stripFaqSub: 'Sinkron Web/Telegram, privasi & biaya',
    customLimitsToggle: 'Sesuaikan batas & bawa ke daftar',
    carryToSignup: 'Bawa batas ini ke akun',
    closeLabel: 'Tutup',
    pageTitleLanding: 'kalre · Foto. Catat.',
    pageTitlePrivacy: 'Privasi Kalre',
    pageTitleTerms: 'Ketentuan Kalre',
    pageTitleNotFound: '404 · Halaman tidak ditemukan · kalre',
    notFoundHeading: '404 · Halaman tidak ditemukan',
    notFoundBody: 'Halaman yang kamu cari tidak tersedia atau alamatnya sudah berubah.',
    notFoundHome: 'Kembali ke Beranda',
    notFoundOpenApp: 'Buka Aplikasi',
    ledgerKicker: 'Cara Kalre bekerja',
    ledgerTitle: 'Empat alur nyata dari sebelum pesan sampai evaluasi Minggu.',
    ledgerSubtitle: 'Dirancang untuk makanan Indonesia sehari-hari.',
    comparatorKicker: 'Simulasi interaktif',
    comparatorTitle: 'Uji pembanding menu sebelum memesan.',
    comparatorSubtitle: 'Atur batas Rupiah dan gizi, lalu bawa saat mendaftar.',
    methodsKicker: 'Basis perhitungan',
    methodsTitle: 'Angka rujukan yang jelas, bukan tebakan acak.',
    pricingKicker: 'Akses Beta Tertutup',
    pricingTitle: 'Uji coba 7 hari tanpa kartu kredit.',
    pricingSubtitle: 'Tidak ada tagihan otomatis setelah masa uji coba berakhir.',
    betaTitle: 'Uji Coba Beta Kalre',
    betaPrice: 'Rp0 selama 7 hari',
    betaTag: 'Tanpa kartu',
    includedTitle: 'Yang didapat selama uji coba:',
    pricingCta: 'Mulai gratis 7 hari',
    pricingNote: 'Perpanjangan opsional tersedia satu kali lewat Telegram Stars tanpa langganan otomatis.',
    faqKicker: 'Pertanyaan umum',
    faqTitle: 'Hal yang sering ditanyakan.'
  },
  en: {
    navLabel: 'Main navigation',
    navCapabilities: 'Capabilities',
    navTryIt: 'Try it',
    navBetaAccess: 'Beta Access',
    chooseLanguage: 'Choose language',
    toggleTheme: 'Toggle light or dark appearance',
    signIn: 'Sign in',
    startFree: 'Start Free',
    footerInfoLabel: 'Kalre information',
    footerTagline: 'Snap it. Track it. Web, iOS, Android & Telegram.',
    terms: 'Terms',
    privacy: 'Privacy',
    telegramLink: 'Kalre on Telegram',
    taglinePill: 'Snap it. Track it.',
    heroTitle: 'Log meals, check menus, and track daily nutrition.',
    heroSubtitle:
      'Try the live demo: break down a plate, compare lunch options, log in one line, and tune your target.',
    heroPrimaryCta: 'Start 7-day trial',
    heroSecondaryCta: 'Open in Telegram',
    continueAsGuest: 'Continue as Guest',
    heroTrust: 'Free during beta · No credit card',
    platformsLabel: 'iOS · Android · Web · Telegram',
    modeLog: 'Log',
    modeCheck: 'Check',
    modeChat: 'Chat',
    modePlan: 'Plan',
    remainingToday: 'Left today',
    stripBetaTitle: '7-day beta trial',
    stripBetaSub: '15 smart checks + unlimited quick repeats',
    stripBasisTitle: 'Published references',
    stripBasisSub: 'TKPI, USDA, BPOM Atwater & EER-2023',
    stripFaqTitle: 'Questions & FAQ',
    stripFaqSub: 'Web/Telegram sync, privacy & pricing',
    customLimitsToggle: 'Customize limits & carry to sign-up',
    carryToSignup: 'Carry limits to sign-up',
    closeLabel: 'Close',
    pageTitleLanding: 'kalre · Snap it. Track it.',
    pageTitlePrivacy: 'Kalre privacy',
    pageTitleTerms: 'Kalre terms',
    pageTitleNotFound: '404 · Page not found · kalre',
    notFoundHeading: '404 · Page not found',
    notFoundBody: 'The page you are looking for does not exist or may have moved.',
    notFoundHome: 'Back to Home',
    notFoundOpenApp: 'Open App',
    ledgerKicker: 'How Kalre works',
    ledgerTitle: 'Four practical workflows from ordering lunch to Sunday review.',
    ledgerSubtitle: 'Built around everyday Indonesian and home meals.',
    comparatorKicker: 'Interactive simulator',
    comparatorTitle: 'Test the pre-meal comparator with live limits.',
    comparatorSubtitle: 'Set a Rupiah ceiling and carry your limits into sign-up.',
    methodsKicker: 'Calculation basis',
    methodsTitle: 'Published references, open to inspection.',
    pricingKicker: 'Closed Beta Access',
    pricingTitle: '7-day free trial with no credit card.',
    pricingSubtitle: 'Nothing auto-renews when your trial ends.',
    betaTitle: 'Kalre Beta Trial',
    betaPrice: 'Rp0 for 7 days',
    betaTag: 'No card needed',
    includedTitle: 'Included in the trial:',
    pricingCta: 'Start 7-day free trial',
    pricingNote: 'Optional one-time extensions are available via Telegram Stars with no recurring billing.',
    faqKicker: 'Questions',
    faqTitle: 'Frequently asked questions.'
  }
};
