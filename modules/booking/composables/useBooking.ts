import type { Slot, CreateBookingResponse, BookingDetail, PublicDoctor } from './types'

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/

/** Local calendar day (not UTC), matching the date strings used by the API. */
function todayISO(): string {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

function isPastDate(date: string): boolean {
  return DATE_RE.test(date) && date < todayISO()
}

function getApiMessage(error: unknown): string {
  if (error && typeof error === 'object') {
    const data = (error as { data?: { message?: string } }).data
    if (data?.message) return data.message
  }
  return 'Something went wrong. Please try again.'
}

/**
 * Patient booking state and the wizard that guards it.
 *
 * Steps: 1 doctor → 2 date → 3 time → 4 appointment type → 5 review.
 * The server remains the source of truth for availability, duration, price,
 * booking creation and payment; these helpers only decide which step may be
 * shown and keep dependent selections from going stale.
 */
export function useBooking() {
  const step = useState<number>('booking-step', () => 1)
  const doctors = useState<PublicDoctor[]>('booking-doctors', () => [])
  const doctorsPage = useState<number>('booking-doctors-page', () => 1)
  const doctorsPageSize = useState<number>('booking-doctors-page-size', () => 12)
  const doctorsTotal = useState<number>('booking-doctors-total', () => 0)
  const doctorsTotalPages = useState<number>('booking-doctors-total-pages', () => 1)
  const doctorsRequestSeq = useState<number>('booking-doctors-request-seq', () => 0)
  const doctorsSearch = useState<string>('booking-doctors-search', () => '')
  const selectedDoctor = useState<PublicDoctor | null>('booking-selected-doctor', () => null)
  const sessionType = useState<'ONLINE' | 'IN_CLINIC'>('booking-session-type', () => 'ONLINE')
  // The appointment type is an explicit wizard choice. A prefilled default must
  // never let a patient reach review without confirming it.
  const sessionTypeChosen = useState<boolean>('booking-session-type-chosen', () => false)
  const selectedDate = useState<string | null>('booking-selected-date', () => null)
  const selectedSlot = useState<Slot | null>('booking-selected-slot', () => null)
  const availableDates = useState<string[]>('booking-available-dates', () => [])
  const availableSlots = useState<Slot[]>('booking-available-slots', () => [])
  const bookingId = useState<string | null>('booking-id', () => null)
  const bookingAmount = useState<number>('booking-amount', () => 0)
  const bookingCurrency = useState<string>('booking-currency', () => 'EGP')
  const isLoading = useState<boolean>('booking-loading', () => false)
  const isSubmitting = useState<boolean>('booking-submitting', () => false)
  const error = useState<string | null>('booking-error', () => null)

  function clearBookingOutcome() {
    bookingId.value = null
    bookingAmount.value = 0
    bookingCurrency.value = 'EGP'
    error.value = null
  }

  function clearTimeSelection() {
    selectedSlot.value = null
    availableSlots.value = []
    sessionTypeChosen.value = false
    clearBookingOutcome()
  }

  function clearDateAndTime() {
    selectedDate.value = null
    clearTimeSelection()
    availableDates.value = []
  }

  function resetDependentSelections() {
    clearDateAndTime()
    step.value = 1
    isSubmitting.value = false
  }

  function reset() {
    selectedDoctor.value = null
    sessionType.value = 'ONLINE'
    sessionTypeChosen.value = false
    resetDependentSelections()
  }

  const canAdvance = computed<boolean>(() => {
    switch (step.value) {
      case 1:
        return selectedDoctor.value !== null
      case 2:
        return selectedDate.value !== null && availableDates.value.includes(selectedDate.value)
      case 3:
        return selectedDate.value !== null
          && selectedSlot.value !== null
          && availableSlots.value.some(
            (slot) => slot.startTime === selectedSlot.value?.startTime
              && slot.doctorId === selectedDoctor.value?.id,
          )
      case 4:
        return sessionTypeChosen.value
          && (sessionType.value === 'ONLINE' || sessionType.value === 'IN_CLINIC')
      default:
        return false
    }
  })

  const canSubmit = computed<boolean>(() => step.value === 5
    && selectedDoctor.value !== null
    && selectedDate.value !== null
    && selectedSlot.value !== null
    && availableSlots.value.some(
      (slot) => slot.startTime === selectedSlot.value?.startTime
        && slot.doctorId === selectedDoctor.value?.id,
    )
    && sessionTypeChosen.value
    && !isSubmitting.value)

  async function fetchDoctors(page = 1) {
    const requestId = ++doctorsRequestSeq.value
    isLoading.value = true
    error.value = null
    try {
      const data = await $fetch<{
        items: PublicDoctor[]
        doctors?: PublicDoctor[]
        page: number
        pageSize: number
        total: number
        totalPages: number
      }>('/api/public/doctors', {
        query: { page, pageSize: 12, ...(doctorsSearch.value ? { search: doctorsSearch.value } : {}) },
      })
      if (requestId !== doctorsRequestSeq.value) return doctors.value
      doctors.value = data.items ?? data.doctors ?? []
      doctorsPage.value = data.page
      doctorsPageSize.value = data.pageSize
      doctorsTotal.value = data.total
      doctorsTotalPages.value = data.totalPages
      return doctors.value
    } catch (e) {
      if (requestId !== doctorsRequestSeq.value) return doctors.value
      error.value = getApiMessage(e)
      doctors.value = []
      return []
    } finally {
      if (requestId === doctorsRequestSeq.value) isLoading.value = false
    }
  }

  /**
   * Set the doctor search query and reset pagination to the first page so
   * patients never land on an empty later page of the filtered result set.
   */
  function setDoctorsSearch(query: string) {
    doctorsSearch.value = query.trim()
    doctorsPage.value = 1
    void fetchDoctors(1)
  }

  async function goToDoctorsPage(page: number) {
    const safePage = Math.min(Math.max(1, page), doctorsTotalPages.value)
    if (safePage === doctorsPage.value) return
    selectDoctor(null)
    await fetchDoctors(safePage)
  }

  function selectDoctor(doctor: PublicDoctor | null) {
    if (selectedDoctor.value?.id === doctor?.id) return
    // A doctor change invalidates every downstream choice. When it happens
    // after the first step, return to the date step so the patient rebuilds
    // their selection in order; on step 1 simply stay and offer Next.
    const wasBeyondDoctor = step.value > 1
    selectedDoctor.value = doctor
    clearDateAndTime()
    step.value = wasBeyondDoctor ? 2 : 1
  }

  function setSessionType(type: 'ONLINE' | 'IN_CLINIC') {
    if (sessionType.value === type && sessionTypeChosen.value) return
    sessionType.value = type
    sessionTypeChosen.value = true
    clearBookingOutcome()
  }

  async function fetchAvailableDates(month: number, year: number) {
    if (!selectedDoctor.value) {
      availableDates.value = []
      return []
    }
    isLoading.value = true
    error.value = null
    try {
      // The month grid shows trailing/leading days from the adjacent months,
      // so fetch the whole visible neighborhood: a next-month day visible in
      // the grid is bookable without switching the view first.
      const months = [-1, 0, 1].map((offset) => {
        const d = new Date(year, month - 1 + offset, 1)
        return { month: d.getMonth() + 1, year: d.getFullYear() }
      })
      const results = await Promise.all(
        months.map(({ month: m, year: y }) =>
          $fetch<{ dates: string[] }>('/api/booking/available-dates', {
            query: { month: m, year: y, doctorId: selectedDoctor.value!.id },
          }),
        ),
      )
      const merged = [...new Set(results.flatMap((r) => r.dates))].sort()
      availableDates.value = merged
      return merged
    } catch (e) {
      error.value = getApiMessage(e)
      availableDates.value = []
      return []
    } finally {
      isLoading.value = false
    }
  }

  async function fetchAvailableSlots(date: string) {
    if (!selectedDoctor.value) {
      availableSlots.value = []
      return []
    }
    isLoading.value = true
    error.value = null
    try {
      const data = await $fetch<{ slots: Slot[] }>('/api/booking/available-slots', {
        query: { date, doctorId: selectedDoctor.value.id },
      })
      availableSlots.value = data.slots
      return data.slots
    } catch (e) {
      error.value = getApiMessage(e)
      availableSlots.value = []
      return []
    } finally {
      isLoading.value = false
    }
  }

  function chooseDate(date: string): boolean {
    if (!selectedDoctor.value || !DATE_RE.test(date) || isPastDate(date)) return false
    if (!availableDates.value.includes(date)) return false
    if (selectedDate.value !== date) clearTimeSelection()
    selectedDate.value = date
    error.value = null
    return true
  }

  /** Explicitly clear a date (and everything that depends on it), e.g. on month change. */
  function clearDateSelection() {
    clearDateAndTime()
    error.value = null
  }

  /** Only accept a slot that is still returned by the availability endpoint. */
  function selectSlot(date: string, slot: Slot, slots = availableSlots.value): boolean {
    if (!selectedDoctor.value || !DATE_RE.test(date) || !TIME_RE.test(slot.startTime)) return false
    if (date !== selectedDate.value) return false
    if (!slots.some((candidate) => candidate.startTime === slot.startTime
      && candidate.doctorId === selectedDoctor.value?.id)) return false
    selectedSlot.value = slot
    sessionTypeChosen.value = false
    clearBookingOutcome()
    return true
  }

  /**
   * Re-read availability before leaving a date/time step (or returning from
   * review). If the current choices are no longer confirmed, drop the stale
   * selection and send the patient to the step they must redo.
   */
  async function revalidateSelection(month: number, year: number): Promise<boolean> {
    if (!selectedDoctor.value || step.value < 2) return false

    // Re-check against the selected date's own month, not the viewed month:
    // a next-month day picked from the current grid is a valid selection.
    const [selYear, selMonth] = selectedDate.value?.split('-').map(Number) ?? [year, month]
    const dates = await fetchAvailableDates(selMonth, selYear)
    if (!selectedDate.value || isPastDate(selectedDate.value) || !dates.includes(selectedDate.value)) {
      clearDateAndTime()
      step.value = 2
      error.value = 'That date is no longer available. Please choose another day.'
      return false
    }

    if (step.value >= 3) {
      const slots = await fetchAvailableSlots(selectedDate.value)
      const stillValid = selectedSlot.value && slots.some(
        (slot) => slot.startTime === selectedSlot.value?.startTime
          && slot.doctorId === selectedDoctor.value?.id,
      )
      if (!stillValid) {
        clearTimeSelection()
        step.value = 3
        error.value = 'That time is no longer available. Please choose another slot.'
        return false
      }
    }
    return true
  }

  function goNext(): boolean {
    if (step.value >= 5 || !canAdvance.value) {
      if (step.value < 5 && !error.value) {
        error.value = step.value === 1
          ? 'Please select a doctor to continue.'
          : step.value === 2
            ? 'Please choose an available day to continue.'
            : step.value === 3
              ? 'Please choose an available time to continue.'
              : 'Please choose an appointment type to continue.'
      }
      return false
    }
    step.value += 1
    error.value = null
    return true
  }

  function goBack(): boolean {
    if (step.value <= 1 || isSubmitting.value) return false
    step.value -= 1
    error.value = null
    return true
  }

  function backToStep1() {
    step.value = 1
    error.value = null
  }

  /**
   * Deep links are a prefill: every value is checked against the resolved
   * doctor and the server-provided availability. A ?doctorId= link (the
   * doctor card "Book" button) skips the doctor step and starts at the date
   * step; date/time links only prefill values.
   */
  async function initializeFromQuery(query: {
    doctorId?: string | string[]
    date?: string | string[]
    time?: string | string[]
  }): Promise<void> {
    const requestedDoctor = typeof query.doctorId === 'string' ? query.doctorId : ''
    const doctor = doctors.value.find((item) => item.id === requestedDoctor)
    error.value = null
    if (!doctor) return

    if (selectedDoctor.value?.id !== doctor.id) selectDoctor(doctor)
    // A doctor arriving via ?doctorId= (doctor card "Book" button) skips the
    // doctor step and starts at the date step.
    step.value = 2

    const date = typeof query.date === 'string' ? query.date : ''
    const time = typeof query.time === 'string' ? query.time : ''
    if (!DATE_RE.test(date) || !TIME_RE.test(time)) return

    const month = Number(date.slice(5, 7))
    const year = Number(date.slice(0, 4))
    const dates = await fetchAvailableDates(month, year)
    if (!dates.includes(date)) {
      error.value = null
      return
    }
    chooseDate(date)

    const slots = await fetchAvailableSlots(date)
    const slot = slots.find((candidate) => candidate.startTime === time)
    if (slot) selectSlot(date, slot, slots)
    step.value = 1
    error.value = null
  }

  async function createAndPay(): Promise<void> {
    // A second click (or Enter key repeat) while the request is in flight must
    // never create a second booking or initiate a second payment.
    if (isSubmitting.value || !canSubmit.value) return

    isSubmitting.value = true
    isLoading.value = true
    error.value = null

    try {
      const created = await $fetch<CreateBookingResponse>('/api/booking/create', {
        method: 'POST',
        body: {
          doctorId: selectedDoctor.value!.id,
          date: selectedDate.value!,
          startTime: selectedSlot.value!.startTime,
          sessionType: sessionType.value,
        },
      })
      bookingId.value = created.bookingId
      bookingAmount.value = created.amount
      bookingCurrency.value = created.currency

      if (created.sessionType === 'IN_CLINIC') {
        await navigateTo(`/booking/success?bookingId=${encodeURIComponent(created.bookingId)}`)
        return
      }

      const payment = await $fetch<{ paymentUrl?: string; clientSecret?: string }>('/api/payment/initiate', {
        method: 'POST',
        body: { bookingId: created.bookingId },
      })

      if (!payment.paymentUrl) {
        error.value = 'Could not open the payment page. Your booking will remain pending until payment is verified.'
        return
      }
      window.location.href = payment.paymentUrl
    } catch (e) {
      error.value = getApiMessage(e)
    } finally {
      isLoading.value = false
      isSubmitting.value = false
    }
  }

  async function retryPayment(): Promise<boolean> {
    if (!bookingId.value || isSubmitting.value) return false
    isSubmitting.value = true
    isLoading.value = true
    error.value = null
    try {
      const payment = await $fetch<{ paymentUrl?: string; clientSecret?: string }>('/api/payment/initiate', {
        method: 'POST',
        body: { bookingId: bookingId.value },
      })
      if (payment.paymentUrl) {
        window.location.href = payment.paymentUrl
        return true
      }
      return false
    } catch (e) {
      error.value = getApiMessage(e)
      return false
    } finally {
      isLoading.value = false
      isSubmitting.value = false
    }
  }

  function fetchBookingDetail(id: string): Promise<BookingDetail | null> {
    return $fetch<BookingDetail>(`/api/booking/${id}`).catch(() => null)
  }

  return {
    step,
    doctors,
    doctorsPage,
    doctorsPageSize,
    doctorsTotal,
    doctorsTotalPages,
    doctorsSearch,
    selectedDoctor,
    sessionType,
    sessionTypeChosen,
    selectedDate,
    selectedSlot,
    availableDates,
    availableSlots,
    bookingId,
    bookingAmount,
    bookingCurrency,
    isLoading,
    isSubmitting,
    error,
    canAdvance,
    canSubmit,
    reset,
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
    backToStep1,
    initializeFromQuery,
    createAndPay,
    retryPayment,
    fetchBookingDetail,
  }
}
