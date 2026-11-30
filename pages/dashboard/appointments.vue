<script setup lang="ts">
import FullCalendar from '@fullcalendar/vue3'
import dayGridPlugin from '@fullcalendar/daygrid'
import arLocale from '@fullcalendar/core/locales/ar'
import timeGridPlugin from '@fullcalendar/timegrid'
import interactionPlugin from '@fullcalendar/interaction'
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  Plus,
  Stethoscope,
  User,
  Video,
  X,
} from 'lucide-vue-next'
import type {
  DateClickArg,
  DatesSetArg,
  DayCellContentArg,
  EventClickArg,
  EventContentArg,
} from '@fullcalendar/core'
import type { Appointment } from '~/modules/patient/composables/types'
import { usePatientCopy } from '~/lib/patient-copy'
import {
  formatClock,
  formatLongDate,
  formatMonthYear,
  formatShortDate,
  formatWeekRange,
  saturdayFirstIndex,
  weekdayShortLabels,
} from '~/lib/datetime'
import type { AvailableSlot, BookingSessionType } from '~/modules/patient/composables/usePatientDashboard'

definePageMeta({
  layout: 'patient-layout',
  middleware: ['auth', 'patient-only'],
})

const {
  allBookings,
  isLoading,
  error,
  fetchAllBookings,
  fetchAvailableDates,
  fetchAvailableSlots,
  cancelAppointment,
  rescheduleBooking,
} = usePatientDashboard()
const { isHoliday } = useHolidays()
const { toast } = useToast()
const { c, locale } = usePatientCopy()
// Distinguishes "still loading" from "nothing booked" so the empty state
// never appears while the first request is in flight.
const hasLoadedOnce = ref(false)

type MainView = 'dayGridMonth' | 'timeGridWeek' | 'timeGridDay'

const currentView = ref<MainView>('dayGridMonth')
const anchorDate = ref(new Date())
const calendarRef = ref<InstanceType<typeof FullCalendar> | null>(null)
const calendarKey = ref(0)
const now = ref(Date.now())
// Server-computed per-booking eligibility; the mode itself is never exposed.
type JoinEligibility = { canJoin: boolean; reason?: string }
const joinEligibility = ref<Record<string, JoinEligibility>>({})
const loadedMonthKey = ref('')
const knownAvailable = ref<Set<string>>(new Set())

// Sidebar mini calendar month (0-11)
const todayDate = new Date()
const miniYear = ref(todayDate.getFullYear())
const miniMonth = ref(todayDate.getMonth())

// Detail panel state
const detailAppt = ref<Appointment | null>(null)
const cancelling = ref(false)
const cancelConfirm = ref(false)
const rsOpen = ref(false)
const rsDate = ref('')
const rsSlots = ref<AvailableSlot[]>([])
const rsTime = ref<string | null>(null)
const rsLoading = ref(false)
const rsError = ref<string | null>(null)

let nowTimer: ReturnType<typeof setInterval> | null = null

// Bookings per day for screen-reader labels (dots alone must not carry meaning).
const bookingsByDate = computed(() => {
  const map = new Map<string, number>()
  for (const a of allBookings.value) map.set(a.date, (map.get(a.date) ?? 0) + 1)
  return map
})

function miniAria(cell: MiniCell): string {
  const label = formatLongDate(cell.dateStr, locale.value)
  const parts = [label]
  const n = bookingsByDate.value.get(cell.dateStr) ?? 0
  if (n > 0) parts.push(c.value.common.sessionsCount(n))
  if (cell.isAvailable) parts.push(c.value.appointments.legendAvailable)
  if (cell.isSelected) parts.push(c.value.booking.stateSelected)
  return parts.join('، ')
}

function focusPanelButton(testid: string) {
  requestAnimationFrame(() => {
    document.querySelector<HTMLElement>(`[data-testid="${testid}"]`)?.focus()
  })
}

function onEscapeKey(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  if (detailAppt.value) closeDetail()
}

watch(detailAppt, (v) => {
  if (v) focusPanelButton('detail-close')
})

// ── helpers ──────────────────────────────────────────────

function toISODate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function todayStr(): string {
  return toISODate(new Date())
}

function isPastStr(dateStr: string): boolean {
  return dateStr < todayStr()
}

function sessionTypeOf(appt: Appointment): BookingSessionType {
  return appt.sessionType ?? 'ONLINE'
}

function parseDateTime(dateISO: string, time: string): Date {
  const [y, m, d] = dateISO.split('-').map((v) => parseInt(v, 10))
  const [hh, mm] = time.split(':').map((v) => parseInt(v, 10))
  return new Date(y, (m || 1) - 1, d, hh || 0, mm || 0, 0, 0)
}

function sessionStart(appt: Appointment): Date {
  return parseDateTime(appt.date, appt.startTime)
}

function sessionEnd(appt: Appointment): Date {
  return parseDateTime(appt.date, appt.endTime)
}

function sessionMinutes(appt: Appointment): number {
  return Math.max(0, Math.round((sessionEnd(appt).getTime() - sessionStart(appt).getTime()) / 60000))
}

async function refreshJoinEligibility(): Promise<void> {
  try {
    const res = await $fetch<{ eligibility: Array<{ bookingId: string } & JoinEligibility> }>(
      '/api/session/join-eligibility',
    )
    joinEligibility.value = Object.fromEntries(
      res.eligibility.map((entry) => [
        entry.bookingId,
        { canJoin: entry.canJoin, reason: entry.reason },
      ]),
    )
  } catch {
    // Fail closed: the server token endpoint remains authoritative.
    joinEligibility.value = {}
  }
}

function canJoin(appt: Appointment): boolean {
  return joinEligibility.value[appt.id]?.canJoin === true
}

function joinWindowMessage(appt: Appointment): string | undefined {
  return joinEligibility.value[appt.id]?.reason
}

function canModify(appt: Appointment): boolean {
  return appt.status !== 'CANCELLED' && now.value < sessionStart(appt).getTime() - 24 * 60 * 60 * 1000
}

function formatTime(time: string): string {
  return formatClock(time, locale.value)
}

function formatDateLabel(dateStr: string): string {
  return formatLongDate(dateStr, locale.value)
}

function formatShort(appt: Appointment): string {
  return `${formatShortDate(appt.date, locale.value)} · ${formatTime(appt.startTime)}`
}

function statusLabel(status: string): string {
  return c.value.common.status[status] ?? status
}

/** The doctor is null on bookings still waiting for admin assignment. */
function doctorNameOf(appt: Appointment): string {
  return appt.doctorId && appt.doctorName && appt.doctorName !== 'Unknown Doctor'
    ? appt.doctorName
    : c.value.appointments.counselorToAssign
}

/** Localized version of the server's join-window reason. */
function joinWindowText(appt: Appointment): string | undefined {
  const reason = joinEligibility.value[appt.id]?.reason
  if (!reason) return undefined
  if (reason === 'Session has ended') return c.value.appointments.joinEnded
  if (reason.startsWith('Available')) return c.value.appointments.joinOpens
  return reason
}

function mergeAvailable(dates: string[]) {
  const next = new Set(knownAvailable.value)
  for (const d of dates) next.add(d)
  knownAvailable.value = next
}

// ── calendar events ──────────────────────────────────────

function chipColors(appt: Appointment): { backgroundColor: string; borderColor: string; textColor: string; className: string } {
  const type = sessionTypeOf(appt)
  if (appt.status === 'CANCELLED') {
    return { backgroundColor: '#F3F4F6', borderColor: '#E5E7EB', textColor: '#6B7280', className: 'fc-event-cancelled fc-chip-cancelled' }
  }
  if (appt.status === 'PENDING') {
    return { backgroundColor: '#FEF9C3', borderColor: '#FDE047', textColor: '#2D2D2D', className: 'fc-event-pending fc-chip-pending' }
  }
  if (type === 'IN_CLINIC') {
    return { backgroundColor: '#FCE4F3', borderColor: '#F9A8D4', textColor: '#2D2D2D', className: 'fc-event-confirmed fc-chip-clinic' }
  }
  return { backgroundColor: '#FCE4F3', borderColor: '#F9A8D4', textColor: '#2D2D2D', className: 'fc-event-confirmed fc-chip-online' }
}

const calendarEvents = computed(() =>
  allBookings.value.map((a) => {
    const chip = chipColors(a)
    const label = c.value.common.format[sessionTypeOf(a) === 'IN_CLINIC' ? 'IN_CLINIC' : 'ONLINE']
    return {
      id: a.id,
      title: `${formatTime(a.startTime)} · ${label}`,
      start: `${a.date}T${a.startTime}:00`,
      end: `${a.date}T${a.endTime}:00`,
      backgroundColor: chip.backgroundColor,
      borderColor: chip.borderColor,
      textColor: chip.textColor,
      classNames: [chip.className],
    }
  }),
)

function renderEventContent(arg: EventContentArg) {
  const isCancelled = arg.event.classNames.includes('fc-chip-cancelled')
  const isPending = arg.event.classNames.includes('fc-chip-pending')
  const isClinic = arg.event.classNames.includes('fc-chip-clinic')
  const title = arg.event.title
  const strike = isCancelled ? 'line-through opacity-60' : ''

  if (arg.view.type === 'dayGridMonth') {
    let dotBg = '#E91E8C'
    if (isPending) dotBg = '#F59E0B'
    if (isCancelled) dotBg = '#9CA3AF'

    return {
      html: `
        <div class="fc-chip flex items-center gap-1.5 px-2 py-0.5 rounded text-xs truncate w-full cursor-pointer ${strike}" title="${title}">
          <span class="size-2 rounded-full shrink-0" style="background-color: ${dotBg}"></span>
          <span class="font-medium truncate text-foreground">${formatTime(arg.event.startStr.slice(11, 16))}</span>
        </div>
      `,
    }
  }

  // Week / Day view card (matching admin timeGrid cards)
  return {
    html: `
      <div class="fc-chip h-full w-full p-2 flex flex-col justify-between overflow-hidden leading-snug cursor-pointer ${strike}">
        <div class="min-w-0">
          <div class="font-bold text-xs text-foreground truncate">${title}</div>
          <div class="text-[11px] truncate mt-0.5 ${isPending ? 'text-amber-700 dark:text-amber-300 font-semibold' : 'text-foreground/80'}">
            ${isClinic ? '🏥 ' + c.value.common.format.IN_CLINIC : '💻 ' + c.value.common.format.ONLINE}
          </div>
        </div>
        <div class="flex items-center justify-between text-[10px] opacity-75 font-mono mt-1">
          <span>${formatTime(arg.event.startStr.slice(11, 16))}</span>
          ${isPending ? '<span class="text-amber-600 dark:text-amber-400 font-bold">⚠️</span>' : ''}
        </div>
      </div>
    `,
  }
}

function dayCellClass(info: DayCellContentArg): string[] {
  const dateStr = toISODate(info.date)
  const classes: string[] = []
  if (isPastStr(dateStr)) classes.push('fc-past', 'bg-white/[0.02]')
  else if (knownAvailable.value.has(dateStr)) classes.push('fc-can-book')
  const hasPending = allBookings.value.some((b) => b.date === dateStr && b.status === 'PENDING')
  if (hasPending) classes.push('fc-day-has-pending')
  return classes
}

// ── navigation / data loading ────────────────────────────

function calendarApi() {
  return (calendarRef.value as unknown as { getApi?: () => { prev: () => void; next: () => void; today: () => void; gotoDate: (d: string) => void; changeView: (v: string) => void; getDate: () => Date } } | null)?.getApi?.() ?? null
}

async function loadMonthDates(month: number, year: number) {
  const dates = await fetchAvailableDates(month, year)
  mergeAvailable(dates)
}

async function onDatesSet(info: DatesSetArg) {
  const anchor = info.view.calendar.getDate()
  anchorDate.value = anchor
  if (currentView.value !== (info.view.type as MainView)) {
    currentView.value = (info.view.type as MainView)
  }
  if (currentView.value === 'dayGridMonth') {
    const key = `${anchor.getFullYear()}-${anchor.getMonth() + 1}`
    if (key !== loadedMonthKey.value) {
      loadedMonthKey.value = key
      await loadMonthDates(anchor.getMonth() + 1, anchor.getFullYear())
      calendarKey.value += 1
    }
  } else {
    await fetchAvailableSlots(toISODate(anchor))
  }
}

function onDateClick(info: DateClickArg) {
  const target = info.jsEvent?.target as HTMLElement | null
  if (target && typeof target.closest === 'function' && target.closest('.fc-event')) return
  if (info.date.getMonth() !== anchorDate.value.getMonth() || info.date.getFullYear() !== anchorDate.value.getFullYear()) return
  const dateStr = toISODate(info.date)
  if (isPastStr(dateStr)) return
  if (isHoliday(dateStr)) {
    toast({ title: c.value.appointments.holiday, variant: 'info' })
    return
  }
  // The calendar is for viewing existing sessions only. A day click may anchor
  // the current view, but it never starts a booking or preselects a date for one.
  anchorDate.value = info.date
  closeDetail()
}

function onEventClick(info: EventClickArg) {
  const found = allBookings.value.find((a) => a.id === info.event.id)
  if (found) openDetail(found)
}

function onEventMount(info: { el: HTMLElement; event: { id: string } }) {
  info.el.dataset.bookingId = info.event.id
}

function changeView(view: MainView) {
  currentView.value = view
  calendarApi()?.changeView(view)
}

function onNav(dir: number) {
  if (currentView.value === 'dayGridMonth') {
    const d = new Date(anchorDate.value.getFullYear(), anchorDate.value.getMonth() + dir, 1)
    anchorDate.value = d
    calendarApi()?.gotoDate(toISODate(d))
    const key = `${d.getFullYear()}-${d.getMonth() + 1}`
    if (key !== loadedMonthKey.value) {
      loadedMonthKey.value = key
      void loadMonthDates(d.getMonth() + 1, d.getFullYear()).then(() => {
        calendarKey.value += 1
      })
    }
  } else if (dir === 0) {
    goToday()
  } else {
    if (dir < 0) calendarApi()?.prev()
    else calendarApi()?.next()
  }
}

function goToday() {
  const t = new Date()
  anchorDate.value = t
  calendarApi()?.today()
  const key = `${t.getFullYear()}-${t.getMonth() + 1}`
  if (currentView.value === 'dayGridMonth' && key !== loadedMonthKey.value) {
    loadedMonthKey.value = key
    void loadMonthDates(t.getMonth() + 1, t.getFullYear()).then(() => {
      calendarKey.value += 1
    })
  }
}

const headerLabel = computed(() => {
  const d = anchorDate.value
  if (currentView.value === 'dayGridMonth') {
    return formatMonthYear(d, locale.value)
  }
  if (currentView.value === 'timeGridWeek') {
    const start = new Date(d)
    // Egyptian week starts on Saturday, matching the calendar grid.
    const day = saturdayFirstIndex(start.getDay())
    start.setDate(start.getDate() - day)
    const end = new Date(start)
    end.setDate(end.getDate() + 6)
    return formatWeekRange(start, end, locale.value)
  }
  return formatLongDate(d, locale.value)
})

// ── mini month grid builder (sidebar + flow share it) ────

interface MiniCell {
  dateStr: string
  dayNum: number
  isCurrentMonth: boolean
  isToday: boolean
  isSelected: boolean
  hasBookings: boolean
  isAvailable: boolean
}

function buildMonthCells(year: number, month: number, selected: string, withBookings: boolean): MiniCell[] {
  // Saturday-first grid, so the mini calendar matches the main calendar.
  const firstDow = saturdayFirstIndex(new Date(year, month, 1).getDay())
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const daysInPrev = new Date(year, month, 0).getDate()
  const today = todayStr()
  const bookingSet = new Set(allBookings.value.map((a) => a.date))
  const cells: MiniCell[] = []
  for (let i = firstDow - 1; i >= 0; i--) {
    const day = daysInPrev - i
    const str = toISODate(new Date(year, month - 1, day))
    cells.push({
      dateStr: str,
      dayNum: day,
      isCurrentMonth: false,
      isToday: str === today,
      isSelected: str === selected,
      hasBookings: withBookings && bookingSet.has(str),
      isAvailable: knownAvailable.value.has(str),
    })
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const str = toISODate(new Date(year, month, day))
    cells.push({
      dateStr: str,
      dayNum: day,
      isCurrentMonth: true,
      isToday: str === today,
      isSelected: str === selected,
      hasBookings: withBookings && bookingSet.has(str),
      isAvailable: knownAvailable.value.has(str),
    })
  }
  while (cells.length % 7 !== 0) {
    const day = cells.length - (firstDow + daysInMonth) + 1
    const next = new Date(year, month + 1, day)
    const str = toISODate(next)
    cells.push({
      dateStr: str,
      dayNum: next.getDate(),
      isCurrentMonth: false,
      isToday: str === today,
      isSelected: str === selected,
      hasBookings: withBookings && bookingSet.has(str),
      isAvailable: knownAvailable.value.has(str),
    })
  }
  return cells
}

const miniWeekdays = computed(() => weekdayShortLabels(locale.value))
const miniMonthLabel = computed(
  () => formatMonthYear(new Date(miniYear.value, miniMonth.value, 1), locale.value),
)
const miniCells = computed(() => buildMonthCells(miniYear.value, miniMonth.value, toISODate(anchorDate.value), true))

function miniNav(dir: number) {
  const d = new Date(miniYear.value, miniMonth.value + dir, 1)
  miniYear.value = d.getFullYear()
  miniMonth.value = d.getMonth()
  void loadMonthDates(d.getMonth() + 1, d.getFullYear())
}

function selectMiniDate(dateStr: string) {
  if (isPastStr(dateStr)) return
  const [y, m, d] = dateStr.split('-').map((v) => parseInt(v, 10))
  const dt = new Date(y, (m || 1) - 1, d)
  anchorDate.value = dt
  miniYear.value = dt.getFullYear()
  miniMonth.value = dt.getMonth()
  calendarApi()?.gotoDate(dateStr)
  if (currentView.value !== 'dayGridMonth') {
    void fetchAvailableSlots(dateStr)
  }
}

// ── upcoming sessions ────────────────────────────────────

const upcomingThree = computed(() => {
  const t = now.value
  return allBookings.value
    .filter((a) => a.status === 'CONFIRMED' && sessionStart(a).getTime() >= t - 60 * 60 * 1000)
    .sort((a, b) => sessionStart(a).getTime() - sessionStart(b).getTime())
    .slice(0, 3)
})

const pastSessions = computed(() => {
  const today = todayStr()
  return allBookings.value
    .filter((a) => a.status === 'CANCELLED' || a.date < today)
    .sort((a, b) => sessionStart(b).getTime() - sessionStart(a).getTime())
    .slice(0, 3)
})

// ── detail panel ─────────────────────────────────────────

function openDetail(appt: Appointment) {
  detailAppt.value = appt
  cancelConfirm.value = false
  rsOpen.value = false
  rsError.value = null
}

function closeDetail() {
  detailAppt.value = null
  cancelConfirm.value = false
  rsOpen.value = false
  rsError.value = null
}

function joinSession(appt: Appointment) {
  navigateTo(`/dashboard/session/${appt.id}`)
}

async function openReschedule() {
  if (!detailAppt.value) return
  rsOpen.value = true
  rsError.value = null
  rsDate.value = detailAppt.value.date
  rsTime.value = null
  rsLoading.value = true
  try {
    rsSlots.value = await fetchAvailableSlots(detailAppt.value.date, detailAppt.value.doctorId)
  } catch (e) {
    rsError.value = (e as { data?: { message?: string } }).data?.message || c.value.appointments.slotsError
    rsSlots.value = []
  } finally {
    rsLoading.value = false
  }
}

async function onRsDateChange() {
  if (!rsDate.value) return
  rsTime.value = null
  rsLoading.value = true
  rsError.value = null
  try {
    rsSlots.value = await fetchAvailableSlots(rsDate.value, detailAppt.value?.doctorId)
  } catch (e) {
    rsError.value = (e as { data?: { message?: string } }).data?.message || c.value.appointments.slotsError
    rsSlots.value = []
  } finally {
    rsLoading.value = false
  }
}

async function submitReschedule() {
  if (!detailAppt.value || !rsDate.value || !rsTime.value) return
  rsLoading.value = true
  rsError.value = null
  try {
    const prevType = sessionTypeOf(detailAppt.value)
    const updated = await rescheduleBooking(detailAppt.value.id, rsDate.value, rsTime.value)
    detailAppt.value = { ...updated, sessionType: updated.sessionType ?? prevType }
    rsOpen.value = false
    toast({ title: c.value.appointments.rescheduleDone, variant: 'success' })
    await fetchAllBookings()
    calendarKey.value += 1
  } catch (e) {
    rsError.value = (e as { data?: { message?: string } }).data?.message || c.value.appointments.rescheduleError
  } finally {
    rsLoading.value = false
  }
}

async function confirmCancel() {
  if (!detailAppt.value) return
  cancelling.value = true
  try {
    await cancelAppointment(detailAppt.value.id)
    detailAppt.value = { ...detailAppt.value, status: 'CANCELLED' }
    cancelConfirm.value = false
    toast({ title: c.value.appointments.cancelDone, variant: 'success' })
    await fetchAllBookings()
    calendarKey.value += 1
  } catch (e) {
    toast({
      title: (e as { data?: { message?: string } }).data?.message || c.value.appointments.cancelError,
      variant: 'destructive',
    })
  } finally {
    cancelling.value = false
  }
}

// ── booking entry point ────────────────────────────────────

async function openNewBooking() {
  closeDetail()
  // The wizard always starts at doctor selection; no calendar date is carried over.
  await navigateTo('/book')
}

// Month view "+N more" click behavior
function handleMoreLinkClick(info: { date: Date }) {
  const dateStr = toISODate(info.date)
  anchorDate.value = info.date
  changeView('timeGridDay')
  calendarApi()?.gotoDate(dateStr)
  return 'none'
}

const calendarOptions = computed(() => ({
  plugins: [dayGridPlugin, timeGridPlugin, interactionPlugin],
  locale: locale.value === 'ar' ? arLocale : 'en-GB',
  initialView: currentView.value,
  headerToolbar: false,
  allDaySlot: false,
  slotMinTime: '07:00:00',
  slotMaxTime: '21:00:00',
  slotDuration: '00:30:00',
  expandRows: true,
  stickyHeaderDates: true,
  height: 'auto',
  nowIndicator: true,
  dayMaxEvents: 3,
  moreLinkClick: handleMoreLinkClick,
  firstDay: 6,
  weekends: true,
  events: calendarEvents.value,
  eventContent: renderEventContent,
  eventDidMount: onEventMount,
  dayCellClassNames: dayCellClass,
  dateClick: onDateClick,
  eventClick: onEventClick,
  datesSet: onDatesSet,
}))

onMounted(async () => {
  now.value = Date.now()
  nowTimer = setInterval(() => {
    now.value = Date.now()
    void refreshJoinEligibility()
  }, 60 * 1000)
  window.addEventListener('keydown', onEscapeKey)
  const t = new Date()
  const key = `${t.getFullYear()}-${t.getMonth() + 1}`
  loadedMonthKey.value = key
  await Promise.all([
    fetchAllBookings(),
    loadMonthDates(t.getMonth() + 1, t.getFullYear()),
    refreshJoinEligibility(),
  ])
  hasLoadedOnce.value = true
  calendarKey.value += 1
})

onBeforeUnmount(() => {
  if (nowTimer) {
    clearInterval(nowTimer)
    nowTimer = null
  }
  window.removeEventListener('keydown', onEscapeKey)
})
</script>

<template>
  <div class="w-full px-4 pb-16 lg:px-8">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="min-w-0">
        <h1 class="text-balance text-2xl font-semibold tracking-tight text-foreground" data-testid="page-title">
          {{ c.appointments.title }}
        </h1>
        <p class="mt-1 text-sm text-muted-foreground">{{ c.appointments.subtitle }}</p>
      </div>
    </div>

    <p v-if="error" class="mt-4 text-sm text-destructive">{{ error }}</p>

    <div class="mt-6 grid gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
      <!-- ── Left sidebar ─────────────────────────────── -->
      <aside class="flex flex-col gap-6">
        <Card class="overflow-hidden">
          <CardContent class="p-4">
            <div class="mb-2 flex items-center justify-between">
              <Button variant="ghost" size="sm" :aria-label="c.appointments.previousMonth" @click="miniNav(-1)">
                <ChevronLeft class="size-4" aria-hidden="true" />
              </Button>
              <p class="text-sm font-semibold text-foreground" data-testid="mini-month">{{ miniMonthLabel }}</p>
              <Button variant="ghost" size="sm" :aria-label="c.appointments.nextMonth" @click="miniNav(1)">
                <ChevronRight class="size-4" aria-hidden="true" />
              </Button>
            </div>
            <div data-testid="mini-calendar">
              <div class="grid grid-cols-7 text-center text-xs text-muted-foreground">
                <span v-for="d in miniWeekdays" :key="d" class="py-1">{{ d }}</span>
              </div>
              <div class="grid grid-cols-7 gap-0.5 text-center">
                <button
                  v-for="cell in miniCells"
                  :key="cell.dateStr + (cell.isCurrentMonth ? '-m' : '-o')"
                  type="button"
                  class="mini-day relative flex min-h-10 flex-col items-center justify-center rounded-xl px-1 py-1 text-sm transition-colors duration-150 ease-out"
                  :class="[
                    cell.isSelected ? 'bg-primary/10 font-semibold text-primary' : '',
                    !cell.isCurrentMonth ? 'text-muted-foreground/50' : 'text-foreground',
                    cell.isToday && !cell.isSelected ? 'font-semibold text-primary' : '',
                    cell.isAvailable && cell.isCurrentMonth ? 'ring-1 ring-primary/40' : '',
                    isPastStr(cell.dateStr) ? 'bg-white/[0.02]' : 'hover:bg-secondary',
                  ]"
                  :aria-label="miniAria(cell)"
                  :data-testid="`mini-day-${cell.dateStr}`"
                  @click="selectMiniDate(cell.dateStr)"
                >
                  <span
                    class="flex size-6 items-center justify-center rounded-full"
                    :class="cell.isToday ? 'bg-primary text-primary-foreground' : ''"
                  >
                    {{ cell.dayNum }}
                  </span>
                  <span v-if="cell.hasBookings" class="mt-0.5 size-1.5 rounded-full bg-primary" data-testid="mini-booking-dot"></span>
                  <span v-else class="mt-0.5 size-1.5"></span>
                </button>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card class="overflow-hidden">
          <CardContent class="p-4">
            <div class="flex items-center justify-between">
              <h2 class="text-sm font-semibold text-foreground">{{ c.appointments.upcoming }}</h2>
              <span v-if="upcomingThree.length > 0" class="text-xs text-muted-foreground tabular-nums">
                {{ c.common.sessionsCount(upcomingThree.length) }}
              </span>
            </div>
            <div v-if="!hasLoadedOnce" class="mt-3 grid gap-2.5" data-testid="upcoming-loading">
              <Skeleton v-for="i in 2" :key="i" class="h-20 w-full rounded-2xl" />
            </div>
            <div v-else-if="upcomingThree.length > 0" class="mt-3 grid gap-2.5">
              <button
                v-for="appt in upcomingThree"
                :key="appt.id"
                type="button"
                class="group rounded-2xl border border-border/80 bg-card p-3.5 text-left transition-[border-color,box-shadow,background-color] duration-200 ease-out hover:border-primary/40 hover:bg-secondary/30 hover:shadow-medium"
                :data-testid="`upcoming-${appt.id}`"
                @click="openDetail(appt)"
              >
                <div class="flex items-center justify-between gap-2">
                  <p class="truncate text-sm font-semibold tabular-nums text-foreground">{{ formatShort(appt) }}</p>
                  <ChevronRight class="size-4 shrink-0 text-muted-foreground/60 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden="true" />
                </div>
                <p class="mt-1 truncate text-xs text-muted-foreground">
                  {{ doctorNameOf(appt) }}
                </p>
                <div class="mt-2 flex flex-wrap items-center gap-1.5">
                  <Badge variant="secondary" class="bg-primary/10 text-primary font-medium">
                    {{ c.common.format[sessionTypeOf(appt)] }}
                  </Badge>
                  <Badge
                    :class="appt.status === 'CONFIRMED'
                      ? 'bg-green-100 text-green-800 dark:bg-green-950/60 dark:text-green-300'
                      : 'bg-yellow-100 text-yellow-800 dark:bg-yellow-950/60 dark:text-yellow-300'"
                    :data-testid="`upcoming-status-${appt.id}`"
                  >
                    {{ statusLabel(appt.status) }}
                  </Badge>
                </div>
              </button>
            </div>
            <div v-else class="mt-3 flex flex-col items-center rounded-2xl border border-dashed border-border/80 bg-muted/20 p-5 text-center" data-testid="upcoming-empty">
              <div class="flex size-9 items-center justify-center rounded-full bg-primary/10 text-primary">
                <CalendarIcon class="size-4 text-primary" aria-hidden="true" />
              </div>
              <p class="mt-2 text-xs font-medium text-foreground">{{ c.appointments.upcomingEmpty }}</p>
              <p class="mt-0.5 text-xs text-muted-foreground">{{ c.appointments.upcomingEmptyHint }}</p>
              <Button variant="ghost" size="sm" class="mt-3 px-2 rounded-xl" @click="openNewBooking">
                <Plus class="size-4" aria-hidden="true" />
                {{ c.appointments.bookSession }}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card v-if="hasLoadedOnce && pastSessions.length > 0" class="overflow-hidden">
          <CardContent class="p-4">
            <h2 class="text-sm font-semibold text-foreground">{{ c.appointments.pastSessions }}</h2>
            <div class="mt-3 grid gap-2">
              <button
                v-for="appt in pastSessions"
                :key="appt.id"
                type="button"
                class="rounded-2xl border border-border/70 bg-card p-3 text-start transition-colors hover:bg-secondary/40"
                :data-testid="`past-${appt.id}`"
                @click="openDetail(appt)"
              >
                <div class="flex items-center justify-between gap-2">
                  <p class="truncate text-xs font-semibold tabular-nums text-foreground">{{ formatShort(appt) }}</p>
                  <Badge variant="secondary" class="shrink-0 text-[10px]">{{ statusLabel(appt.status) }}</Badge>
                </div>
                <p class="mt-0.5 truncate text-[11px] text-muted-foreground">{{ doctorNameOf(appt) }}</p>
              </button>
            </div>
          </CardContent>
        </Card>

        <Button class="w-full shadow-magenta h-12 text-sm font-semibold" data-testid="book-session" @click="openNewBooking">
          <Plus class="size-4" aria-hidden="true" />
          {{ c.appointments.bookSession }}
        </Button>
      </aside>

      <!-- ── Main calendar ────────────────────────────── -->
      <section class="flex min-w-0 flex-1 flex-col">
        <Card class="flex flex-1 flex-col rounded-2xl border border-border/80 bg-card p-3 sm:p-5 shadow-soft overflow-hidden">
          <div class="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border/50 pb-3">
            <div class="flex flex-wrap items-center gap-2 sm:gap-3">
              <!-- Prev, Today, Next Nav Buttons (matching admin calendar) -->
              <div class="flex items-center rounded-xl border border-border bg-background p-0.5 shadow-soft">
                <button
                  type="button"
                  class="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-95"
                  :aria-label="c.appointments.prev"
                  data-testid="cal-prev"
                  @click="onNav(-1)"
                >
                  <ChevronLeft class="size-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  class="px-2.5 py-1 text-xs font-semibold text-foreground transition-colors hover:text-primary active:scale-95"
                  data-testid="calendar-today"
                  @click="goToday"
                >
                  {{ c.appointments.today }}
                </button>
                <button
                  type="button"
                  class="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-95"
                  :aria-label="c.appointments.next"
                  data-testid="cal-next"
                  @click="onNav(1)"
                >
                  <ChevronRight class="size-4" aria-hidden="true" />
                </button>
              </div>

              <!-- Range label matching admin -->
              <div class="flex items-center gap-2 text-sm font-semibold text-foreground">
                <CalendarIcon class="size-4 text-primary" aria-hidden="true" />
                <span data-testid="calendar-label">{{ headerLabel }}</span>
              </div>
            </div>

            <!-- View Switcher (Monthly / Weekly / Daily) matching admin -->
            <div class="flex items-center rounded-xl border border-border bg-background p-0.5 shadow-soft">
              <button
                type="button"
                class="rounded-lg px-3 py-1.5 text-xs font-semibold transition-all"
                :class="currentView === 'dayGridMonth'
                  ? 'bg-primary text-primary-foreground shadow-soft'
                  : 'text-muted-foreground hover:text-foreground'"
                data-testid="view-monthly"
                :aria-pressed="currentView === 'dayGridMonth'"
                @click="changeView('dayGridMonth')"
              >
                {{ c.appointments.viewMonth }}
              </button>
              <button
                type="button"
                class="rounded-lg px-3 py-1.5 text-xs font-semibold transition-all"
                :class="currentView === 'timeGridWeek'
                  ? 'bg-primary text-primary-foreground shadow-soft'
                  : 'text-muted-foreground hover:text-foreground'"
                data-testid="view-weekly"
                :aria-pressed="currentView === 'timeGridWeek'"
                @click="changeView('timeGridWeek')"
              >
                {{ c.appointments.viewWeek }}
              </button>
              <button
                type="button"
                class="rounded-lg px-3 py-1.5 text-xs font-semibold transition-all"
                :class="currentView === 'timeGridDay'
                  ? 'bg-primary text-primary-foreground shadow-soft'
                  : 'text-muted-foreground hover:text-foreground'"
                data-testid="view-daily"
                :aria-pressed="currentView === 'timeGridDay'"
                @click="changeView('timeGridDay')"
              >
                {{ c.appointments.viewDay }}
              </button>
            </div>
          </div>

          <div v-if="isLoading && allBookings.length === 0" class="grid gap-3">
            <Skeleton v-for="i in 3" :key="i" class="h-24 w-full" />
          </div>
          <ClientOnly v-else>
            <FullCalendar :key="calendarKey" ref="calendarRef" :options="calendarOptions" />
            <template #fallback>
              <div class="py-10 text-center text-sm text-muted-foreground">{{ c.appointments.loadingCalendar }}</div>
            </template>
          </ClientOnly>

          <!-- Calendar Status Legend matching admin styling -->
          <div class="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-border/60 pt-3 text-xs text-muted-foreground" data-testid="calendar-legend">
            <span class="font-semibold text-foreground/80">{{ c.appointments.legendStatus }}</span>
            <span class="inline-flex items-center gap-1.5">
              <span class="size-2.5 rounded-full bg-[#E91E8C]" />
              <span>{{ c.appointments.legendOnline }}</span>
            </span>
            <span class="inline-flex items-center gap-1.5">
              <span class="size-2.5 rounded-sm bg-[#FCE4F3] border border-[#E91E8C]" />
              <span>{{ c.appointments.legendClinic }}</span>
            </span>
            <span class="inline-flex items-center gap-1.5">
              <span class="size-2.5 rounded-full bg-[#F59E0B]" />
              <span>{{ c.appointments.legendPending }}</span>
            </span>
            <span class="inline-flex items-center gap-1.5">
              <span class="size-2.5 rounded-full bg-[#9CA3AF]" />
              <span>{{ c.appointments.legendCancelled }}</span>
            </span>
            <span class="inline-flex items-center gap-1.5">
              <span class="inline-flex size-3.5 items-center justify-center rounded-full border border-primary/50 text-[10px] leading-none text-primary font-bold">+</span>
              <span>{{ c.appointments.legendAvailable }}</span>
            </span>
          </div>

        </Card>
      </section>
    </div>

    <!-- ── Right panel: booking detail ─────────────────── -->
    <Teleport to="body">
      <Transition name="sheet">
        <div v-if="detailAppt" class="fixed inset-0 z-50" data-testid="booking-detail">
          <div class="backdrop absolute inset-0 bg-black/30" @click="closeDetail"></div>
          <div
            class="sheet absolute overscroll-contain overflow-y-auto bg-card shadow-strong inset-x-0 bottom-0 max-h-[92vh] rounded-t-[20px] p-5 sm:inset-x-auto sm:bottom-auto sm:right-0 sm:top-0 sm:h-full sm:max-h-none sm:w-[380px] sm:rounded-none sm:p-6"
            role="dialog"
            aria-modal="true"
            :aria-label="c.appointments.details"
          >
            <div class="sticky top-0 z-10 -mt-1 bg-card/95 pb-3 pt-1 backdrop-blur-sm">
              <div class="flex items-start justify-between gap-2">
            <div>
              <h2 class="text-balance text-lg font-semibold text-foreground">{{ c.appointments.details }}</h2>
              <Badge
                class="mt-1.5"
                :class="detailAppt.status === 'CONFIRMED'
                  ? 'bg-green-100 text-green-800 dark:bg-green-950/60 dark:text-green-300'
                  : detailAppt.status === 'PENDING'
                    ? 'bg-yellow-100 text-yellow-800 dark:bg-yellow-950/60 dark:text-yellow-300'
                    : 'bg-slate-200 text-slate-600 dark:bg-muted dark:text-muted-foreground'"
                :data-testid="`detail-status-${detailAppt.id}`"
              >
                {{ statusLabel(detailAppt.status) }}
              </Badge>
            </div>
            <Button variant="ghost" size="sm" :aria-label="c.appointments.closeDetails" data-testid="detail-close" @click="closeDetail">
              <X class="size-5" aria-hidden="true" />
            </Button>
              </div>
            </div>

          <!-- Counselor Profile Card -->
          <div class="mt-4 flex items-center gap-3.5 rounded-2xl border border-border/80 bg-muted/20 p-3.5">
            <div class="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary font-semibold">
              <User v-if="!detailAppt.doctorId || detailAppt.doctorName === 'Unknown Doctor'" class="size-5" aria-hidden="true" />
              <span v-else class="text-sm uppercase">{{ detailAppt.doctorName.slice(0, 2) }}</span>
            </div>
            <div class="min-w-0 flex-1">
              <p class="truncate text-sm font-semibold text-foreground">
                {{ doctorNameOf(detailAppt) }}
              </p>
              <p class="truncate text-xs text-muted-foreground">
                {{ c.common.format[sessionTypeOf(detailAppt)] }}
              </p>
            </div>
          </div>

          <p class="mt-5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{{ c.appointments.sessionInfo }}</p>
          <div class="mt-2.5 grid gap-2 text-sm">
            <div class="flex items-center gap-3 rounded-xl border border-border/60 bg-card p-3">
              <div class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <CalendarIcon class="size-4 shrink-0 text-primary" aria-hidden="true" />
              </div>
              <div class="min-w-0 flex-1">
                <p class="text-[11px] font-medium text-muted-foreground">{{ c.appointments.date }}</p>
                <p class="truncate text-sm font-medium text-foreground">{{ formatDateLabel(detailAppt.date) }}</p>
              </div>
            </div>

            <div class="flex items-center gap-3 rounded-xl border border-border/60 bg-card p-3">
              <div class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Clock class="size-4 shrink-0 text-primary" aria-hidden="true" />
              </div>
              <div class="min-w-0 flex-1">
                <p class="text-[11px] font-medium text-muted-foreground">{{ c.appointments.time }}</p>
                <p class="truncate text-sm font-medium tabular-nums text-foreground">
                  {{ formatTime(detailAppt.startTime) }} – {{ formatTime(detailAppt.endTime) }} ({{ c.common.minutes(sessionMinutes(detailAppt)) }})
                </p>
              </div>
            </div>

            <div class="flex items-center gap-3 rounded-xl border border-border/60 bg-card p-3">
              <div class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <component :is="sessionTypeOf(detailAppt) === 'IN_CLINIC' ? Stethoscope : Video" class="size-4 shrink-0 text-primary" aria-hidden="true" />
              </div>
              <div class="min-w-0 flex-1">
                <p class="text-[11px] font-medium text-muted-foreground">{{ c.appointments.format }}</p>
                <p class="truncate text-sm font-medium text-foreground">
                  {{ c.common.format[sessionTypeOf(detailAppt)] }}
                </p>
              </div>
            </div>

            <div class="flex items-center gap-3 rounded-xl border border-border/60 bg-card p-3">
              <div class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <CreditCard class="size-4 shrink-0 text-primary" aria-hidden="true" />
              </div>
              <div class="min-w-0 flex-1">
                <p class="text-[11px] font-medium text-muted-foreground">{{ c.appointments.payment }}</p>
                <p class="truncate text-sm font-medium text-foreground">
                  {{ sessionTypeOf(detailAppt) === 'IN_CLINIC' ? c.appointments.paymentCash : c.appointments.paymentOnline }}
                </p>
              </div>
            </div>

            <div
              v-if="detailAppt.status === 'PENDING' && !detailAppt.doctorId"
              class="rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200"
            >
              <p class="font-medium">{{ c.appointments.waitingAdmin }}</p>
              <p class="mt-0.5 text-amber-800/80 dark:text-amber-300/80">{{ c.appointments.waitingAdminHint }}</p>
            </div>
          </div>

          <p class="mt-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{{ c.appointments.status }}</p>
          <p class="mt-1.5 flex items-center gap-2 text-sm text-foreground">
            <span
              class="size-2.5 rounded-full"
              :class="detailAppt.status === 'CONFIRMED' ? 'bg-green-600' : detailAppt.status === 'PENDING' ? 'bg-yellow-500' : 'bg-slate-400'"
            ></span>
            {{ statusLabel(detailAppt.status) }}
          </p>

          <div class="my-4 border-t border-border"></div>

          <div v-if="detailAppt.status === 'CONFIRMED' && sessionTypeOf(detailAppt) === 'ONLINE'">
            <Button
              class="w-full"
              :variant="canJoin(detailAppt) ? 'default' : 'secondary'"
              :disabled="!canJoin(detailAppt)"
              :title="joinWindowText(detailAppt)"
              :data-testid="`join-${detailAppt.id}`"
              @click="joinSession(detailAppt!)"
            >
              <Video class="size-4" aria-hidden="true" />
              {{ c.appointments.join }}
            </Button>
            <p v-if="!canJoin(detailAppt)" class="mt-1.5 text-center text-xs text-muted-foreground">
              {{ joinWindowText(detailAppt) }}
            </p>
          </div>

          <div class="my-4 border-t border-border"></div>

          <div v-if="detailAppt.status !== 'CANCELLED'" class="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              :disabled="!canModify(detailAppt)"
              :title="!canModify(detailAppt) ? c.appointments.changesClose : undefined"
              data-testid="detail-reschedule"
              @click="rsOpen ? (rsOpen = false) : openReschedule()"
            >
              {{ c.appointments.edit }}
            </Button>
            <Button
              variant="outline"
              :disabled="!canModify(detailAppt)"
              :title="!canModify(detailAppt) ? c.appointments.changesClose : undefined"
              data-testid="detail-cancel"
              @click="cancelConfirm = true"
            >
              {{ c.appointments.cancel }}
            </Button>
          </div>
          <p v-if="detailAppt.status !== 'CANCELLED' && !canModify(detailAppt)" class="mt-1.5 text-center text-xs text-muted-foreground">
            {{ c.appointments.changesClose }}
          </p>

          <!-- Inline reschedule picker -->
          <div v-if="rsOpen && canModify(detailAppt)" class="mt-4 rounded-2xl border border-border p-4" data-testid="reschedule-box">
            <p class="text-sm font-medium text-foreground">{{ c.appointments.rescheduleTitle }}</p>
            <label class="mt-3 block text-xs text-muted-foreground" for="rs-date">{{ c.appointments.rescheduleDate }}</label>
            <input
              id="rs-date"
              v-model="rsDate"
              type="date"
              name="reschedule-date"
              autocomplete="off"
              :min="todayStr()"
              class="mt-1 h-12 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground"
              data-testid="reschedule-date"
              @change="onRsDateChange"
            />
            <div v-if="rsLoading" class="mt-3 grid gap-2">
              <Skeleton v-for="i in 3" :key="i" class="h-10 w-full" />
            </div>
            <div v-else-if="rsSlots.length > 0" class="mt-3 flex flex-wrap gap-2">
              <Button
                v-for="slot in rsSlots"
                :key="slot.startTime"
                :variant="rsTime === slot.startTime ? 'default' : 'outline'"
                size="sm"
                class="min-h-11"
                :aria-pressed="rsTime === slot.startTime"
                :data-testid="`reschedule-slot-${slot.startTime}`"
                @click="rsTime = slot.startTime"
              >
                {{ formatTime(slot.startTime) }}
              </Button>
            </div>
            <p v-else class="mt-3 text-sm text-muted-foreground">{{ c.appointments.noSlots }}</p>
            <p v-if="rsError" class="mt-2 text-sm text-destructive" aria-live="polite" data-testid="reschedule-error">{{ rsError }}</p>
            <Button
              class="mt-3 w-full"
              :disabled="!rsTime || rsLoading"
              data-testid="reschedule-confirm"
              @click="submitReschedule"
            >
              {{ rsLoading ? c.appointments.saving : c.appointments.confirmNewTime }}
            </Button>
          </div>

          <!-- Inline cancel confirmation -->
          <div v-if="cancelConfirm && canModify(detailAppt)" class="mt-4 rounded-2xl border border-destructive/40 p-4" data-testid="cancel-box">
            <p class="text-sm font-medium text-foreground">{{ c.appointments.cancelQuestion }}</p>
            <p class="mt-1 text-xs leading-relaxed text-muted-foreground">{{ c.appointments.cancelPolicy }}</p>
            <p class="mt-2 text-xs font-medium text-foreground">{{ c.appointments.cancelSummary }}</p>
            <p class="text-xs text-muted-foreground">
              {{ formatDateLabel(detailAppt.date) }} · {{ formatTime(detailAppt.startTime) }} · {{ doctorNameOf(detailAppt) }}
            </p>
            <div class="mt-3 grid grid-cols-2 gap-2">
              <Button variant="outline" data-testid="cancel-keep" @click="cancelConfirm = false">
                {{ c.appointments.keep }}
              </Button>
              <Button variant="destructive" :disabled="cancelling" :data-testid="`cancel-confirm-${detailAppt.id}`" @click="confirmCancel">
                {{ cancelling ? c.appointments.cancelling : c.common.confirm }}
              </Button>
            </div>
          </div>
          </div>
        </div>
      </Transition>
    </Teleport>

  </div>
</template>

<style>
/* Slide-in panel motion: fade the backdrop, slide + fade the sheet.
   Strong ease-out on enter; snapped shorter exit (deliberate in, system out). */
.sheet-enter-active .backdrop,
.sheet-leave-active .backdrop {
  transition: opacity 0.2s ease-out;
}
.sheet-enter-active .sheet {
  transition: transform 0.25s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.2s ease-out;
}
.sheet-leave-active .sheet {
  transition: transform 0.15s ease-out, opacity 0.15s ease-out;
}
.sheet-enter-from .backdrop,
.sheet-leave-to .backdrop {
  opacity: 0;
}
.sheet-enter-from .sheet,
.sheet-leave-to .sheet {
  transform: translateX(32px);
  opacity: 0;
}
@media (max-width: 640px) {
  .sheet-enter-from .sheet,
  .sheet-leave-to .sheet {
    transform: translateY(32px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .sheet-enter-active .backdrop,
  .sheet-leave-active .backdrop,
  .sheet-enter-active .sheet,
  .sheet-leave-active .sheet {
    transition: none;
  }
}

/* Kill the mobile double-tap zoom delay on all page controls. */
button,
input[type='date'] {
  touch-action: manipulation;
}

/* Visible magenta focus rings on native controls (shadcn Button has its own). */
.mini-day:focus-visible,
input[type='date']:focus-visible {
  outline: 2px solid #e91e8c;
  outline-offset: 2px;
}

/* FullCalendar styling matching admin calendar */
.fc {
  font-family: inherit;
  --fc-border-color: hsl(var(--border) / 0.8);
  --fc-button-text-color: hsl(var(--foreground));
  --fc-button-bg-color: transparent;
  --fc-button-border-color: transparent;
  --fc-today-bg-color: hsl(var(--primary) / 0.04);
}
.fc-theme-standard td,
.fc-theme-standard th {
  border-color: hsl(var(--border) / 0.8) !important;
}
.fc .fc-col-header-cell-cushion {
  padding-top: 10px !important;
  padding-bottom: 10px !important;
  font-weight: 600;
  font-size: 0.825rem;
  color: hsl(var(--foreground));
  text-decoration: none !important;
}
.fc .fc-daygrid-day-frame {
  min-height: 5.5rem;
  padding: 2px;
}
.fc .fc-daygrid-day-top {
  display: flex;
  flex-direction: row;
  justify-content: flex-end;
  align-items: center;
  position: relative;
  padding: 6px 8px 0;
}
.fc .fc-daygrid-day-number {
  font-size: 0.8rem;
  font-weight: 500;
  color: hsl(var(--foreground));
  text-decoration: none !important;
  padding: 2px 4px;
}
.fc .fc-daygrid-day.fc-day-today {
  background-color: hsl(var(--primary) / 0.04) !important;
}
.fc .fc-timegrid-col.fc-day-today {
  background-color: hsl(var(--primary) / 0.04) !important;
}
.fc .fc-daygrid-day.fc-day-today .fc-daygrid-day-number {
  font-weight: 700 !important;
  color: hsl(var(--primary)) !important;
}
.fc .fc-timegrid-slot {
  height: 2.5rem;
}
.fc .fc-timegrid-col-events {
  margin: 0 2px;
}
.fc .fc-timegrid-slot-label-cushion {
  font-size: 0.75rem;
  color: hsl(var(--muted-foreground));
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
.fc .fc-timegrid-axis-cushion {
  font-size: 0.75rem;
  color: hsl(var(--muted-foreground));
}
.fc .fc-timegrid-now-indicator-line {
  border-color: hsl(var(--primary)) !important;
  border-width: 2px !important;
}
.fc .fc-timegrid-now-indicator-arrow {
  border-color: hsl(var(--primary)) !important;
}
.fc .fc-daygrid-more-link {
  font-size: 0.75rem !important;
  font-weight: 600 !important;
  color: hsl(var(--primary)) !important;
  text-decoration: none !important;
  padding: 2px 4px;
}
.fc .fc-daygrid-more-link:hover {
  text-decoration: underline !important;
}

/* Status color styling for FullCalendar event cards matching Admin */
.fc-event-confirmed {
  background-color: #FCE4F3 !important;
  border: 1px solid #F9A8D4 !important;
  border-left: 4px solid #E91E8C !important;
  color: #2D2D2D !important;
}
.dark .fc-event-confirmed {
  background-color: rgba(233, 30, 140, 0.22) !important;
  border: 1px solid rgba(233, 30, 140, 0.35) !important;
  border-left: 4px solid #EC4899 !important;
  color: #FFFFFF !important;
}

.fc-event-pending {
  background-color: #FEF9C3 !important;
  border: 1px solid #FDE047 !important;
  border-left: 4px solid #F59E0B !important;
  color: #2D2D2D !important;
}
.dark .fc-event-pending {
  background-color: rgba(245, 158, 11, 0.22) !important;
  border: 1px solid rgba(245, 158, 11, 0.35) !important;
  border-left: 4px solid #F59E0B !important;
  color: #FFFFFF !important;
}

.fc-event-cancelled {
  background-color: #F3F4F6 !important;
  border: 1px solid #E5E7EB !important;
  border-left: 4px solid #9CA3AF !important;
  color: #6B7280 !important;
  opacity: 0.75;
}
.dark .fc-event-cancelled {
  background-color: rgba(156, 163, 175, 0.15) !important;
  border: 1px solid rgba(156, 163, 175, 0.25) !important;
  border-left: 4px solid #6B7280 !important;
  color: #9CA3AF !important;
  opacity: 0.6;
}

/* Day cells with pending bookings in Month View */
.fc-day-has-pending {
  border-left: 3.5px solid #F59E0B !important;
}

.fc-past {
  background-color: rgba(255, 255, 255, 0.02) !important;
}
.fc-past .fc-daygrid-day-frame {
  background-color: rgba(255, 255, 255, 0.02) !important;
}
.fc-can-book .fc-daygrid-day-top {
  position: relative;
}
.fc-can-book .fc-daygrid-day-top::after {
  content: '+';
  position: absolute;
  top: 4px;
  left: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 1rem;
  height: 1rem;
  border: 1px solid rgba(233, 30, 140, 0.5);
  border-radius: 9999px;
  color: #e91e8c;
  font-size: 0.7rem;
  line-height: 1;
}
.fc-chip {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.75rem;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  padding: 1px 4px;
  border-radius: 6px;
}
@media (max-width: 640px) {
  .fc .fc-daygrid-day-number {
    font-size: 0.75rem;
    padding: 2px;
  }
  .fc .fc-toolbar-title {
    font-size: 1rem;
  }
}
</style>
