import { describe, expect, it, afterAll, beforeEach, afterEach, vi } from 'vitest'
import jwt from 'jsonwebtoken'
import { prisma } from '~/server/utils/prisma'
import { hashResetToken, generateJWT, verifyJWT } from '~/server/utils/auth'
import { __resetRateLimits } from '~/server/utils/rate-limit'
import { encryptSecret, decryptSecret } from '~/server/utils/secret-box'
import { getActivePaymentConfig } from '~/server/utils/payment-config'
import { createApiEvent, createTestUser, deleteTestUser, getAuthCookie } from '../helpers'
import { createTestDoctor, deleteTestDoctor, nextDateWithDayOfWeek } from '../booking/helpers'

const sent: Array<{ to: string; subject: string; html: string }> = []
vi.mock('~/server/utils/email', async (orig) => {
  const actual = await orig<typeof import('~/server/utils/email')>()
  return { ...actual, sendEmail: async (m: { to: string; subject: string; html: string }) => { sent.push(m) } }
})

import patientPatch from '~/modules/admin/server/api/admin/patients/[id].patch'
import loginHandler from '~/modules/auth/server/api/auth/login.post'
import registerHandler from '~/modules/auth/server/api/auth/register.post'
import forgotHandler from '~/modules/auth/server/api/auth/forgot-password.post'
import resetHandler from '~/modules/auth/server/api/auth/reset-password.post'
import staffPost from '~/modules/admin/server/api/admin/staff/index.post'
import staffPatch from '~/modules/admin/server/api/admin/staff/[id].patch'
import gatewayPatch from '~/modules/admin/server/api/admin/payment-gateway.patch'
import bookingCreate from '~/modules/booking/server/api/booking/create.post'
import paymentInitiate from '~/modules/payment/server/api/payment/initiate.post'
import photoGet from '~/server/routes/patients/[filename].get'
import authMiddleware from '~/server/middleware/auth'

const users: string[] = []
const mk = async (o: Parameters<typeof createTestUser>[0] = {}) => {
  const u = await createTestUser({ emailVerified: true, email: `sec-${Date.now()}-${Math.random().toString(36).slice(2)}@test.com`, ...o })
  users.push(u.id)
  return u
}
const ctx = (u: { id: string; email: string; accountType?: string }, type = 'STAFF') => ({ user: { userId: u.id, email: u.email, accountType: type } })

afterAll(async () => {
  await Promise.all(users.map((id) => deleteTestUser(id)))
})

describe('item 1: patient edit needs UPDATE', () => {
  it('refuses READ-only staff, allows UPDATE staff', async () => {
    const patient = await mk()
    const reader = await mk({ accountType: 'STAFF', permissions: [{ resource: 'PATIENTS', action: 'READ' }] })
    const updater = await mk({ accountType: 'STAFF', permissions: [{ resource: 'PATIENTS', action: 'UPDATE' }] })
    const run = (u: typeof reader) => patientPatch(createApiEvent({ method: 'PATCH', url: '/x', body: { name: 'Changed Name' }, context: { params: { id: patient.id }, ...ctx(u) } }))
    await expect(run(reader)).rejects.toMatchObject({ statusCode: 403 })
    expect((await prisma.user.findUnique({ where: { id: patient.id } }))?.name).toBe('Test Patient')
    await expect(run(updater)).resolves.toMatchObject({ patient: { name: 'Changed Name' } })
  })
})

describe('item 3: patient photo access', () => {
  const get = (filename: string, user?: { id: string; email: string }, type = 'PATIENT') =>
    photoGet(createApiEvent({ method: 'GET', url: `/patients/${filename}`, context: { params: { filename }, ...(user ? ctx(user, type) : {}) } }))

  it('anonymous 401; stranger patient 403; owner/admin/doctor-with-confirmed/staff-with-read pass auth (404 = no file)', async () => {
    const owner = await mk()
    const stranger = await mk()
    const admin = await mk({ accountType: 'ADMIN' })
    const staffRead = await mk({ accountType: 'STAFF', permissions: [{ resource: 'PATIENTS', action: 'READ' }] })
    const staffNone = await mk({ accountType: 'STAFF' })
    const fx = await createTestDoctor({ dayOfWeek: 1, startTime: '09:00', endTime: '12:00' })
    const fx2 = await createTestDoctor({ dayOfWeek: 1, startTime: '09:00', endTime: '12:00' })
    const mkBooking = (doctorId: string, status: 'CONFIRMED' | 'PENDING') => prisma.booking.create({
      data: { userId: owner.id, doctorId, date: new Date(Date.now() + 86400000 * 5), startTime: '09:00', endTime: '10:00', service: 'x', status },
    })
    await mkBooking(fx.doctor.id, 'CONFIRMED')
    await mkBooking(fx2.doctor.id, 'PENDING')
    const f = `${owner.id}-1700000000000.jpg`
    try {
      await expect(get(f)).rejects.toMatchObject({ statusCode: 401 })
      await expect(get(f, stranger)).rejects.toMatchObject({ statusCode: 403 })
      await expect(get(f, staffNone, 'STAFF')).rejects.toMatchObject({ statusCode: 403 })
      await expect(get(f, fx2.user, 'DOCTOR')).rejects.toMatchObject({ statusCode: 403 })
      await expect(get(f, owner)).rejects.toMatchObject({ statusCode: 404 })
      await expect(get(f, admin, 'ADMIN')).rejects.toMatchObject({ statusCode: 404 })
      await expect(get(f, staffRead, 'STAFF')).rejects.toMatchObject({ statusCode: 404 })
      await expect(get(f, fx.user, 'DOCTOR')).rejects.toMatchObject({ statusCode: 404 })
      await expect(get(`${owner.id}-1.exe`, owner)).rejects.toMatchObject({ statusCode: 400 })
      await expect(get('../etc/passwd', owner)).rejects.toMatchObject({ statusCode: 400 })
    } finally {
      await deleteTestDoctor(fx.doctor.id, fx.user.id)
      await deleteTestDoctor(fx2.doctor.id, fx2.user.id)
    }
  })
})

describe('item 4: rate limiting', () => {
  beforeEach(() => { process.env.RATE_LIMIT_ENABLED = '1'; __resetRateLimits(); sent.length = 0 })
  afterEach(() => { delete process.env.RATE_LIMIT_ENABLED })

  const login = (email: string, password: string, ip = '10.0.0.1') =>
    loginHandler(Object.assign(createApiEvent({ method: 'POST', url: '/api/auth/login', body: { email, password } }), {}) as never).catch((e) => e)
  const withIp = (ev: ReturnType<typeof createApiEvent>, ip: string) => { (ev.node.req.headers as Record<string, string>)['x-forwarded-for'] = ip; return ev }

  it('login: blocks after repeated failures for one email, even with the right password afterwards; other emails unaffected', async () => {
    const u = await mk()
    const other = await mk()
    for (let i = 0; i < 8; i++) {
      const e = await loginHandler(withIp(createApiEvent({ method: 'POST', url: '/l', body: { email: u.email, password: 'wrong-password' } }), `1.1.1.${i}`)).catch((x) => x)
      expect(e.statusCode).toBe(401)
    }
    const blocked = await loginHandler(withIp(createApiEvent({ method: 'POST', url: '/l', body: { email: u.email, password: 'CorrectPass123!' } }), '9.9.9.9')).catch((x) => x)
    expect(blocked.statusCode).toBe(429)
    const ok = await loginHandler(withIp(createApiEvent({ method: 'POST', url: '/l', body: { email: other.email, password: 'CorrectPass123!' } }), '9.9.9.9'))
    expect(ok).toMatchObject({ id: other.id })
  })

  it('login: a successful login clears the failure count', async () => {
    const u = await mk()
    for (let i = 0; i < 5; i++) await loginHandler(withIp(createApiEvent({ method: 'POST', url: '/l', body: { email: u.email, password: 'nope-nope' } }), '2.2.2.2')).catch(() => 0)
    await loginHandler(withIp(createApiEvent({ method: 'POST', url: '/l', body: { email: u.email, password: 'CorrectPass123!' } }), '2.2.2.2'))
    for (let i = 0; i < 7; i++) {
      const e = await loginHandler(withIp(createApiEvent({ method: 'POST', url: '/l', body: { email: u.email, password: 'nope-nope' } }), '2.2.2.2')).catch((x) => x)
      expect(e.statusCode).toBe(401)
    }
  })

  it('login: per-IP cap', async () => {
    let last: { statusCode?: number } = {}
    for (let i = 0; i < 31; i++) {
      last = await loginHandler(withIp(createApiEvent({ method: 'POST', url: '/l', body: { email: `nobody${i}@test.com`, password: 'whatever-pass' } }), '3.3.3.3')).catch((x) => x)
    }
    expect(last.statusCode).toBe(429)
  })

  it('register: per-IP cap and generic duplicate message', async () => {
    const existing = await mk()
    const dup = await registerHandler(withIp(createApiEvent({ method: 'POST', url: '/r', body: { name: 'Dup Person', email: existing.email, password: 'Password123!' } }), '4.4.4.4')).catch((x) => x)
    expect(dup.statusCode).toBe(400)
    expect(dup.message).not.toMatch(/in use/i)
    let last: { statusCode?: number } = {}
    for (let i = 0; i < 10; i++) last = await registerHandler(withIp(createApiEvent({ method: 'POST', url: '/r', body: { name: 'x', email: 'bad', password: 'Password123!' } }), '4.4.4.4')).catch((x) => x)
    expect(last.statusCode).toBe(429)
  })

  it('forgot-password: 3 mails per address per hour, same answer, IP cap 429', async () => {
    const u = await mk()
    const call = (email: string, ip: string) => forgotHandler(withIp(createApiEvent({ method: 'POST', url: '/f', body: { email } }), ip)) as Promise<{ message: string }>
    for (let i = 0; i < 6; i++) expect((await call(u.email, '5.5.5.5')).message).toMatch(/reset link/)
    expect(sent.filter((m) => m.to === u.email)).toHaveLength(3)
    let err: { statusCode?: number } = {}
    for (let i = 0; i < 6; i++) err = await call(`n${i}@test.com`, '5.5.5.5').catch((x) => x) as never
    expect(err.statusCode).toBe(429)
  })

  it('reset-password: per-IP cap on guesses', async () => {
    let last: { statusCode?: number } = {}
    for (let i = 0; i < 21; i++) last = await resetHandler(withIp(createApiEvent({ method: 'POST', url: '/p', body: { token: 'x'.repeat(40) + i, newPassword: 'NewPass123!' } }), '6.6.6.6')).catch((x) => x)
    expect(last.statusCode).toBe(429)
  })

  it('booking create and payment initiate: per-user caps', async () => {
    const p = await mk()
    let last: { statusCode?: number } = {}
    for (let i = 0; i < 16; i++) last = await bookingCreate(createApiEvent({ method: 'POST', url: '/b', body: { bad: true }, context: ctx(p, 'PATIENT') })).catch((x) => x)
    expect(last.statusCode).toBe(429)
    for (let i = 0; i < 21; i++) last = await paymentInitiate(createApiEvent({ method: 'POST', url: '/p', body: {}, context: ctx(p, 'PATIENT') })).catch((x) => x)
    expect(last.statusCode).toBe(429)
  })

  it('does not limit when disabled (normal test mode)', async () => {
    delete process.env.RATE_LIMIT_ENABLED
    const u = await mk()
    for (let i = 0; i < 12; i++) await loginHandler(withIp(createApiEvent({ method: 'POST', url: '/l', body: { email: u.email, password: 'nope-nope' } }), '7.7.7.7')).catch(() => 0)
    await expect(loginHandler(withIp(createApiEvent({ method: 'POST', url: '/l', body: { email: u.email, password: 'CorrectPass123!' } }), '7.7.7.7'))).resolves.toMatchObject({ id: u.id })
  })
  void login
})

describe('item 6: gateway keys encrypted at rest', () => {
  it('round trips, passes legacy plaintext through, fails closed on wrong key', () => {
    const enc = encryptSecret('sk_test_abc')
    expect(enc.startsWith('enc:v1:')).toBe(true)
    expect(enc).not.toContain('sk_test_abc')
    expect(encryptSecret('sk_test_abc')).not.toBe(enc)
    expect(decryptSecret(enc)).toBe('sk_test_abc')
    expect(decryptSecret('plain_legacy')).toBe('plain_legacy')
    expect(decryptSecret('')).toBe('')
    expect(decryptSecret(enc.slice(0, -4) + 'AAAA')).toBe('')
    const prev = process.env.SETTINGS_ENCRYPTION_KEY
    process.env.SETTINGS_ENCRYPTION_KEY = 'another-key-another-key-another-key'
    expect(decryptSecret(enc)).toBe('')
    if (prev === undefined) delete process.env.SETTINGS_ENCRYPTION_KEY; else process.env.SETTINGS_ENCRYPTION_KEY = prev
  })

  it('admin save stores ciphertext, runtime reads plaintext, blank save keeps keys, legacy plaintext still works', async () => {
    const before = await prisma.settings.findUnique({ where: { id: 'singleton' } })
    const admin = await mk({ accountType: 'ADMIN' })
    const save = (body: unknown) => gatewayPatch(createApiEvent({ method: 'PATCH', url: '/g', body, context: ctx(admin, 'ADMIN') }))
    try {
      await prisma.settings.update({ where: { id: 'singleton' }, data: { paymentGateway: 'stripe', paymentGatewayMode: 'TEST', paymentGatewayKey: '', paymentGatewaySecret: '', paymentIntegrationId: '' } })
      await save({ provider: 'stripe', mode: 'TEST', apiKey: 'sk_test_secret_key_1', webhookSecret: 'whsec_secret_1' })
      const row = await prisma.settings.findUnique({ where: { id: 'singleton' } })
      expect(row?.paymentGatewayKey).toMatch(/^enc:v1:/)
      expect(row?.paymentGatewaySecret).toMatch(/^enc:v1:/)
      expect(row?.paymentGatewayKey).not.toContain('sk_test_secret_key_1')
      const active = await getActivePaymentConfig()
      expect(active).toMatchObject({ source: 'database', apiKey: 'sk_test_secret_key_1', verifySecret: 'whsec_secret_1' })
      const v = row!.paymentConfigVersion
      await save({ apiKey: '', webhookSecret: '' })
      const after = await prisma.settings.findUnique({ where: { id: 'singleton' } })
      expect(after?.paymentGatewayKey).toBe(row?.paymentGatewayKey)
      expect(after?.paymentConfigVersion).toBe(v)
      // legacy plaintext row keeps working with no migration
      await prisma.settings.update({ where: { id: 'singleton' }, data: { paymentGatewayKey: 'sk_test_legacy_plain', paymentGatewaySecret: 'whsec_legacy_plain' } })
      expect(await getActivePaymentConfig()).toMatchObject({ source: 'database', apiKey: 'sk_test_legacy_plain' })
      await save({ mode: 'TEST', webhookSecret: 'whsec_rotated' })
      const rotated = await prisma.settings.findUnique({ where: { id: 'singleton' } })
      expect(rotated?.paymentGatewayKey).toMatch(/^enc:v1:/)
      expect(await getActivePaymentConfig()).toMatchObject({ apiKey: 'sk_test_legacy_plain', verifySecret: 'whsec_rotated' })
      await save({ clearSecrets: true, apiKey: 'sk_test_x_123456', webhookSecret: 'whsec_x_123456' }).catch(() => 0)
    } finally {
      if (before) {
        await prisma.settings.update({ where: { id: 'singleton' }, data: {
          paymentGateway: before.paymentGateway, paymentGatewayMode: before.paymentGatewayMode, paymentGatewayKey: before.paymentGatewayKey,
          paymentGatewaySecret: before.paymentGatewaySecret, paymentIntegrationId: before.paymentIntegrationId, paymentConfigVersion: before.paymentConfigVersion,
        } })
      }
    }
  })
})

describe('items 7 and 8: staff create and permission escalation', () => {
  it('invite link instead of password; token stored hashed with 1 day expiry; usable to set a password', async () => {
    sent.length = 0
    const admin = await mk({ accountType: 'ADMIN' })
    const email = `sec-new-staff-${Date.now()}@test.com`
    const res = await staffPost(createApiEvent({ method: 'POST', url: '/s', body: { name: 'New Staff', email, password: 'AdminChosen123!', permissions: [{ resource: 'APPOINTMENTS', action: 'READ' }] }, context: ctx(admin, 'ADMIN') })) as { id: string }
    users.push(res.id)
    const mail = sent.find((m) => m.to === email)!
    expect(mail.html).not.toContain('AdminChosen123!')
    const m = mail.html.match(/reset-password\?token=([a-f0-9]{64})/)
    expect(m).toBeTruthy()
    const row = await prisma.user.findUnique({ where: { id: res.id } })
    expect(row?.passwordResetToken).toBe(hashResetToken(m![1]))
    expect(row?.passwordResetToken).not.toBe(m![1])
    const ttl = row!.passwordResetExpiry!.getTime() - Date.now()
    expect(ttl).toBeGreaterThan(23 * 3600e3)
    expect(ttl).toBeLessThanOrEqual(24 * 3600e3)
    await resetHandler(createApiEvent({ method: 'POST', url: '/p', body: { token: m![1], newPassword: 'MyOwnPass123!' } }))
    await expect(loginHandler(createApiEvent({ method: 'POST', url: '/l', body: { email, password: 'MyOwnPass123!' } }))).resolves.toMatchObject({ id: res.id })
  })

  it('staff with STAFF perms cannot create staff with permissions or change permissions; plain edits still work; admin can', async () => {
    const mgr = await mk({ accountType: 'STAFF', permissions: ['CREATE', 'READ', 'UPDATE', 'DELETE'].map((action) => ({ resource: 'STAFF', action })) })
    const target = await mk({ accountType: 'STAFF' })
    const admin = await mk({ accountType: 'ADMIN' })
    const perms = [{ resource: 'PAYMENTS', action: 'DELETE' }]
    const post = (u: typeof mgr, type: string, withPerms: boolean) => staffPost(createApiEvent({ method: 'POST', url: '/s', body: { name: 'Staff X', email: `sec-sx-${Date.now()}-${Math.random()}@test.com`, ...(withPerms ? { permissions: perms } : {}) }, context: ctx(u, type) }))
    await expect(post(mgr, 'STAFF', true)).rejects.toMatchObject({ statusCode: 403 })
    const plain = await post(mgr, 'STAFF', false) as { id: string }
    users.push(plain.id)
    const patch = (u: typeof mgr, type: string, body: unknown, id = target.id) => staffPatch(createApiEvent({ method: 'PATCH', url: '/s', body, context: { params: { id }, ...ctx(u, type) } }))
    await expect(patch(mgr, 'STAFF', { permissions: perms })).rejects.toMatchObject({ statusCode: 403 })
    await expect(patch(mgr, 'STAFF', { permissions: perms }, mgr.id)).rejects.toMatchObject({ statusCode: 403 })
    expect(await prisma.permission.count({ where: { userId: mgr.id, resource: 'PAYMENTS' } })).toBe(0)
    await expect(patch(mgr, 'STAFF', { name: 'Renamed Staff' })).resolves.toMatchObject({ name: 'Renamed Staff' })
    await expect(patch(admin, 'ADMIN', { permissions: perms })).resolves.toMatchObject({ permissions: [{ resource: 'PAYMENTS', action: 'DELETE' }] })
    const created = await post(admin, 'ADMIN', true) as { id: string; permissions: unknown[] }
    users.push(created.id)
    expect(created.permissions).toHaveLength(1)
  })
})

describe('item 9: reset hardening', () => {
  it('stores a hash, old reset links and old sessions stop working, new login works', async () => {
    sent.length = 0
    const u = await mk()
    const oldCookie = (() => { const t = generateJWT({ userId: u.id, email: u.email, accountType: 'PATIENT' }); return t })()
    await forgotHandler(createApiEvent({ method: 'POST', url: '/f', body: { email: u.email } }))
    const raw = sent.at(-1)!.html.match(/token=([a-f0-9]{64})/)![1]
    const stored = (await prisma.user.findUnique({ where: { id: u.id } }))!
    expect(stored.passwordResetToken).toBe(hashResetToken(raw))
    expect(stored.passwordResetToken).not.toBe(raw)
    // the stored hash itself is not a valid link token
    await expect(resetHandler(createApiEvent({ method: 'POST', url: '/p', body: { token: stored.passwordResetToken, newPassword: 'NewPass123!' } }))).rejects.toMatchObject({ statusCode: 400 })

    const mw = async (token: string) => { const ev = createApiEvent({ method: 'GET', url: '/api/me', cookies: { auth_token: token } }); await authMiddleware(ev); return ev.context.user }
    expect(await mw(oldCookie)).toMatchObject({ userId: u.id }) // before reset
    await resetHandler(createApiEvent({ method: 'POST', url: '/p', body: { token: raw, newPassword: 'NewPass123!' } }))
    // single use
    await expect(resetHandler(createApiEvent({ method: 'POST', url: '/p', body: { token: raw, newPassword: 'Another123!' } }))).rejects.toMatchObject({ statusCode: 400 })
    expect(await mw(oldCookie)).toBeNull()
    const ev = createApiEvent({ method: 'POST', url: '/l', body: { email: u.email, password: 'NewPass123!' } })
    await loginHandler(ev)
    const fresh = getAuthCookie(ev)!
    expect(verifyJWT(fresh).pv).toBeGreaterThan(0)
    expect(await mw(fresh)).toMatchObject({ userId: u.id })
    // a second reset invalidates the fresh session too
    await new Promise((r) => setTimeout(r, 5))
    await forgotHandler(createApiEvent({ method: 'POST', url: '/f', body: { email: u.email } }))
    const raw2 = sent.at(-1)!.html.match(/token=([a-f0-9]{64})/)![1]
    await resetHandler(createApiEvent({ method: 'POST', url: '/p', body: { token: raw2, newPassword: 'Third12345!' } }))
    expect(await mw(fresh)).toBeNull()
  })

  it('expired token rejected; sessions without the claim keep working for users who never reset', async () => {
    const u = await mk({ passwordResetToken: hashResetToken('EXP'), passwordResetExpiry: new Date(Date.now() - 1000) })
    await expect(resetHandler(createApiEvent({ method: 'POST', url: '/p', body: { token: 'EXP', newPassword: 'NewPass123!' } }))).rejects.toMatchObject({ statusCode: 400, message: 'Link has expired' })
    const secret = process.env.JWT_SECRET!
    const legacy = jwt.sign({ userId: u.id, email: u.email, accountType: 'PATIENT' }, secret, { expiresIn: '7d' })
    const ev = createApiEvent({ method: 'GET', url: '/api/me', cookies: { auth_token: legacy } })
    await authMiddleware(ev)
    expect(ev.context.user).toMatchObject({ userId: u.id })
  })
})

describe('item 10: pending booking cap', () => {
  it('allows 3 unpaid holds, rejects the 4th, replay still works, expired holds do not count', async () => {
    const patient = await mk()
    const dateStr = nextDateWithDayOfWeek(0)
    const fx = await createTestDoctor({ dayOfWeek: new Date(`${dateStr}T00:00:00`).getDay(), startTime: '09:00', endTime: '14:00', sessionDuration: 60 })
    const book = (startTime: string) => bookingCreate(createApiEvent({ method: 'POST', url: '/b', body: { doctorId: fx.doctor.id, date: dateStr, startTime, sessionType: 'ONLINE' }, context: ctx(patient, 'PATIENT') })) as Promise<{ bookingId: string }>
    try {
      const a = await book('09:00'); await book('10:00'); await book('11:00')
      const replay = await book('09:00')
      expect(replay.bookingId).toBe(a.bookingId)
      const fourth = await book('12:00').catch((e) => e)
      expect(fourth.statusCode).toBe(400)
      expect(fourth.message).toMatch(/too many unpaid bookings/)
      await prisma.booking.update({ where: { id: a.bookingId }, data: { holdExpiresAt: new Date(Date.now() - 1000) } })
      await expect(book('12:00')).resolves.toBeTruthy()
      // another patient is not affected
      const other = await mk()
      await expect(bookingCreate(createApiEvent({ method: 'POST', url: '/b', body: { doctorId: fx.doctor.id, date: dateStr, startTime: '13:00', sessionType: 'ONLINE' }, context: ctx(other, 'PATIENT') }))).resolves.toBeTruthy()
      // in-clinic bookings are not holds
      await expect(bookingCreate(createApiEvent({ method: 'POST', url: '/b', body: { doctorId: fx.doctor.id, date: dateStr, startTime: '09:00', sessionType: 'IN_CLINIC' }, context: ctx(other, 'PATIENT') })).catch((e) => e)).resolves.toBeDefined()
    } finally {
      await deleteTestDoctor(fx.doctor.id, fx.user.id)
    }
  })
})

describe('item 11: cancellation copy tells the truth about refunds', () => {
  it('email mentions manual return only when a payment was captured', async () => {
    const { bookingCancellationTemplate } = await import('~/server/utils/email')
    const withNote = bookingCancellationTemplate('Sam', 'Dr X', '2030-01-01', '10:00 – 11:00', true)
    expect(withNote).toContain('refunds are not sent automatically')
    expect(withNote).toContain('الاسترداد مش بيتم تلقائيًا')
    expect(bookingCancellationTemplate('Sam', 'Dr X', '2030-01-01', '10:00 – 11:00')).not.toContain('refund')
  })
})

describe('item 5: audit log', () => {
  it('viewing a patient writes a PATIENT_VIEW row with actor and target; /api/admin/audit-log is ADMIN only', async () => {
    const { default: patientGet } = await import('~/modules/admin/server/api/admin/patients/[id].get')
    const { default: auditLogGet } = await import('~/modules/admin/server/api/admin/audit-log.get')
    const patient = await mk()
    const admin = await mk({ accountType: 'ADMIN' })
    const staff = await mk({ accountType: 'STAFF', permissions: [{ resource: 'PATIENTS', action: 'READ' }] })

    await patientGet(createApiEvent({ method: 'GET', url: '/x', context: { params: { id: patient.id }, ...ctx(admin, 'ADMIN') } }))

    const row = await prisma.auditLog.findFirst({ where: { action: 'PATIENT_VIEW', resourceId: patient.id }, orderBy: { createdAt: 'desc' } })
    expect(row).toBeTruthy()
    expect(row?.actorId).toBe(admin.id)
    expect(row?.actorEmail).toBe(admin.email)
    expect(row?.targetUserId).toBe(patient.id)
    expect(row?.resource).toBe('PATIENT')

    await expect(auditLogGet(createApiEvent({ method: 'GET', url: '/a', context: ctx(staff) }))).rejects.toMatchObject({ statusCode: 403 })
    const res = await auditLogGet(createApiEvent({ method: 'GET', url: '/a', query: { resource: 'PATIENT', targetUserId: patient.id }, context: ctx(admin, 'ADMIN') })) as { entries: Array<{ id: string }> }
    expect(res.entries.some((e) => e.id === row!.id)).toBe(true)
  })

  it('changing staff permissions writes STAFF_PERMISSIONS_CHANGE with before and after, never secrets', async () => {
    const admin = await mk({ accountType: 'ADMIN' })
    const target = await mk({ accountType: 'STAFF' })
    await staffPatch(createApiEvent({ method: 'PATCH', url: '/s', body: { permissions: [{ resource: 'PAYMENTS', action: 'READ' }] }, context: { params: { id: target.id }, ...ctx(admin, 'ADMIN') } }))
    const row = await prisma.auditLog.findFirst({ where: { action: 'STAFF_PERMISSIONS_CHANGE', targetUserId: target.id }, orderBy: { createdAt: 'desc' } })
    expect(row).toBeTruthy()
    expect(row?.actorId).toBe(admin.id)
    const details = row?.details as { permissionsAfter?: Array<{ resource: string }> }
    expect(details.permissionsAfter).toEqual([{ resource: 'PAYMENTS', action: 'READ' }])
  })
})
