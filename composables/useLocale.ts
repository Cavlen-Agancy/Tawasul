import { computed, readonly } from 'vue'

// Tawasul Academy — site-wide locale (Arabic / English).
// The choice is persisted in a cookie so SSR renders the right language
// (no flash of the wrong language on reload). First visit (no cookie)
// renders Arabic on the server, then the client plugin applies the
// device/browser language once and saves it to the cookie.

export type SiteLocale = 'ar' | 'en'

export interface LText {
  ar: string
  en: string
}

const COOKIE_KEY = 'tawasul-locale'
const LEGACY_STORAGE_KEY = 'tawasul-locale'

const translations = {
  en: {
    // Locale toggle
    'locale.switch': 'Switch language',
    // Meta (homepage)
    'meta.homeTitle': 'Tawasul Academy — We Connect, We Understand, We Support',
    'meta.homeDesc': 'Tawasul Academy — psychological, educational and family counseling and speech therapy, online and in person, with full confidentiality.',
    'meta.homeOgDesc': 'Your safe space for psychological, educational and family support — book online or in person.',
    'meta.loginTitle': 'Log in — Tawasul Academy',
    'meta.registerTitle': 'Create your account — Tawasul Academy',
    'meta.forgotTitle': 'Reset your password — Tawasul Academy',
    'meta.resetTitle': 'Set a new password — Tawasul Academy',
    // Nav / layout
    'nav.skip': 'Skip to content',
    'nav.main': 'Main navigation',
    'nav.mobile': 'Mobile navigation',
    'nav.menu': 'Menu',
    'nav.homeAria': 'Tawasul Academy — Home',
    'nav.dashboard': 'Dashboard',
    'nav.dashboardFull': 'Dashboard',
    'nav.logout': 'Log out',
    'nav.logoutFull': 'Log out',
    'nav.login': 'Log in',
    'nav.bookNow': 'Book now',
    // Footer
    'footer.tagline': 'We connect... we understand... we support',
    'footer.about': 'Tawasul Academy is a leading platform specialized in psychological, educational and family counseling and speech therapy services, to the highest standards of quality and full confidentiality.',
    'footer.aboutMobile': 'A leading platform for psychological, educational and family counseling and speech therapy, to the highest standards of quality and privacy.',
    'footer.quickLinks': 'Quick Links',
    'footer.services': 'Our Services',
    'footer.contactUs': 'Contact Us',
    'footer.address': 'Cairo, Egypt',
    'footer.hours': 'Sat - Thu (10 AM to 10 PM)',
    'footer.rights': 'Tawasul Academy — All rights reserved.',
    'footer.privacy': 'Privacy & Confidentiality Policy',
    'footer.ethics': 'Professional Code of Ethics',
    'footer.social': 'Social media',
    'footer.service.psychological': 'Psychological Counseling',
    'footer.service.family': 'Marriage & Family Counseling',
    'footer.service.educational': 'Educational Counseling',
    'footer.service.speech': 'Speech & Language Therapy',
    'footer.service.skills': 'Skills Development',
    'footer.service.behavior': 'Behavior Modification',
    // Login page
    'login.title': 'Welcome back',
    'login.subtitle': 'Log in to your Tawasul Academy account.',
    'login.email': 'Email',
    'login.password': 'Password',
    'login.passwordPlaceholder': 'Your password',
    'login.forgot': 'Forgot password?',
    'login.submit': 'Log in',
    'login.submitting': 'Logging in…',
    'login.noAccount': "Don't have an account?",
    'login.register': 'Register',
    'login.error.emailInvalid': 'Please enter a valid email address',
    'login.error.passwordRequired': 'Password is required',
    // Homepage — hero
    'home.heroA': 'We connect',
    'home.heroB': 'we understand',
    'home.heroC': 'we support',
    'home.heroSubtitle': 'We help you restore your psychological and family balance through counseling and therapy sessions built on solid scientific foundations, with an elite group of certified consultants and specialists.',
    'home.clientName': 'Client name',
    'home.namePlaceholder': 'Enter your full name',
    'home.phone': 'Phone / WhatsApp',
    'home.serviceType': 'Consultation type',
    'home.serviceTypePlaceholder': 'Consultation type...',
    'home.bookCta': 'Book your consultation',
    'home.bookCtaNow': 'Book your consultation now',
    'home.onlineSession': 'Live online session',
    'home.inPerson': 'In person at Tawasul HQ',
    'home.phoneInvalid': 'Please enter a valid phone number.',
    'home.statsProud': 'Numbers we are proud of',
    'home.statsAria': 'Numbers and statistics',
    'home.stat1Title': 'Successful counseling sessions',
    'home.stat1Sub': 'This year, with a high satisfaction rate',
    'home.stat2Title': 'Certified consultants & therapists',
    'home.stat2Sub': 'Qualified, experienced doctors and specialists',
    'home.stat3Title': 'Years of excellence and giving',
    'home.stat3Sub': 'Providing psychological and family services',
    'home.stat4Title': 'Full privacy & confidentiality',
    'home.stat4Sub': 'Under the professional code of ethics',
    // Homepage — training courses
    'home.trainingTitle': 'Our Specialized Training Programs',
    'home.trainingSubtitle': 'Programs carefully designed to support you at every stage of your life',
    'home.bookNow': 'Book now',
    'home.exploreTraining': 'Explore all our training tracks →',
    // Homepage — doctors
    'home.doctorsTitle': 'Choose your doctor',
    'home.doctorsSubtitle': 'Pick the right specialist, then pick the time that suits you.',
    'home.allDoctors': 'Explore all doctors →',
    'home.doctorFallback': 'Mental health specialist',
    // Homepage — services section
    'services.tag': 'Specialized Care',
    'services.title': 'Our Counseling & Therapy Services',
    'services.subtitle': 'Integrated, well-studied solutions delivered by an elite group of certified doctors and experts to help you in every aspect of your life.',
    'services.tabIndividual': 'Individual & Family Counseling',
    'services.tabCorporate': 'Organizations & Workplace Solutions',
    'services.bookInPerson': 'Book in person',
    'services.bookOnline': 'Book online',
    'services.inquiry': 'For booking & inquiries',
    'services.mobileTag': 'Our Clinical Specialties',
    'services.mobileSubtitle': 'Integrated tracks designed to fit your needs with the highest standards of care',
    // Homepage — about / why us
    'about.tag': 'Our Vision & Human Mission',
    'about.title': 'Why choose Tawasul Academy for your therapy journey?',
    'about.body': 'At Tawasul Academy, we believe mental health is not a luxury, but the foundation of a calm and stable life. We commit to the highest standards of scientific rigor and professional ethics to offer you a genuine, fully structured listening space where you feel safe to explore yourself and move past challenges.',
    'about.feature1Title': 'An elite group of certified consultants and doctors',
    'about.feature1Desc': 'Specialized clinical and therapeutic expertise, registered with the finest bodies and global treatment protocols.',
    'about.feature2Title': 'Full flexibility in choosing your session place and format',
    'about.feature2Desc': 'In person at our clinic with complete care, or through highly private encrypted video sessions from anywhere.',
    'about.feature3Title': 'Complete confidentiality and a safe, judgment-free space',
    'about.feature3Desc': 'We guarantee absolute confidentiality of your data and session details under the strictest professional regulations.',
    'about.trustBold': '50+ doctors & specialists ',
    'about.trustText': 'among the most competent psychological consultants and therapists, at your service',
    'about.cardTitle': 'A calmer path to expert care',
    'about.cardSub': 'A safe, comfortable space for listening and specialized psychological therapy',
    'about.privacyBadge': '100% Privacy',
    'about.clinicTitle': 'A Fully Equipped Clinic Environment',
    'about.clinicDesc': 'A calm space designed to help you relax and feel psychologically safe throughout the session',
    // Homepage — booking channels
    'booking.tag': 'Available Booking Channels',
    'booking.title': 'Choose the Way That Suits You',
    'booking.subtitle': 'Whether you prefer meeting face to face or connecting remotely, we are ready to give you the same quality and attention.',
    // Homepage — FAQ
    'faq.tag': 'Clarity & Transparency',
    'faq.title': 'Frequently Asked Questions',
    'faq.subtitle': 'Brief answers to your questions about sessions, confidentiality, and follow-up.',
    // Homepage — contact map
    'contact.aria': 'The Academy location on the map',
    'contact.mapTitle': 'Tawasul Academy on the map',
    // Register page
    'register.title': 'Create your account',
    'register.subtitle': 'Join Tawasul Academy and start your journey to wellbeing.',
    'register.name': 'Full Name',
    'register.namePlaceholder': 'Ahmed Hassan',
    'register.email': 'Email',
    'register.emailPlaceholder': 'ahmed@example.com',
    'register.password': 'Password',
    'register.passwordPlaceholder': 'At least 8 characters',
    'register.confirmPassword': 'Confirm Password',
    'register.confirmPasswordPlaceholder': 'Repeat your password',
    'register.submit': 'Create account',
    'register.submitting': 'Creating account…',
    'register.haveAccount': 'Already have an account?',
    'register.login': 'Log in',
    'register.error.nameMin': 'Name must be at least 2 characters',
    'register.error.emailInvalid': 'Please enter a valid email address',
    'register.error.passwordMin': 'Password must be at least 8 characters',
    'register.error.passwordsMismatch': 'Passwords do not match',
    'register.error.generic': 'Please check your inputs',
    'register.showPassword': 'Show password',
    'register.hidePassword': 'Hide password',
  },
  ar: {
    // Locale toggle
    'locale.switch': 'تغيير اللغة',
    // Meta (homepage)
    'meta.homeTitle': 'تواصل أكاديمي — نتواصل نفهم نساند',
    'meta.homeDesc': 'تواصل أكاديمي — استشارات نفسية وتربوية وأسرية وتخاطب، أونلاين وحضوريًا بسرية تامة.',
    'meta.homeOgDesc': 'مساحتك الآمنة للدعم النفسي والتربوي والأسري — احجز أونلاين أو حضوريًا.',
    'meta.loginTitle': 'تسجيل الدخول — تواصل أكاديمي',
    'meta.registerTitle': 'إنشاء حساب — تواصل أكاديمي',
    'meta.forgotTitle': 'استعادة كلمة المرور — تواصل أكاديمي',
    'meta.resetTitle': 'تعيين كلمة مرور جديدة — تواصل أكاديمي',
    // Nav / layout
    'nav.skip': 'تخطَّ إلى المحتوى',
    'nav.main': 'التنقل الرئيسي',
    'nav.mobile': 'تنقل الجوال',
    'nav.menu': 'القائمة',
    'nav.homeAria': 'تواصل أكاديمي — الرئيسية',
    'nav.dashboard': 'لوحتي',
    'nav.dashboardFull': 'لوحة التحكم',
    'nav.logout': 'خروج',
    'nav.logoutFull': 'تسجيل الخروج',
    'nav.login': 'تسجيل الدخول',
    'nav.bookNow': 'تسجيل الآن',
    // Footer
    'footer.tagline': 'نتواصل... نفهم... نساند',
    'footer.about': 'تواصل أكاديمي منصة رائدة متخصصة في تقديم الاستشارات النفسية والتربوية والأسرية وخدمات التخاطب وفق أعلى معايير الجودة والسرية التامة.',
    'footer.aboutMobile': 'منصة رائدة متخصصة في تقديم الاستشارات النفسية والتربوية والأسرية وخدمات التخاطب بأعلى معايير الجودة والسرية.',
    'footer.quickLinks': 'روابط سريعة',
    'footer.services': 'خدماتنا',
    'footer.contactUs': 'تواصل معنا',
    'footer.address': 'جمهورية مصر العربية — القاهرة',
    'footer.hours': 'السبت - الخميس (١٠ ص حتى ١٠ م)',
    'footer.rights': 'تواصل أكاديمي (Tawasul Academy) — جميع الحقوق محفوظة.',
    'footer.privacy': 'سياسة الخصوصية والسرية',
    'footer.ethics': 'ميثاق الشرف الأخلاقي',
    'footer.social': 'وسائل التواصل الاجتماعي',
    'footer.service.psychological': 'الاستشارات النفسية',
    'footer.service.family': 'الاستشارات الزوجية والأسرية',
    'footer.service.educational': 'الاستشارات التربوية',
    'footer.service.speech': 'التخاطب وعيوب النطق',
    'footer.service.skills': 'تنمية المهارات',
    'footer.service.behavior': 'تعديل وتوجيه السلوك',
    // Login page
    'login.title': 'أهلًا بعودتك',
    'login.subtitle': 'سجّل الدخول إلى حسابك في تواصل أكاديمي.',
    'login.email': 'البريد الإلكتروني',
    'login.password': 'كلمة المرور',
    'login.passwordPlaceholder': 'كلمة المرور',
    'login.forgot': 'نسيت كلمة المرور؟',
    'login.submit': 'تسجيل الدخول',
    'login.submitting': 'جارٍ تسجيل الدخول…',
    'login.noAccount': 'ليس لديك حساب؟',
    'login.register': 'إنشاء حساب',
    'login.error.emailInvalid': 'الرجاء إدخال بريد إلكتروني صالح',
    'login.error.passwordRequired': 'كلمة المرور مطلوبة',
    // Homepage — hero
    'home.heroA': 'نتواصل',
    'home.heroB': 'نفهم',
    'home.heroC': 'نساند',
    'home.heroSubtitle': 'نساعدك على استعادة التوازن النفسي والأسري من خلال جلسات استشارية وعلاجية مبنية على أسس علمية رصينة، مع نخبة من الاستشاريين والأخصائيين المعتمدين.',
    'home.clientName': 'اسم العميل',
    'home.namePlaceholder': 'ادخل اسمك بالكامل',
    'home.phone': 'رقم الهاتف / واتساب',
    'home.serviceType': 'نوع الاستشارة',
    'home.serviceTypePlaceholder': 'نوع الاستشارة...',
    'home.bookCta': 'احجز استشارتك',
    'home.bookCtaNow': 'احجز استشارتك الآن',
    'home.onlineSession': 'جلسة أونلاين مباشرة',
    'home.inPerson': 'حضور شخصي بمقر تواصل',
    'home.phoneInvalid': 'يرجى إدخال رقم هاتف صحيح.',
    'home.statsProud': 'أرقام نفخر بها',
    'home.statsAria': 'أرقام وإحصائيات',
    'home.stat1Title': 'جلسة استشارية ناجحة',
    'home.stat1Sub': 'خلال العام الحالي بنسبة رضا عالية',
    'home.stat2Title': 'استشاري ومعالج معتمد',
    'home.stat2Sub': 'أطباء وأخصائيون ذوو كفاءة وخبرة',
    'home.stat3Title': 'سنوات من التميز والعطاء',
    'home.stat3Sub': 'في تقديم الخدمات النفسية والأسرية',
    'home.stat4Title': 'خصوصية وسرية تامة',
    'home.stat4Sub': 'وفق ميثاق الشرف الأخلاقي والمهني',
    // Homepage — training courses
    'home.trainingTitle': 'برامجنا التدريبية المتخصصة',
    'home.trainingSubtitle': 'برامج مصممة بعناية لمساعدتك في كل مرحلة من مراحل حياتك',
    'home.bookNow': 'احجز الآن',
    'home.exploreTraining': 'استكشف جميع مساراتنا التدريبية ←',
    // Homepage — doctors
    'home.doctorsTitle': 'اختر طبيبك',
    'home.doctorsSubtitle': 'اختر المتخصص المناسب ثم اختر الموعد المناسب لك.',
    'home.allDoctors': 'استكشف جميع الأطباء ←',
    'home.doctorFallback': 'أخصائي صحة نفسية',
    // Homepage — services section
    'services.tag': 'الرعاية المتخصصة',
    'services.title': 'خدماتنا الاستشارية والعلاجية',
    'services.subtitle': 'حلول مرئية متكاملة ومدروسة يقدمها نخبة من الأطباء والخبراء المعتمدين لمساعدتك في مختلف جوانب حياتك.',
    'services.tabIndividual': 'استشارات الأفراد والأسرة',
    'services.tabCorporate': 'حلول المؤسسات وبيئات العمل',
    'services.bookInPerson': 'احجز حضوري',
    'services.bookOnline': 'احجز أونلاين',
    'services.inquiry': 'للحجز والاستعلام',
    'services.mobileTag': 'تخصصاتنا الإكلينيكية',
    'services.mobileSubtitle': 'مسارات متكاملة مصممة لتلائم احتياجك بأعلى معايير الرعاية',
    // Homepage — about / why us
    'about.tag': 'رؤيتنا ورسالتنا الإنسانية',
    'about.title': 'لماذا تختار تواصل أكاديمي لمسارك العلاجي؟',
    'about.body': 'في تواصل أكاديمي، نؤمن بأن الصحة النفسية ليست رفاهية، بل هي الركيزة الأساسية لحياة هادئة ومستقرة. نلتزم بأعلى معايير الدقة العلمية والميثاق الأخلاقي لنوفر لك مساحة استماع صادقة ومنهجية بالكامل، تضمن لك الأمان لاستكشاف ذاتك وتجاوز التحديات.',
    'about.feature1Title': 'نخبة من الاستشارين والأطباء المعتمدين',
    'about.feature1Desc': 'خبرات إكلينيكية وعلاجية متخصصة ومسجلة بأرقى الهيئات والبروتوكولات العلاجية العالمية.',
    'about.feature2Title': 'مرونة تامة في اختيار مكان وطريقة الجلسة',
    'about.feature2Desc': 'حضور شخصي في عيادتنا برعاية تامة، أو بجلسات فيديو مشفرة عالية الخصوصية من أي مكان.',
    'about.feature3Title': 'سرية تامة ومحيط آمن وخالٍ من الأحكام',
    'about.feature3Desc': 'نضمن الحفاظ المطلق على سرية بياناتك وتفاصيل جلساتك وفق أشد اللوائح المهنية صرامة.',
    'about.trustBold': '50+ طبيب ومختص ',
    'about.trustText': 'من أكفأ الاستشارين والمعالجين النفسيين في خدمتك',
    'about.cardTitle': 'طريق أهدأ نحو رعاية الخبراء',
    'about.cardSub': 'مساحة آمنة ومريحة للاستماع والعلاج النفسي المتخصص',
    'about.privacyBadge': 'خصوصية 100%',
    'about.clinicTitle': 'بيئة عيادية مجهزة',
    'about.clinicDesc': 'فضاء هادئ مصمم للمساعدة على الاسترخاء والأمان النفسي طوال الجلسة',
    // Homepage — booking channels
    'booking.tag': 'قنوات التقديم المتاحة',
    'booking.title': 'اختر الطريقة الأنسب لك',
    'booking.subtitle': 'سواء كنت تفضل اللقاء المباشر وجهًا لوجه أو التواصل عن بُعد، نحن جاهزون لنمنحك نفس الجودة والاهتمام.',
    // Homepage — FAQ
    'faq.tag': 'وضوح وشفافية',
    'faq.title': 'الأسئلة الأكثر شيوعاً',
    'faq.subtitle': 'إجابات موجزة عن تساؤلاتك حول الجلسات، السرية، وآليات المتابعة.',
    // Homepage — contact map
    'contact.aria': 'موقع تواصل أكاديمي على الخريطة',
    'contact.mapTitle': 'موقع تواصل أكاديمي على الخريطة',
    // Register page
    'register.title': 'أنشئ حسابك',
    'register.subtitle': 'انضم إلى تواصل أكاديمي وابدأ رحلتك نحو التوازن النفسي.',
    'register.name': 'الاسم الكامل',
    'register.namePlaceholder': 'أحمد حسن',
    'register.email': 'البريد الإلكتروني',
    'register.emailPlaceholder': 'ahmed@example.com',
    'register.password': 'كلمة المرور',
    'register.passwordPlaceholder': '٨ أحرف على الأقل',
    'register.confirmPassword': 'تأكيد كلمة المرور',
    'register.confirmPasswordPlaceholder': 'أعد كتابة كلمة المرور',
    'register.submit': 'إنشاء الحساب',
    'register.submitting': 'جارٍ إنشاء الحساب…',
    'register.haveAccount': 'لديك حساب بالفعل؟',
    'register.login': 'تسجيل الدخول',
    'register.error.nameMin': 'الاسم يجب أن يكون حرفين على الأقل',
    'register.error.emailInvalid': 'الرجاء إدخال بريد إلكتروني صالح',
    'register.error.passwordMin': 'كلمة المرور يجب أن تكون ٨ أحرف على الأقل',
    'register.error.passwordsMismatch': 'كلمتا المرور غير متطابقتين',
    'register.error.generic': 'الرجاء مراجعة البيانات المدخلة',
    'register.showPassword': 'إظهار كلمة المرور',
    'register.hidePassword': 'إخفاء كلمة المرور',
  },
} as const

export type SiteTranslationKey = keyof (typeof translations)['en']

const isClient = () => typeof window !== 'undefined' && typeof document !== 'undefined'

export function detectDeviceLocale(): SiteLocale {
  if (typeof navigator === 'undefined') return 'ar'
  return (navigator.language || 'ar').toLowerCase().startsWith('ar') ? 'ar' : 'en'
}

/**
 * First-visit locale on the server: follow Accept-Language so the HTML the
 * browser receives already matches the language it is about to switch to.
 * Without this, SSR renders Arabic and the client flips to English after
 * hydration, which mirrors the whole page (large layout shift).
 */
function detectRequestLocale(): SiteLocale {
  if (!import.meta.server) return detectDeviceLocale()
  const acceptLanguage = String(useRequestHeaders(['accept-language'])['accept-language'] || '')
  const primary = acceptLanguage.split(',')[0]?.trim().toLowerCase()
  if (!primary) return 'ar'
  return primary.startsWith('ar') ? 'ar' : 'en'
}

export function useLocale() {
  // The cookie is readable on the server, so SSR renders the chosen
  // language directly and reloads show no language flash.
  const cookie = useCookie<SiteLocale | null>(COOKIE_KEY, {
    maxAge: 60 * 60 * 24 * 365,
    path: '/',
    sameSite: 'lax',
  })
  const locale = useState<SiteLocale>('tawasul-site-locale', () => {
    if (cookie.value === 'ar' || cookie.value === 'en') return cookie.value
    return detectRequestLocale()
  })

  const dir = computed<'rtl' | 'ltr'>(() => (locale.value === 'ar' ? 'rtl' : 'ltr'))

  function applyDocumentDir() {
    if (!isClient()) return
    const root = document.documentElement
    root.setAttribute('lang', locale.value)
    root.setAttribute('dir', dir.value)
  }

  function setLocale(next: SiteLocale) {
    locale.value = next
    cookie.value = next
    if (isClient()) window.localStorage.setItem(LEGACY_STORAGE_KEY, next)
    applyDocumentDir()
  }

  function toggleLocale() {
    setLocale(locale.value === 'ar' ? 'en' : 'ar')
  }

  function initLocale() {
    if (!isClient()) return
    if (cookie.value === 'ar' || cookie.value === 'en') {
      locale.value = cookie.value
    } else {
      // First visit: migrate any legacy localStorage choice, else follow the
      // device language, and persist it so the next SSR matches.
      const legacy = window.localStorage.getItem(LEGACY_STORAGE_KEY)
      const detected = legacy === 'ar' || legacy === 'en' ? legacy : detectDeviceLocale()
      locale.value = detected
      cookie.value = detected
    }
    applyDocumentDir()
  }

  function t(key: SiteTranslationKey): string {
    return translations[locale.value][key] ?? translations.en[key] ?? key
  }

  function pick(text: LText | string): string {
    return typeof text === 'string' ? text : text[locale.value]
  }

  return {
    locale: readonly(locale),
    dir,
    setLocale,
    toggleLocale,
    initLocale,
    t,
    pick,
  }
}
