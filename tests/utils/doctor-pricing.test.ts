import { describe, expect, it } from 'vitest'
import { bookingAmountCents, centsToMajorString, configuredPriceLabel, majorToCents } from '~/lib/doctor-pricing'

describe('doctor pricing (integer minor units)', () => {
  it('converts decimal major values without floating-point drift', () => {
    expect(majorToCents('500.00')).toBe(50000)
    expect(majorToCents('0.10')).toBe(10)
    expect(majorToCents('1234.56')).toBe(123456)
  })

  it('uses the per-doctor price as a flat per-session price when configured', () => {
    // The listed price is the session price: duration never changes it.
    expect(bookingAmountCents(40000, '999.00', 60)).toBe(40000)
    expect(bookingAmountCents(40000, '999.00', 30)).toBe(40000)
    expect(bookingAmountCents(40000, '999.00', 45)).toBe(40000)
  })

  it('keeps legacy global price for doctors without a configured price', () => {
    expect(bookingAmountCents(0, '500.00', 60)).toBe(50000)
    expect(bookingAmountCents(0, '500.00', 45)).toBe(37500)
  })

  it('formats cents as a decimal string for server-side persistence', () => {
    expect(centsToMajorString(37500)).toBe('375.00')
    expect(centsToMajorString(5)).toBe('0.05')
  })

  it('treats zero as unconfigured price, not free or a future quote', () => {
    expect(configuredPriceLabel(0, 'EGP')).toBeNull()
    expect(configuredPriceLabel(-1, 'EGP')).toBeNull()
    expect(configuredPriceLabel(50000, 'EGP')).toBe('500.00 EGP')
  })
})
