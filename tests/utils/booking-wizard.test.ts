import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { computed, ref, type Ref } from 'vue'
import { useBooking } from '~/modules/booking/composables/useBooking'
import type { PublicDoctor, Slot } from '~/modules/booking/composables/types'

// The fixtures use fixed calendar dates, so pin "today" to keep them in the future.
vi.useFakeTimers({ toFake: ['Date'] })
vi.setSystemTime(new Date('2026-11-01T10:00:00Z'))

const doctors: PublicDoctor[] = [
  { id: 'doc-1', name: 'Dr. One', photo: null, slug: 'one', bio: null, specializations: ['Therapy'] },
  { id: 'doc-2', name: 'Dr. Two', photo: null, slug: 'two', bio: null, specializations: ['Counseling'] },
]

const slot: Slot = {
  doctorId: 'doc-1',
  doctorName: 'Dr. One',
  startTime: '09:00',
  endTime: '10:00',
  sessionDuration: 60,
  service: 'Therapy',
}

const state = new Map<string, Ref<unknown>>()
let availableDates = ['2026-11-20', '2026-11-21']
let availableSlots: Slot[] = [slot]
let fetchMock: ReturnType<typeof vi.fn>
let navigateMock: ReturnType<typeof vi.fn>
let windowStub: { location: { href: string } }

function createCallsFor(url: string) {
  return fetchMock.mock.calls.filter((call) => call[0] === url)
}

function yesterdayISO(): string {
  const d = new Date()
  d.setDate(d.getDate() - 1)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

beforeAll(() => {
  vi.stubGlobal('computed', computed)
  vi.stubGlobal('useState', (key: string, init: () => unknown) => {
    if (!state.has(key)) state.set(key, ref(init()) as Ref<unknown>)
    return state.get(key)
  })
  windowStub = { location: { href: '' } }
  vi.stubGlobal('window', windowStub)
  fetchMock = vi.fn(async (url: string, options?: { body?: { sessionType?: string } }) => {
    if (url === '/api/public/doctors') {
      return { items: doctors, page: 1, pageSize: 12, total: doctors.length, totalPages: 1 }
    }
    if (url === '/api/booking/available-dates') return { dates: availableDates }
    if (url === '/api/booking/available-slots') return { slots: availableSlots }
    if (url === '/api/booking/create') {
      return { bookingId: 'booking-1', doctorId: 'doc-1', amount: 100, currency: 'EGP', sessionType: options?.body?.sessionType ?? 'ONLINE' }
    }
    if (url === '/api/payment/initiate') return { paymentUrl: 'https://pay.test/checkout' }
    throw new Error(`Unexpected fetch: ${url}`)
  })
  navigateMock = vi.fn(async () => undefined)
  vi.stubGlobal('$fetch', fetchMock)
  vi.stubGlobal('navigateTo', navigateMock)
})

beforeEach(() => {
  state.clear()
  fetchMock.mockClear()
  navigateMock.mockClear()
  availableDates = ['2026-11-20', '2026-11-21']
  availableSlots = [slot]
  windowStub.location.href = ''
})

async function reachReview(sessionType: 'ONLINE' | 'IN_CLINIC' = 'ONLINE') {
  const booking = useBooking()
  await booking.fetchDoctors()
  booking.selectDoctor(doctors[0]!)
  booking.goNext() // doctor → date
  await booking.fetchAvailableDates(11, 2026)
  booking.chooseDate('2026-11-20')
  await booking.fetchAvailableSlots('2026-11-20')
  booking.goNext() // date → time
  booking.selectSlot('2026-11-20', slot)
  booking.goNext() // time → type
  booking.setSessionType(sessionType)
  booking.goNext() // type → review
  return booking
}

describe('booking wizard step order and guards', () => {
  it('blocks Next until each step has a valid selection', async () => {
    const booking = useBooking()
    expect(booking.step.value).toBe(1)
    expect(booking.canAdvance.value).toBe(false)
    expect(booking.goNext()).toBe(false)
    expect(booking.step.value).toBe(1)

    await booking.fetchDoctors()
    booking.selectDoctor(doctors[0]!)
    expect(booking.step.value).toBe(1)
    expect(booking.canAdvance.value).toBe(true)
    expect(booking.goNext()).toBe(true)
    expect(booking.step.value).toBe(2)
    expect(booking.canAdvance.value).toBe(false)

    await booking.fetchAvailableDates(11, 2026)
    expect(booking.chooseDate('2026-11-02')).toBe(false)
    expect(booking.goNext()).toBe(false)
    expect(booking.chooseDate('2026-11-20')).toBe(true)
    expect(booking.canAdvance.value).toBe(true)

    await booking.fetchAvailableSlots('2026-11-20')
    expect(booking.goNext()).toBe(true)
    expect(booking.step.value).toBe(3)
    expect(booking.goNext()).toBe(false)
    expect(booking.selectSlot('2026-11-20', slot)).toBe(true)
    expect(booking.goNext()).toBe(true)
    expect(booking.step.value).toBe(4)

    expect(booking.goNext()).toBe(false)
    expect(booking.setSessionType('ONLINE')).toBeUndefined()
    expect(booking.canAdvance.value).toBe(true)
    expect(booking.goNext()).toBe(true)
    expect(booking.step.value).toBe(5)
  })

  it('clears doctor-dependent state and returns to the date step when the doctor changes later', async () => {
    const booking = await reachReview()
    expect(booking.step.value).toBe(5)

    booking.selectDoctor(doctors[1]!)

    expect(booking.step.value).toBe(2)
    expect(booking.selectedDate.value).toBeNull()
    expect(booking.selectedSlot.value).toBeNull()
    expect(booking.availableDates.value).toEqual([])
    expect(booking.availableSlots.value).toEqual([])
    expect(booking.sessionTypeChosen.value).toBe(false)
    expect(booking.bookingId.value).toBeNull()
    expect(booking.canAdvance.value).toBe(false)
  })

  it('clears the selected time when the date changes', async () => {
    const booking = useBooking()
    await booking.fetchDoctors()
    booking.selectDoctor(doctors[0]!)
    await booking.fetchAvailableDates(11, 2026)
    booking.chooseDate('2026-11-20')
    booking.goNext()
    await booking.fetchAvailableSlots('2026-11-20')
    booking.selectSlot('2026-11-20', slot)
    expect(booking.selectedSlot.value).not.toBeNull()

    expect(booking.chooseDate('2026-11-21')).toBe(true)

    expect(booking.step.value).toBe(2)
    expect(booking.selectedSlot.value).toBeNull()
    expect(booking.sessionTypeChosen.value).toBe(false)
    expect(booking.canSubmit.value).toBe(false)
  })

  it('drops stale slots when availability changes before navigation', async () => {
    const booking = await reachReview()
    availableSlots = []

    const valid = await booking.revalidateSelection(11, 2026)

    expect(valid).toBe(false)
    expect(booking.step.value).toBe(3)
    expect(booking.selectedSlot.value).toBeNull()
    expect(booking.error.value).toMatch(/time is no longer available/i)
    expect(booking.canSubmit.value).toBe(false)
  })

  it('drops a stale date when availability changes', async () => {
    const booking = await reachReview()
    availableDates = []

    const valid = await booking.revalidateSelection(11, 2026)

    expect(valid).toBe(false)
    expect(booking.step.value).toBe(2)
    expect(booking.selectedDate.value).toBeNull()
    expect(booking.selectedSlot.value).toBeNull()
    expect(booking.error.value).toMatch(/date is no longer available/i)
  })

  it('rejects a past day even when the availability response contains it', async () => {
    const booking = useBooking()
    await booking.fetchDoctors()
    booking.selectDoctor(doctors[0]!)
    booking.goNext()
    const past = yesterdayISO()
    booking.availableDates.value = [past]

    expect(booking.chooseDate(past)).toBe(false)
    expect(booking.selectedDate.value).toBeNull()
  })

  it('clears date, time and type together when a date is explicitly cleared', async () => {
    const booking = await reachReview()

    booking.clearDateSelection()

    expect(booking.selectedDoctor.value?.id).toBe('doc-1')
    expect(booking.selectedDate.value).toBeNull()
    expect(booking.selectedSlot.value).toBeNull()
    expect(booking.availableSlots.value).toEqual([])
    expect(booking.sessionTypeChosen.value).toBe(false)
    expect(booking.canSubmit.value).toBe(false)
  })
})

describe('direct /book query prefill', () => {
  it('ignores invalid doctor, date and time values while prefilling what is valid', async () => {
    const booking = useBooking()
    await booking.fetchDoctors()

    await booking.initializeFromQuery({ doctorId: 'missing', date: '2026-11-20', time: '09:00' })
    expect(booking.selectedDoctor.value).toBeNull()
    expect(booking.step.value).toBe(1)

    await booking.initializeFromQuery({ doctorId: 'doc-1', date: 'not-a-date', time: '09:00' })
    expect(booking.selectedDoctor.value?.id).toBe('doc-1')
    expect(booking.selectedDate.value).toBeNull()
    // A valid doctorId skips the doctor step (doctor card "Book" button flow).
    expect(booking.step.value).toBe(2)

    await booking.initializeFromQuery({ doctorId: 'doc-1', date: '2026-11-02', time: '09:00' })
    expect(booking.selectedDate.value).toBeNull()

    const past = yesterdayISO()
    const originalDates = availableDates
    availableDates = [past]
    await booking.initializeFromQuery({ doctorId: 'doc-1', date: past, time: '09:00' })
    availableDates = originalDates
    expect(booking.selectedDate.value).toBeNull()

    await booking.initializeFromQuery({ doctorId: 'doc-1', date: '2026-11-20', time: '23:59' })
    expect(booking.selectedSlot.value).toBeNull()
    expect(booking.step.value).toBe(1)
  })

  it('keeps validated values but still requires walking through the wizard', async () => {
    const booking = useBooking()
    await booking.fetchDoctors()

    await booking.initializeFromQuery({ doctorId: 'doc-1', date: '2026-11-20', time: '09:00' })

    expect(booking.selectedDoctor.value?.id).toBe('doc-1')
    expect(booking.selectedDate.value).toBe('2026-11-20')
    expect(booking.selectedSlot.value?.startTime).toBe('09:00')
    expect(booking.step.value).toBe(1)
    expect(booking.sessionTypeChosen.value).toBe(false)
    expect(booking.canSubmit.value).toBe(false)
  })
})

describe('submission', () => {
  it('online review initiates payment once even after duplicate submission', async () => {
    const booking = await reachReview('ONLINE')

    await Promise.all([booking.createAndPay(), booking.createAndPay()])

    expect(createCallsFor('/api/booking/create')).toHaveLength(1)
    expect(createCallsFor('/api/payment/initiate')).toHaveLength(1)
    expect(windowStub.location.href).toBe('https://pay.test/checkout')
    expect(booking.isSubmitting.value).toBe(false)
  })

  it('in-clinic review confirms without initiating payment', async () => {
    const booking = await reachReview('IN_CLINIC')

    await booking.createAndPay()

    expect(createCallsFor('/api/booking/create')).toHaveLength(1)
    expect(createCallsFor('/api/payment/initiate')).toHaveLength(0)
    expect(navigateMock).toHaveBeenCalledWith('/booking/success?bookingId=booking-1')
  })

  it('keeps the step and exposes an error when availability loading fails', async () => {
    const booking = useBooking()
    await booking.fetchDoctors()
    booking.selectDoctor(doctors[0]!)
    booking.goNext()
    await booking.fetchAvailableDates(11, 2026)
    booking.chooseDate('2026-11-20')
    fetchMock.mockImplementationOnce(async () => { throw new Error('network down') })

    const slots = await booking.fetchAvailableSlots('2026-11-20')

    expect(slots).toEqual([])
    expect(booking.error.value).toBeTruthy()
    expect(booking.step.value).toBe(2)
  })
})
