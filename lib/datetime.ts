// Locale-aware date and time formatting for the patient area.
// One place so the dashboard, the booking wizard and the receipts always show
// the same format: Latin digits, Gregorian calendar, and the Egyptian week
// starting on Saturday.

export type UiLocale = 'ar' | 'en'

export function intlLocale(locale: UiLocale): string {
  // Latin digits keep times and prices readable inside Arabic text.
  return locale === 'ar' ? 'ar-EG-u-nu-latn-ca-gregory' : 'en-GB'
}

function asDate(value: string | Date): Date {
  if (value instanceof Date) return value
  // YYYY-MM-DD is parsed as local midnight, not UTC.
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return new Date(`${value}T00:00:00`)
  return new Date(value)
}

/** "الاثنين، ٧ ديسمبر ٢٠٢٦" / "Monday, 7 December 2026" */
export function formatLongDate(value: string | Date, locale: UiLocale): string {
  return asDate(value).toLocaleDateString(intlLocale(locale), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

/** "الاثنين، ٧ ديسمبر" / "Mon, 7 Dec" */
export function formatShortDate(value: string | Date, locale: UiLocale): string {
  return asDate(value).toLocaleDateString(intlLocale(locale), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
}

/** "ديسمبر ٢٠٢٦" / "December 2026" */
export function formatMonthYear(value: string | Date, locale: UiLocale): string {
  return asDate(value).toLocaleDateString(intlLocale(locale), {
    month: 'long',
    year: 'numeric',
  })
}

/** "٩:٠٠ ص" / "9:00 AM" from "09:00" */
export function formatClock(hhmm: string, locale: UiLocale): string {
  const [hh, mm] = hhmm.split(':').map((v) => parseInt(v, 10))
  if (Number.isNaN(hh)) return hhmm
  const date = new Date(2000, 0, 1, hh || 0, mm || 0, 0, 0)
  return date.toLocaleTimeString(intlLocale(locale), {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  })
}

/** "٩:٠٠ ص – ١٠:٠٠ ص" */
export function formatClockRange(start: string, end: string, locale: UiLocale): string {
  return `${formatClock(start, locale)} – ${formatClock(end, locale)}`
}

/** "٧ – ١٢ ديسمبر ٢٠٢٦" / "7 – 12 Dec 2026" */
export function formatWeekRange(start: Date, end: Date, locale: UiLocale): string {
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }
  const startLabel = start.toLocaleDateString(intlLocale(locale), opts)
  const endLabel = end.toLocaleDateString(intlLocale(locale), opts)
  return `${startLabel} – ${endLabel} ${end.getFullYear()}`
}

/** Short weekday headers in the Egyptian week order (Saturday first). */
export function weekdayShortLabels(locale: UiLocale): string[] {
  // Fixed two-to-four letter labels: Intl's "short" Arabic weekdays
  // ("السبت") overflow the seven-column mini calendar.
  return locale === 'ar'
    ? ['سبت', 'أحد', 'اثن', 'ثلا', 'أرب', 'خمي', 'جمع']
    : ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri']
}

/** Saturday-first index (0 = Saturday) for a JS getDay() value. */
export function saturdayFirstIndex(jsDay: number): number {
  return (jsDay + 1) % 7
}
