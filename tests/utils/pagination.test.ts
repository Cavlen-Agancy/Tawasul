import { describe, expect, it } from 'vitest'
import { paginationWindow, positiveInt } from '~/lib/pagination'

describe('blog pagination', () => {
  it('parses positive integer query values and falls back safely', () => {
    expect(positiveInt('3', 1)).toBe(3)
    expect(positiveInt(4, 1)).toBe(4)
    expect(positiveInt(undefined, 1)).toBe(1)
    expect(positiveInt('0', 9)).toBe(9)
    expect(positiveInt('-2', 9)).toBe(9)
    expect(positiveInt('not-a-number', 9)).toBe(9)
  })

  it('builds a bounded window around the current page', () => {
    for (const current of [1, 2, 6, 11, 12]) {
      const window = paginationWindow(current, 12)
      expect(window.length).toBeLessThanOrEqual(7)
      expect(window).toContain(current)
      expect(window[0]).toBe(1)
      expect(window[window.length - 1]).toBe(12)
    }
    expect(paginationWindow(1, 5)).toEqual([1, 2, 3, 4, 5])
  })
})
