import { describe, expect, it } from 'vitest'
import { makeSessionModeMock } from '~/tests/helpers/session-mode'

describe('session mode test mock', () => {
  it('preserves PRODUCTION and TEST window semantics without settings writes', async () => {
    const modeRef = { value: 'PRODUCTION' as 'PRODUCTION' | 'TEST' }
    const mock = await makeSessionModeMock(modeRef)
    const booking = { date: '2030-07-10', startTime: '10:00', endTime: '11:00' }
    const outside = Date.parse('2030-07-10T12:00:00')

    await expect(mock.getSessionJoinMode()).resolves.toBe('PRODUCTION')
    await expect(mock.assertSessionJoinAllowed(booking, outside)).rejects.toMatchObject({ statusCode: 403 })

    modeRef.value = 'TEST'
    await expect(mock.getSessionJoinMode()).resolves.toBe('TEST')
    await expect(mock.assertSessionJoinAllowed(booking, outside)).resolves.toBe('TEST')
  })
})
