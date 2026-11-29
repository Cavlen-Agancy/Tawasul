import { computed, readonly } from 'vue'

// Tawasul Academy — site-wide locale (Arabic / English).
// First visit follows the device/browser language; a manual choice is
// persisted in localStorage and always wins afterwards.

export type SiteLocale = 'ar' | 'en'

const STORAGE_KEY = 'tawasul-locale'

const translations = {
  en: {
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
    // Locale toggle
    'locale.switch': 'Switch language',
  },
  ar: {
    // Register page
    'register.title': 'أنشئ حسابك',
    'register.subtitle': 'انضم إلى أكاديمية تواصل وابدأ رحلتك نحو التوازن النفسي.',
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
    // Locale toggle
    'locale.switch': 'تغيير اللغة',
  },
} as const

export type SiteTranslationKey = keyof (typeof translations)['en']

const isClient = () => typeof window !== 'undefined' && typeof document !== 'undefined'

export function detectDeviceLocale(): SiteLocale {
  if (typeof navigator === 'undefined') return 'ar'
  return (navigator.language || 'ar').toLowerCase().startsWith('ar') ? 'ar' : 'en'
}

export function useLocale() {
  // SSR default is Arabic (the site's primary language); the client plugin
  // applies the saved or device language on mount.
  const locale = useState<SiteLocale>('tawasul-site-locale', () => 'ar')

  const dir = computed<'rtl' | 'ltr'>(() => (locale.value === 'ar' ? 'rtl' : 'ltr'))

  function applyDocumentDir() {
    if (!isClient()) return
    const root = document.documentElement
    root.setAttribute('lang', locale.value)
    root.setAttribute('dir', dir.value)
  }

  function setLocale(next: SiteLocale) {
    locale.value = next
    // Only a manual choice is persisted — auto-detection is never saved.
    if (isClient()) window.localStorage.setItem(STORAGE_KEY, next)
    applyDocumentDir()
  }

  function toggleLocale() {
    setLocale(locale.value === 'ar' ? 'en' : 'ar')
  }

  function initLocale() {
    if (!isClient()) return
    const saved = window.localStorage.getItem(STORAGE_KEY)
    locale.value = saved === 'ar' || saved === 'en' ? saved : detectDeviceLocale()
    applyDocumentDir()
  }

  function t(key: SiteTranslationKey): string {
    return translations[locale.value][key] ?? translations.en[key] ?? key
  }

  return {
    locale: readonly(locale),
    dir,
    setLocale,
    toggleLocale,
    initLocale,
    t,
  }
}
