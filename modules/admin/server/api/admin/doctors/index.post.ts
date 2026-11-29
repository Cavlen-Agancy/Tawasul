import { defineEventHandler, readBody, createError, setResponseStatus } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { hashPassword } from '~/server/utils/auth'
import { requirePermission } from '~/server/utils/permissions'
import { adminDoctorCreateWithAccountSchema, validationMessage } from '~/server/utils/validation'
import { sendEmail, doctorWelcomeTemplate } from '~/server/utils/email'

function slugifyName(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'doctor'
  return `dr-${base}`
}

export default defineEventHandler(async (event) => {
  await requirePermission(event, 'DOCTORS', 'CREATE')

  const body = await readBody<unknown>(event).catch(() => undefined)
  const parsed = adminDoctorCreateWithAccountSchema.safeParse(body)
  if (!parsed.success) {
    throw createError({ statusCode: 400, message: validationMessage(parsed.error) })
  }
  const { name, email, password, consultationPriceCents, currency, sessionDuration, bio } = parsed.data

  const normalizedEmail = email.toLowerCase()
  const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } })
  if (existing) {
    throw createError({ statusCode: 400, message: 'Email already in use' })
  }

  const hashed = await hashPassword(password)
  const defaultSchedules = await prisma.adminSchedule.findMany({
    where: { isActive: true },
    orderBy: { dayOfWeek: 'asc' },
  })

  let slug = slugifyName(name)
  let suffix = 2
  while (await prisma.doctor.findUnique({ where: { slug } })) {
    slug = `${slugifyName(name)}-${suffix}`
    suffix += 1
  }

  const user = await prisma.user.create({
    data: {
      name: name.trim(),
      email: normalizedEmail,
      password: hashed,
      accountType: 'DOCTOR',
      emailVerified: true,
      isActive: true,
      doctor: {
        create: {
          slug,
          specializations: [],
          bio: bio || null,
          consultationPriceCents,
          currency,
          sessionDuration,
          availability: defaultSchedules.length > 0
            ? {
                create: defaultSchedules.map((schedule) => ({
                  dayOfWeek: schedule.dayOfWeek,
                  startTime: schedule.startTime,
                  endTime: schedule.endTime,
                  // New doctors use the profile duration by default (60 min).
                  sessionDuration,
                })),
              }
            : undefined,
        },
      },
    },
    include: { doctor: true },
  })

  const appUrl = process.env.APP_URL || 'http://localhost:3000'

  try {
    await sendEmail({
      to: user.email,
      subject: 'Welcome to Tawasul Academy — Your account is ready',
      html: doctorWelcomeTemplate(user.name, user.email, password, appUrl),
    })
  } catch (error) {
    console.error('[admin] Doctor welcome email failed:', error)
  }

  setResponseStatus(event, 201)
  return {
    id: user.doctor!.id,
    userId: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    photo: user.photo,
    bio: user.doctor!.bio,
    consultationPriceCents: user.doctor!.consultationPriceCents,
    currency: user.doctor!.currency,
    sessionDuration: user.doctor!.sessionDuration,
    slug: user.doctor!.slug,
    specializations: user.doctor!.specializations,
    isActive: user.doctor!.isActive,
  }
})
