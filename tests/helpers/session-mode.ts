import { vi } from 'vitest'
import type { SessionJoinBooking, SessionJoinMode } from '~/lib/session-join'

export interface ModeRef {
  value: SessionJoinMode
}

/**
 * Deterministic replacement for the persisted session-join setting in tests.
 * It preserves the real PRODUCTION/TEST window semantics from
 * `lib/session-join` but never reads or writes the shared settings row.
 */
export async function makeSessionModeMock(modeRef: ModeRef) {
  const actual = await vi.importActual<typeof import('~/server/utils/session-join-mode')>(
    '~/server/utils/session-join-mode',
  )
  const { canJoinSessionAt, meetingWindowFor } = await import('~/lib/session-join')
  const { createError } = await import('h3')

  return {
    ...actual,
    getSessionJoinMode: vi.fn(async () => modeRef.value),
    assertSessionJoinAllowed: vi.fn(async (booking: SessionJoinBooking, nowMs = Date.now()): Promise<SessionJoinMode> => {
      if (canJoinSessionAt(booking, nowMs, modeRef.value)) return modeRef.value
      const { closeAt } = meetingWindowFor(booking)
      throw createError({
        statusCode: 403,
        message: nowMs >= closeAt ? 'Session has ended' : 'Session is not available at this time',
      })
    }),
  }
}
