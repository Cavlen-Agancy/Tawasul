<script setup lang="ts">
import FullCalendar from '@fullcalendar/vue3'
import dayGridPlugin from '@fullcalendar/daygrid'
import interactionPlugin from '@fullcalendar/interaction'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar as CalendarIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Laptop,
  MapPin,
  RefreshCw,
  Search,
  Stethoscope,
  UserSearch,
  X,
} from 'lucide-vue-next'
import type { DateClickArg, DatesSetArg, DayCellContentArg } from '@fullcalendar/core'
import type { Slot, PublicDoctor } from '../composables/types'
import { configuredPriceLabel } from '~/lib/doctor-pricing'

definePageMeta({ layout: 'patient-layout', middleware: 'auth' })

const {
  step,
  doctors,
  doctorsPage,
  doctorsTotalPages,
  doctorsTotal,
  doctorsSearch,
  selectedDoctor,
  sessionType,
  sessionTypeChosen,
  selectedDate,
  selectedSlot,
  availableDates,
  availableSlots,
  isLoading,
  isSubmitting,
  error,
  canAdvance,
  canSubmit,
  fetchDoctors,
  goToDoctorsPage,
  selectDoctor,
  setDoctorsSearch,
  setSessionType,
  fetchAvailableDates,
  fetchAvailableSlots,
  chooseDate,
  clearDateSelection,
  selectSlot,
  revalidateSelection,
  goNext,
  goBack,
  initializeFromQuery,
  createAndPay,
} = useBooking()

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

const steps = [
  { number: 1, label: 'Doctor' },
  { number: 2, label: 'Date' },
  { number: 3, label: 'Time' },
  { number: 4, label: 'Type' },
  { number: 5, label: 'Review' },
] as const

const stepMeta = computed(() => steps.find((item) => item.number === step.value) ?? steps[0])
const stepTitle = computed(() => [
  '',
  'Choose your doctor',
  'Choose an available day',
  'Choose an available time',
  'Choose your appointment type',
  'Review your booking',
][step.value] ?? '')
const stepInstructions = computed(() => [
  '',
  'Find a specialist by name and select the doctor you would like to book with.',
  'Only days with available appointments for your selected doctor are shown.',
  'Pick a time that works for you. Times reflect availability for this doctor and day.',
  'Decide how you would like to attend your session.',
  'Check the details below before confirming your booking.',
][step.value] ?? '')

const currentMonth = ref(new Date().getMonth() + 1)
const currentYear = ref(new Date().getFullYear())
const route = useRoute()
const stepHeading = ref<HTMLElement | null>(null)

// Move assistive-technology focus to the newly revealed step heading.
watch(step, async (to, from) => {
  if (to === from) return
  await nextTick()
  stepHeading.value?.focus()
})

// Local input value, debounced before it is pushed to the composable so the
// API is not called on every keystroke.
const searchQuery = ref(doctorsSearch.value)
const searchTimer = ref<ReturnType<typeof setTimeout> | null>(null)

watch(searchQuery, (val) => {
  if (searchTimer.value) window.clearTimeout(searchTimer.value)
  searchTimer.value = window.setTimeout(() => setDoctorsSearch(val), 300)
})

const hasSearchQuery = computed(() => searchQuery.value.trim().length > 0)
// Only treat loading as search-in-flight while a query is active, so the
// initial list load or availability fetch does not flash a "Searching…" state.
const isSearching = computed(() => isLoading.value && hasSearchQuery.value)

function clearSearch() {
  searchQuery.value = ''
}

function toISODate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function isPastDateString(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  return date < today
}

type CalendarDayState = 'selected' | 'available' | 'past' | 'unavailable'

/** Single source of truth for the visual and accessible state of a day cell. */
function calendarDayState(date: string): CalendarDayState {
  if (isPastDateString(date)) return 'past'
  if (selectedDate.value === date) return 'selected'
  return availableDates.value.includes(date) ? 'available' : 'unavailable'
}

function dayAriaLabel(date: string, state: CalendarDayState): string {
  const stateLabel = state === 'selected'
    ? 'selected'
    : state === 'available'
      ? 'available to book'
      : state === 'past'
        ? 'past, unavailable'
        : 'unavailable'
  return `${formatDateLabel(date)}, ${stateLabel}`
}

const calendarKey = ref(0)

async function loadDates(month: number, year: number, remount = false) {
  if (!selectedDoctor.value) {
    availableDates.value = []
    return
  }
  await fetchAvailableDates(month, year)
  // A selection from another month (or one no longer offered) must not remain
  // highlighted or carry a stale time slot into the next step.
  if (selectedDate.value) {
    const [selectedYear, selectedMonth] = selectedDate.value.split('-').map(Number)
    if (selectedYear !== year || selectedMonth !== month
      || isPastDateString(selectedDate.value)
      || !availableDates.value.includes(selectedDate.value)) {
      clearDateSelection()
    }
  }
  if (remount) calendarKey.value += 1
}

async function onDatesSet(info: DatesSetArg) {
  if (!selectedDoctor.value) return
  // The viewed month is the calendar's anchor date, which is not necessarily
  // currentStart (that can fall in the adjacent month).
  const anchor = info.view.calendar.getDate()
  const month = anchor.getMonth() + 1
  const year = anchor.getFullYear()
  if (month === currentMonth.value && year === currentYear.value) return
  currentMonth.value = month
  currentYear.value = year
  await loadDates(month, year, true)
}

function selectDateForCalendar(date: Date) {
  const dateStr = toISODate(date)
  if (isPastDateString(dateStr) || !availableDates.value.includes(dateStr)) return
  if (!chooseDate(dateStr)) return
  void fetchAvailableSlots(dateStr)
}

function onDateClick(info: DateClickArg) {
  selectDateForCalendar(info.date)
}

/** Add accessible state and keyboard activation to each FullCalendar day cell. */
function dayCellDidMount(info: { el: HTMLElement; date: Date }) {
  const dateStr = toISODate(info.date)
  const state = calendarDayState(dateStr)
  const selectable = state === 'available' || state === 'selected'
  info.el.dataset.bookingDayState = state
  info.el.setAttribute('aria-label', dayAriaLabel(dateStr, state))
  info.el.setAttribute('aria-disabled', String(!selectable))
  info.el.tabIndex = selectable ? 0 : -1
  info.el.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    if (!selectable) return
    event.preventDefault()
    selectDateForCalendar(info.date)
  })
}

// Re-render the grid so the selected-day decoration follows the new choice.
watch(selectedDate, () => {
  if (step.value === 2) calendarKey.value += 1
})

async function chooseDoctorAndLoad(doctor: PublicDoctor) {
  selectDoctor(doctor)
  calendarKey.value += 1
  currentMonth.value = new Date().getMonth() + 1
  currentYear.value = new Date().getFullYear()
  await loadDates(currentMonth.value, currentYear.value, true)
}

/** Specializations as shown on a doctor card (empty strings are ignored). */
function doctorSpecializations(doctor: PublicDoctor): string[] {
  return (doctor.specializations ?? []).filter((spec) => spec && spec.trim().length > 0)
}

function doctorPriceLabel(doctor: PublicDoctor | null): string {
  const label = doctor ? configuredPriceLabel(doctor.effectivePriceCents, doctor.currency) : null
  return label ? `${label} / hour` : 'Price not set'
}

function doctorDurationLabel(doctor: PublicDoctor | null): string {
  return doctor?.sessionDuration ? `${doctor.sessionDuration} min session` : 'Session duration at booking'
}

function reviewPriceLabel(): string | null {
  const doctor = selectedDoctor.value
  if (!doctor || !selectedSlot.value) return null
  const cents = Math.round((doctor.effectivePriceCents * selectedSlot.value.sessionDuration) / 60)
  return configuredPriceLabel(cents, doctor.currency)
}

function isDoctorSelected(doctor: PublicDoctor): boolean {
  return selectedDoctor.value?.id === doctor.id
}

async function clearSelectedDoctor() {
  selectDoctor(null)
  calendarKey.value += 1
}

type DoctorPageToken = number | 'gap'

/** Page numbers for the doctor pagination, with collapsed ranges for long lists. */
const doctorPageTokens = computed<DoctorPageToken[]>(() => {
  const total = doctorsTotalPages.value
  const current = doctorsPage.value
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1)
  }

  const tokens: DoctorPageToken[] = []
  const push = (page: number) => {
    if (page >= 1 && page <= total && !tokens.includes(page)) tokens.push(page)
  }

  push(1)
  if (current - 1 > 2) tokens.push('gap')
  for (let page = Math.max(2, current - 1); page <= Math.min(total - 1, current + 1); page += 1) {
    push(page)
  }
  if (current + 1 < total - 1) tokens.push('gap')
  push(total)
  return tokens
})

function goToDoctorPage(token: DoctorPageToken) {
  if (token === 'gap') return
  void goToDoctorsPage(token)
}

async function onMonthChange(dir: number) {
  const d = new Date(currentYear.value, currentMonth.value - 1 + dir, 1)
  currentMonth.value = d.getMonth() + 1
  currentYear.value = d.getFullYear()
  await loadDates(currentMonth.value, currentYear.value, true)
}

function dayCellClass(info: DayCellContentArg): string[] {
  const dateStr = toISODate(info.date)
  const state = calendarDayState(dateStr)
  const classes = ['fc-tawasul-day']
  if (state === 'selected') classes.push('fc-tawasul-available', 'fc-tawasul-selected')
  else if (state === 'available') classes.push('fc-tawasul-available')
  else {
    classes.push('fc-tawasul-unavailable')
    if (state === 'past') classes.push('fc-tawasul-past')
  }
  return classes
}

function formatDateLabel(date: string): string {
  const d = new Date(`${date}T00:00:00`)
  return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
}

function formatTimeLabel(slot: Slot): string {
  return `${slot.startTime} – ${slot.endTime}`
}

const calendarOptions = computed(() => ({
  plugins: [dayGridPlugin, interactionPlugin],
  initialView: 'dayGridMonth',
  initialDate: new Date(currentYear.value, currentMonth.value - 1, 1),
  headerToolbar: false,
  height: 'auto',
  firstDay: 0,
  dayCellClassNames: dayCellClass,
  dayCellDidMount,
  dateClick: onDateClick,
  datesSet: onDatesSet,
}))

async function onNext() {
  if (isLoading.value || isSubmitting.value) return
  // Re-check availability before leaving a date/time step or review so stale
  // choices can never be carried forward to booking creation.
  if (step.value >= 2) {
    const valid = await revalidateSelection(currentMonth.value, currentYear.value)
    if (!valid) return
  }
  goNext()
}

async function onBack() {
  if (isSubmitting.value) return
  if (step.value > 3) {
    const valid = await revalidateSelection(currentMonth.value, currentYear.value)
    if (!valid) return
  }
  goBack()
}

onMounted(async () => {
  await fetchDoctors()
  await initializeFromQuery(route.query)
  if (selectedDoctor.value) {
    if (selectedDate.value && DATE_RE.test(selectedDate.value)) {
      currentMonth.value = Number(selectedDate.value.slice(5, 7))
      currentYear.value = Number(selectedDate.value.slice(0, 4))
    }
    await loadDates(currentMonth.value, currentYear.value, true)
  }
})
</script>

<template>
  <div class="mx-auto flex w-full flex-col gap-6 px-4 py-10 lg:py-14">
    <div class="mx-auto w-full max-w-[900px]">
      <h1 class="text-center text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
        Book a Session
      </h1>
      <p class="mt-2 text-center text-sm text-muted-foreground">
        Choose a doctor, date, time, and appointment type in a few simple steps.
      </p>

      <nav
        class="mt-6 rounded-2xl border border-border bg-card px-3 py-3 shadow-soft sm:px-5"
        aria-label="Booking progress"
        data-testid="booking-progress"
      >
        <ol class="flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
          <li
            v-for="item in steps"
            :key="item.number"
            class="flex items-center gap-1.5 rounded-full px-2 py-1.5 text-xs font-medium transition-colors sm:px-3 sm:text-sm"
            :class="item.number === step
              ? 'bg-primary/10 text-primary'
              : item.number < step
                ? 'text-foreground/80'
                : 'text-muted-foreground'"
            :aria-current="item.number === step ? 'step' : undefined"
            :data-testid="`booking-step-indicator-${item.number}`"
          >
            <span
              class="flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
              :class="item.number < step
                ? 'bg-primary/20 text-primary'
                : item.number === step
                  ? 'bg-primary text-white'
                  : 'bg-muted text-muted-foreground'"
            >
              <Check v-if="item.number < step" class="size-3" aria-hidden="true" />
              <template v-else>{{ item.number }}</template>
            </span>
            <span>{{ item.label }}</span>
          </li>
        </ol>
        <p class="sr-only" role="status" aria-live="polite">
          Step {{ step }} of {{ steps.length }}: {{ stepMeta.label }}
        </p>
      </nav>
    </div>

    <section
      class="mx-auto w-full"
      :class="step === 1 ? 'max-w-[1100px]' : 'max-w-[760px]'"
      :data-testid="`booking-step-${step}`"
      :aria-labelledby="`booking-step-title`"
    >
      <Card class="w-full">
        <CardContent class="p-4 sm:p-6">
          <div class="mb-5">
            <p class="text-xs font-semibold uppercase tracking-wide text-primary">
              Step {{ step }} of {{ steps.length }}
            </p>
            <h2
              id="booking-step-title"
              ref="stepHeading"
              tabindex="-1"
              class="mt-1 rounded-lg text-xl font-semibold tracking-tight text-foreground focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 sm:text-2xl"
            >
              {{ stepTitle }}
            </h2>
            <p class="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              {{ stepInstructions }}
            </p>
          </div>

          <!-- Step 1: doctor (existing search, cards and pagination) -->
          <template v-if="step === 1">
            <div class="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div class="min-w-0">
                <h3 class="text-lg font-semibold tracking-tight text-foreground">
                  Find a doctor
                </h3>
              </div>
              <span
                v-if="doctorsTotal > 0"
                class="shrink-0 rounded-full bg-muted px-3 py-1 text-sm font-medium text-muted-foreground"
                data-testid="doctors-count"
              >
                {{ doctorsTotal }} {{ doctorsTotal === 1 ? 'doctor' : 'doctors' }} available
              </span>
            </div>

            <div class="rounded-2xl border border-border bg-muted/30 p-4">
              <label for="doctor-search" class="mb-2 flex items-center gap-2 text-sm font-medium text-foreground">
                <Search class="size-4 text-primary" aria-hidden="true" />
                Find a doctor by name
              </label>
              <div class="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div class="relative min-w-0 flex-1 sm:max-w-sm">
                  <Input
                    id="doctor-search"
                    v-model="searchQuery"
                    type="search"
                    placeholder="e.g. Dr. Ahmed"
                    autocomplete="off"
                    aria-describedby="doctor-search-status"
                    data-testid="doctor-search"
                    class="h-12 rounded-xl border-border bg-card pr-10"
                    @keydown.esc="clearSearch"
                  />
                  <button
                    v-if="hasSearchQuery"
                    type="button"
                    class="absolute right-2 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    aria-label="Clear search"
                    data-testid="doctor-search-clear"
                    @click="clearSearch"
                  >
                    <X class="size-4" />
                  </button>
                </div>
                <p
                  id="doctor-search-status"
                  class="flex min-h-8 items-center gap-2 text-sm text-muted-foreground"
                  role="status"
                  aria-live="polite"
                  aria-atomic="true"
                  data-testid="doctor-search-status"
                >
                  <template v-if="isSearching">
                    <span class="size-3.5 shrink-0 animate-spin rounded-full border-2 border-primary border-t-transparent" aria-hidden="true" />
                    <span>Searching…</span>
                  </template>
                  <template v-else-if="hasSearchQuery">
                    <Check class="size-4 shrink-0 text-success" aria-hidden="true" />
                    <span>
                      <span class="font-semibold text-foreground">{{ doctorsTotal }} {{ doctorsTotal === 1 ? 'doctor' : 'doctors' }}</span>
                      found for “{{ searchQuery.trim() }}”
                    </span>
                  </template>
                  <template v-else>
                    <span>Showing all available specialists</span>
                  </template>
                </p>
              </div>
            </div>

            <div
              v-if="!selectedDoctor"
              class="mt-4 flex items-start gap-3 rounded-2xl border border-dashed border-border bg-muted/40 p-4"
              data-testid="select-doctor-first"
            >
              <span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <UserSearch class="size-4" aria-hidden="true" />
              </span>
              <p class="text-sm leading-relaxed text-muted-foreground">
                Select a doctor to continue. Changing your choice later clears the day and time you picked.
              </p>
            </div>

            <div
              v-else
              class="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-3"
              data-testid="selected-doctor-summary"
            >
              <Avatar class="size-11 shrink-0">
                <AvatarImage v-if="selectedDoctor.photo" :src="selectedDoctor.photo" :alt="selectedDoctor.name" />
                <AvatarFallback class="text-sm font-semibold text-primary">
                  {{ selectedDoctor.name.slice(0, 1).toUpperCase() }}
                </AvatarFallback>
              </Avatar>
              <div class="min-w-0 flex-1">
                <p class="break-words text-sm font-semibold leading-snug text-foreground">
                  {{ selectedDoctor.name }}
                </p>
                <p class="mt-0.5 text-sm leading-snug text-muted-foreground">
                  {{ doctorSpecializations(selectedDoctor).join(' · ') || 'Mental Health Specialist' }}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                class="shrink-0"
                data-testid="change-doctor"
                @click="clearSelectedDoctor"
              >
                Change
              </Button>
            </div>

            <details
              v-if="selectedDoctor?.bio"
              class="mt-3 rounded-2xl border border-border bg-card px-4 py-3"
              data-testid="selected-doctor-bio"
            >
              <summary class="cursor-pointer list-none text-sm font-medium text-muted-foreground transition-colors hover:text-primary [&::-webkit-details-marker]:hidden">
                About {{ selectedDoctor.name }}
              </summary>
              <p class="mt-2 text-sm leading-relaxed text-muted-foreground">
                {{ selectedDoctor.bio }}
              </p>
            </details>

            <div
              v-if="isLoading && !selectedDoctor"
              class="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3"
              data-testid="doctors-loading"
              aria-busy="true"
            >
              <div
                v-for="placeholder in 6"
                :key="placeholder"
                class="flex flex-col items-center rounded-2xl border border-border bg-card p-6"
              >
                <Skeleton class="size-16 rounded-full" />
                <Skeleton class="mt-3.5 h-4 w-32" />
                <Skeleton class="mt-2 h-3.5 w-24" />
                <Skeleton class="mt-5 h-10 w-full rounded-2xl" />
              </div>
            </div>

            <div
              v-else-if="error && doctors.length === 0"
              class="mt-4 flex flex-col items-center gap-2 rounded-2xl border border-destructive/30 bg-destructive/5 p-8 text-center"
              data-testid="doctors-error"
              role="alert"
            >
              <AlertCircle class="size-6 text-destructive" aria-hidden="true" />
              <p class="text-sm font-semibold text-foreground">We couldn't load the list of doctors.</p>
              <p class="text-sm text-muted-foreground">Check your connection and try again.</p>
              <Button
                variant="outline"
                size="sm"
                class="mt-2"
                data-testid="doctors-retry"
                :disabled="isLoading"
                @click="fetchDoctors(doctorsPage)"
              >
                <RefreshCw class="size-4" aria-hidden="true" />
                Try again
              </Button>
            </div>

            <div
              v-else-if="doctors.length === 0 && !searchQuery.trim()"
              class="mt-4 flex flex-col items-center justify-center rounded-2xl border border-border bg-card p-12 text-center"
              data-testid="doctors-empty"
            >
              <div class="flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Stethoscope class="size-7" aria-hidden="true" />
              </div>
              <h3 class="mt-4 text-lg font-semibold text-foreground">No doctors are available right now</h3>
              <p class="mt-1 max-w-sm text-sm text-muted-foreground">
                New specialists are added regularly. Please check back later or contact the academy for help.
              </p>
              <Button
                variant="outline"
                size="sm"
                class="mt-5 gap-2"
                data-testid="doctors-refresh"
                :disabled="isLoading"
                @click="fetchDoctors(doctorsPage)"
              >
                <RefreshCw class="size-4" aria-hidden="true" />
                Refresh list
              </Button>
            </div>

            <div
              v-else-if="doctors.length === 0"
              class="mt-4 flex flex-col items-center justify-center rounded-2xl border border-border bg-card p-12 text-center"
              data-testid="doctors-search-empty"
            >
              <div class="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <UserSearch class="size-7" aria-hidden="true" />
              </div>
              <h3 class="mt-4 text-lg font-semibold text-foreground">
                No doctors found for “{{ searchQuery.trim() }}”
              </h3>
              <p class="mt-1 max-w-sm text-sm leading-relaxed text-muted-foreground">
                Check the spelling or try a shorter version of the name. You can also clear the search to see every available specialist.
              </p>
              <Button
                variant="outline"
                size="sm"
                class="mt-5 gap-2"
                data-testid="doctor-search-clear-empty"
                @click="clearSearch"
              >
                <X class="size-4" aria-hidden="true" />
                Clear search
              </Button>
            </div>

            <div
              v-else
              class="mt-4 grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3"
              data-testid="doctors-grid"
            >
              <div
                v-for="doctor in doctors"
                :key="doctor.id"
                :data-testid="`doctor-card-${doctor.id}`"
                class="group relative flex cursor-pointer flex-col justify-between rounded-2xl border border-[#EBEBEB] bg-[#FAFAFA] p-6 shadow-soft transition-all duration-150 ease-out hover:-translate-y-0.5 hover:shadow-medium dark:border-border dark:bg-card"
                :class="isDoctorSelected(doctor)
                  ? 'border-primary/60 ring-2 ring-primary bg-primary/5 dark:bg-primary/10'
                  : ''"
                @click="chooseDoctorAndLoad(doctor)"
              >
                <div>
                  <div class="flex flex-col items-center text-center">
                    <div class="relative">
                      <Avatar class="size-16 rounded-full border-2 border-border/60 shadow-xs dark:border-border/60">
                        <AvatarImage v-if="doctor.photo" :src="doctor.photo" :alt="doctor.name" />
                        <AvatarFallback class="bg-[#FCE4F3] text-xl font-bold text-[#E91E8C] dark:bg-primary/20 dark:text-primary">
                          {{ doctor.name.slice(0, 1).toUpperCase() }}
                        </AvatarFallback>
                      </Avatar>
                      <span
                        v-if="isDoctorSelected(doctor)"
                        class="absolute -bottom-1 -right-1 flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground ring-2 ring-[#FAFAFA] dark:ring-card"
                        aria-hidden="true"
                      >
                        <Check class="size-3.5" />
                      </span>
                    </div>

                    <h3 class="mt-3.5 w-full break-words text-base font-semibold leading-snug text-foreground">
                      {{ doctor.name }}
                    </h3>

                    <p class="mt-1 w-full break-words text-sm leading-snug text-muted-foreground">
                      {{ doctorSpecializations(doctor)[0] || 'Mental Health Specialist' }}
                    </p>

                    <p class="mt-2 text-xs font-medium text-foreground" :data-testid="`doctor-price-${doctor.id}`">
                      {{ doctorPriceLabel(doctor) }}
                    </p>
                    <p class="mt-0.5 text-xs text-muted-foreground" :data-testid="`doctor-duration-${doctor.id}`">
                      {{ doctorDurationLabel(doctor) }}
                    </p>

                    <div
                      v-if="doctorSpecializations(doctor).length > 1"
                      class="mt-2.5 flex flex-wrap items-center justify-center gap-1.5"
                    >
                      <Badge
                        v-for="specialization in doctorSpecializations(doctor).slice(1, 4)"
                        :key="specialization"
                        variant="outline"
                        class="max-w-full whitespace-normal break-words px-2.5 py-1 text-sm font-medium leading-snug"
                      >
                        {{ specialization }}
                      </Badge>
                      <span
                        v-if="doctorSpecializations(doctor).length > 4"
                        class="text-sm font-medium text-muted-foreground"
                      >
                        +{{ doctorSpecializations(doctor).length - 4 }}
                      </span>
                    </div>
                  </div>
                </div>

                <div>
                  <div class="my-4 border-t border-border/80" />
                  <Button
                    class="w-full"
                    :variant="isDoctorSelected(doctor) ? 'outline' : 'default'"
                    :aria-pressed="isDoctorSelected(doctor)"
                    :aria-label="isDoctorSelected(doctor) ? `${doctor.name} selected` : `Select ${doctor.name}`"
                    :data-testid="`select-doctor-${doctor.id}`"
                    @click.stop="chooseDoctorAndLoad(doctor)"
                  >
                    <Check v-if="isDoctorSelected(doctor)" class="size-4" aria-hidden="true" />
                    {{ isDoctorSelected(doctor) ? 'Selected' : 'Select Doctor' }}
                  </Button>
                </div>
              </div>
            </div>

            <nav
              v-if="doctorsTotalPages > 1"
              class="mt-6 flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-border bg-card px-4 py-3"
              data-testid="doctor-pagination"
              aria-label="Doctor list pagination"
            >
              <Button
                variant="outline"
                size="sm"
                :disabled="doctorsPage <= 1 || isLoading"
                aria-label="Previous page of doctors"
                data-testid="doctors-prev"
                @click="goToDoctorsPage(doctorsPage - 1)"
              >
                <ChevronLeft class="size-4" aria-hidden="true" />
                Previous
              </Button>

              <div class="flex items-center gap-1">
                <template v-for="(token, index) in doctorPageTokens" :key="`${token}-${index}`">
                  <span v-if="token === 'gap'" class="px-1 text-sm text-muted-foreground" aria-hidden="true">…</span>
                  <button
                    v-else
                    type="button"
                    class="h-10 min-w-[2.5rem] rounded-xl border px-2 text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    :class="token === doctorsPage
                      ? 'border-primary bg-primary/10 text-primary'
                      : 'border-border text-muted-foreground hover:border-primary/40 hover:text-foreground'"
                    :aria-current="token === doctorsPage ? 'page' : undefined"
                    :aria-label="`Page ${token}`"
                    :disabled="isLoading"
                    @click="goToDoctorPage(token)"
                  >
                    {{ token }}
                  </button>
                </template>
              </div>

              <Button
                variant="outline"
                size="sm"
                :disabled="doctorsPage >= doctorsTotalPages || isLoading"
                aria-label="Next page of doctors"
                data-testid="doctors-next"
                @click="goToDoctorsPage(doctorsPage + 1)"
              >
                Next
                <ChevronRight class="size-4" aria-hidden="true" />
              </Button>

              <span class="w-full text-center text-sm text-muted-foreground sm:w-auto" data-testid="doctors-page-label">
                Page {{ doctorsPage }} of {{ doctorsTotalPages }} · {{ doctorsTotal }} doctors
              </span>
            </nav>
          </template>

          <!-- Step 2: date -->
          <template v-else-if="step === 2">
            <div class="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-muted/40 p-3 text-sm">
              <span class="text-muted-foreground">Doctor:</span>
              <span class="font-semibold text-foreground">{{ selectedDoctor?.name }}</span>
              <Button variant="link" size="sm" class="ms-auto h-auto p-0" data-testid="change-doctor-step" @click="goBack">
                Change doctor
              </Button>
            </div>

            <div
              v-if="selectedDate"
              class="sticky top-0 z-10 mb-3 flex flex-wrap items-center gap-3 rounded-2xl border border-primary/30 bg-card/95 p-3 shadow-soft backdrop-blur"
              data-testid="selected-date-summary"
              role="status"
            >
              <span class="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <Check class="size-4" aria-hidden="true" />
              </span>
              <div class="min-w-0 flex-1">
                <p class="text-sm font-semibold text-foreground">
                  Selected: {{ formatDateLabel(selectedDate) }}
                </p>
                <p class="text-xs leading-relaxed text-muted-foreground">
                  Choose another highlighted day to change it.
                </p>
              </div>
            </div>

            <div class="mb-3 flex items-center justify-between gap-2">
              <Button variant="ghost" size="icon" aria-label="Previous month" data-testid="calendar-prev-month" @click="onMonthChange(-1)">
                <ChevronLeft class="size-5" />
              </Button>
              <div
                class="flex items-center gap-2 text-base font-semibold text-foreground"
                data-testid="calendar-month-label"
                aria-live="polite"
              >
                <CalendarIcon class="size-4 text-primary" aria-hidden="true" />
                {{ new Date(currentYear, currentMonth - 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) }}
              </div>
              <Button variant="ghost" size="icon" aria-label="Next month" data-testid="calendar-next-month" @click="onMonthChange(1)">
                <ChevronRight class="size-5" />
              </Button>
            </div>

            <ClientOnly>
              <FullCalendar :key="calendarKey" :options="calendarOptions" />
              <template #fallback>
                <div class="py-10 text-center text-sm text-muted-foreground">Loading calendar…</div>
              </template>
            </ClientOnly>

            <div
              v-if="isLoading && availableDates.length === 0"
              class="mt-4 flex items-center justify-center gap-2 text-sm text-muted-foreground"
              data-testid="dates-loading"
              role="status"
            >
              <span class="size-3.5 animate-spin rounded-full border-2 border-primary border-t-transparent" aria-hidden="true" />
              Checking available days…
            </div>
            <div
              v-else-if="!isLoading && availableDates.length === 0 && !error"
              class="mt-4 rounded-2xl border border-dashed border-border bg-muted/30 p-6 text-center text-sm text-muted-foreground"
              data-testid="dates-empty"
            >
              No available days this month. Try another month or choose a different doctor.
            </div>
            <div
              v-if="error"
              class="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4"
              data-testid="dates-error"
              role="alert"
            >
              <AlertCircle class="size-5 shrink-0 text-destructive" aria-hidden="true" />
              <div class="min-w-0 flex-1">
                <p class="text-sm font-medium text-foreground">Couldn't load availability for this month.</p>
                <p class="text-xs leading-relaxed text-muted-foreground">{{ error }}</p>
              </div>
              <Button variant="outline" size="sm" data-testid="dates-retry" @click="loadDates(currentMonth, currentYear, true)">
                <RefreshCw class="size-4" aria-hidden="true" />
                Retry
              </Button>
            </div>

            <div
              class="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-xl border border-border bg-muted/30 p-3 text-xs text-muted-foreground"
              data-testid="date-legend"
            >
              <span class="inline-flex items-center gap-1.5">
                <span class="flex size-4 items-center justify-center rounded-md bg-primary text-primary-foreground ring-2 ring-primary/30">
                  <Check class="size-3" aria-hidden="true" />
                </span>
                Selected date
              </span>
              <span class="inline-flex items-center gap-1.5">
                <span class="size-4 rounded-md border border-primary/60 bg-primary/10" aria-hidden="true" />
                Available — choose one
              </span>
              <span class="inline-flex items-center gap-1.5">
                <span class="flex size-4 items-center justify-center rounded-md border border-dashed border-border bg-muted/60" aria-hidden="true">
                  <X class="size-3" />
                </span>
                Unavailable
              </span>
              <span class="inline-flex items-center gap-1.5">
                <Clock class="size-4" aria-hidden="true" />
                Past — cannot be selected
              </span>
            </div>
          </template>

          <!-- Step 3: time -->
          <template v-else-if="step === 3">
            <div class="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-muted/40 p-3 text-sm">
              <CalendarIcon class="size-4 text-primary" aria-hidden="true" />
              <span class="font-semibold text-foreground">{{ selectedDate ? formatDateLabel(selectedDate) : '' }}</span>
              <span class="text-muted-foreground">· {{ selectedDoctor?.name }}</span>
              <Button variant="link" size="sm" class="ms-auto h-auto p-0" data-testid="change-day-step" @click="goBack">
                Change day
              </Button>
            </div>

            <div
              v-if="isLoading && availableSlots.length === 0"
              class="flex items-center justify-center gap-2 rounded-2xl border border-border p-10 text-sm text-muted-foreground"
              data-testid="slots-loading"
              role="status"
            >
              <span class="size-4 animate-spin rounded-full border-2 border-primary border-t-transparent" aria-hidden="true" />
              Checking available times…
            </div>
            <div
              v-else-if="!isLoading && availableSlots.length === 0 && !error"
              class="rounded-2xl border border-dashed border-border bg-muted/30 p-10 text-center"
              data-testid="slots-empty"
            >
              <Clock class="mx-auto size-7 text-muted-foreground" aria-hidden="true" />
              <p class="mt-3 text-sm font-medium text-foreground">No available times on this day</p>
              <p class="mt-1 text-sm text-muted-foreground">Go back and choose another day.</p>
            </div>
            <div v-else>
              <h3 class="mb-3 text-sm font-semibold text-foreground">
                Available times
              </h3>
              <div class="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label="Available appointment times">
                <Button
                  v-for="slot in availableSlots"
                  :key="`${slot.startTime}`"
                  variant="outline"
                  class="justify-center"
                  :data-testid="`booking-slot-${slot.startTime}`"
                  :aria-pressed="selectedSlot?.startTime === slot.startTime"
                  :class="selectedSlot?.startTime === slot.startTime ? 'border-primary bg-primary/10 text-primary' : ''"
                  @click="selectSlot(selectedDate ?? '', slot)"
                >
                  {{ slot.startTime }}
                </Button>
              </div>
            </div>
            <div
              v-if="error"
              class="mt-4 flex flex-col items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-center"
              data-testid="slots-error"
              role="alert"
            >
              <p class="text-sm text-destructive">{{ error }}</p>
              <Button
                variant="outline"
                size="sm"
                data-testid="slots-retry"
                @click="selectedDate && fetchAvailableSlots(selectedDate)"
              >
                <RefreshCw class="size-4" aria-hidden="true" />
                Retry loading times
              </Button>
            </div>
          </template>

          <!-- Step 4: appointment type -->
          <template v-else-if="step === 4">
            <div
              class="grid gap-3 sm:grid-cols-2"
              role="radiogroup"
              aria-label="Appointment type"
              data-testid="appointment-type-group"
            >
              <button
                type="button"
                role="radio"
                :aria-checked="sessionTypeChosen && sessionType === 'ONLINE'"
                class="flex items-start gap-3 rounded-2xl border p-5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                :class="sessionTypeChosen && sessionType === 'ONLINE'
                  ? 'border-primary bg-primary/5 ring-1 ring-primary'
                  : 'border-border bg-card hover:border-primary/40'"
                data-testid="session-type-online"
                @click="setSessionType('ONLINE')"
              >
                <Laptop class="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                <span class="flex flex-col gap-1">
                  <span class="text-sm font-semibold text-foreground">Online</span>
                  <span class="text-sm leading-relaxed text-muted-foreground">
                    Join your session from anywhere. Payment is required to confirm.
                  </span>
                </span>
              </button>
              <button
                type="button"
                role="radio"
                :aria-checked="sessionTypeChosen && sessionType === 'IN_CLINIC'"
                class="flex items-start gap-3 rounded-2xl border p-5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                :class="sessionTypeChosen && sessionType === 'IN_CLINIC'
                  ? 'border-primary bg-primary/5 ring-1 ring-primary'
                  : 'border-border bg-card hover:border-primary/40'"
                data-testid="session-type-in-clinic"
                @click="setSessionType('IN_CLINIC')"
              >
                <MapPin class="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
                <span class="flex flex-col gap-1">
                  <span class="text-sm font-semibold text-foreground">In clinic</span>
                  <span class="text-sm leading-relaxed text-muted-foreground">
                    Attend in person. No online payment is required.
                  </span>
                </span>
              </button>
            </div>
            <p class="mt-4 rounded-xl bg-muted/40 p-3 text-sm leading-relaxed text-muted-foreground">
              Both appointment types use the same available times shown in the previous step.
            </p>
          </template>

          <!-- Step 5: review -->
          <template v-else>
            <dl class="divide-y divide-border overflow-hidden rounded-2xl border border-border">
              <div v-if="selectedDoctor" class="flex justify-between gap-4 px-5 py-4">
                <dt class="text-sm text-muted-foreground">Doctor</dt>
                <dd class="text-end text-sm font-medium text-foreground">{{ selectedDoctor.name }}</dd>
              </div>
              <div class="flex justify-between gap-4 px-5 py-4">
                <dt class="text-sm text-muted-foreground">Appointment type</dt>
                <dd class="text-end text-sm font-medium text-foreground">
                  {{ sessionType === 'IN_CLINIC' ? 'In clinic' : 'Online' }}
                </dd>
              </div>
              <div class="flex justify-between gap-4 px-5 py-4">
                <dt class="text-sm text-muted-foreground">Date</dt>
                <dd class="text-end text-sm font-medium text-foreground">
                  {{ selectedDate ? formatDateLabel(selectedDate) : '' }}
                </dd>
              </div>
              <div class="flex justify-between gap-4 px-5 py-4">
                <dt class="text-sm text-muted-foreground">Time</dt>
                <dd class="text-end text-sm font-medium text-foreground">
                  {{ selectedSlot ? formatTimeLabel(selectedSlot) : '' }}
                </dd>
              </div>
              <div class="flex justify-between gap-4 px-5 py-4">
                <dt class="text-sm text-muted-foreground">Duration</dt>
                <dd class="text-end text-sm font-medium text-foreground">
                  {{ selectedSlot?.sessionDuration }} minutes
                </dd>
              </div>
              <div class="flex flex-col gap-1 bg-muted/40 px-5 py-4 sm:flex-row sm:justify-between sm:gap-6">
                <dt class="text-sm font-medium text-foreground">Price</dt>
                <dd class="text-sm leading-relaxed text-muted-foreground sm:max-w-sm sm:text-end">
                  <span class="font-medium text-foreground" data-testid="review-price">
                    {{ reviewPriceLabel()
                      ? `${reviewPriceLabel()} for ${selectedSlot?.sessionDuration} minutes`
                      : sessionType === 'ONLINE' ? 'Price not set' : 'No online payment' }}
                  </span>
                  <span class="mt-1 block">
                    <template v-if="sessionType === 'ONLINE'">
                      <template v-if="reviewPriceLabel()">
                        Based on your doctor's {{ selectedSlot?.sessionDuration }}-minute session rate. You'll see the exact amount before you pay.
                      </template>
                      <template v-else>
                        No price has been set for this doctor. Please contact the academy before continuing.
                      </template>
                    </template>
                    <template v-else>
                      In-clinic sessions are confirmed without a payment step.
                    </template>
                  </span>
                </dd>
              </div>
            </dl>
          </template>

          <div
            v-if="error && !((step === 1 && error && doctors.length === 0) || (step === 3 && error))"
            class="mt-5 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
            data-testid="booking-error"
            role="alert"
          >
            <AlertCircle class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{{ error }}</span>
          </div>
        </CardContent>

        <CardFooter class="flex flex-col-reverse gap-3 border-t border-border p-4 sm:flex-row sm:items-center sm:p-6">
          <Button
            v-if="step > 1"
            variant="outline"
            class="w-full sm:w-auto"
            data-testid="wizard-back"
            :disabled="isLoading || isSubmitting"
            @click="onBack"
          >
            <ArrowLeft class="size-4" aria-hidden="true" />
            Back
          </Button>
          <div class="w-full sm:flex-1" />
          <Button
            v-if="step < 5"
            class="w-full sm:w-auto"
            data-testid="wizard-next"
            :disabled="!canAdvance || isLoading || isSubmitting"
            @click="onNext"
          >
            Next
            <ArrowRight class="size-4" aria-hidden="true" />
          </Button>
          <Button
            v-else
            class="w-full sm:w-auto"
            data-testid="confirm-pay"
            :disabled="!canSubmit || isLoading || isSubmitting"
            @click="createAndPay"
          >
            <span v-if="isSubmitting" class="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />
            {{ isSubmitting
              ? 'Preparing your payment…'
              : sessionType === 'IN_CLINIC' ? 'Confirm booking' : 'Confirm and Pay' }}
          </Button>
        </CardFooter>
      </Card>
    </section>
  </div>
</template>

<style>
/* Availability is also exposed through aria-label / aria-disabled and the
   legend, so colour is never the only signal. */
.fc-tawasul-day .fc-daygrid-day-frame {
  transition: background-color 0.15s ease, box-shadow 0.15s ease;
}
.fc-tawasul-day.fc-tawasul-available .fc-daygrid-day-frame {
  background-color: rgba(233, 30, 140, 0.07);
  cursor: pointer;
  box-shadow: inset 0 0 0 1px rgba(233, 30, 140, 0.35);
}
.fc-tawasul-day.fc-tawasul-available:hover .fc-daygrid-day-frame {
  background-color: rgba(233, 30, 140, 0.14);
  box-shadow: inset 0 0 0 2px rgba(233, 30, 140, 0.55);
}
.fc-tawasul-day.fc-tawasul-available .fc-daygrid-day-number {
  color: #e91e8c;
  font-weight: 600;
}
.fc-tawasul-day.fc-tawasul-selected .fc-daygrid-day-frame {
  background-color: rgba(233, 30, 140, 0.18);
  box-shadow: inset 0 0 0 2px #e91e8c;
}
.fc-tawasul-day.fc-tawasul-selected .fc-daygrid-day-number {
  color: #e91e8c;
  font-weight: 700;
}
.fc-tawasul-day.fc-tawasul-selected .fc-daygrid-day-number::after {
  content: ' ✓';
  font-size: 0.8em;
}
.fc-tawasul-day.fc-tawasul-unavailable {
  color: #c4c4c4;
  opacity: 0.6;
}
.fc-tawasul-day.fc-tawasul-unavailable .fc-daygrid-day-frame {
  background-color: rgba(0, 0, 0, 0.02);
  cursor: not-allowed;
}
.fc-tawasul-day.fc-tawasul-unavailable .fc-daygrid-day-number {
  color: #c4c4c4;
}
.fc-tawasul-day.fc-tawasul-past {
  opacity: 0.4;
}
.fc-tawasul-day:focus-visible {
  outline: 2px solid #e91e8c;
  outline-offset: -2px;
}
.fc .fc-daygrid-day.fc-tawasul-unavailable {
  pointer-events: none;
}
</style>
