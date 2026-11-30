import { defineEventHandler, readBody, getRouterParam, createError } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { hashPassword } from '~/server/utils/auth'
import { requirePermission } from '~/server/utils/permissions'
import { adminDoctorPatchSchema, validationMessage } from '~/server/utils/validation'

export default defineEventHandler(async (event) => {
  await requirePermission(event, 'DOCTORS', 'UPDATE')

  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, message: 'Doctor ID is required' })
  }

  const body = await readBody<unknown>(event).catch(() => undefined)
  const parsed = adminDoctorPatchSchema.safeParse(body)
  if (!parsed.success) {
    throw createError({ statusCode: 400, message: validationMessage(parsed.error) })
  }

  const doctor = await prisma.doctor.findUnique({
    where: { id },
    include: { user: { select: { email: true } } },
  })
  if (!doctor) {
    throw createError({ statusCode: 404, message: 'Doctor not found' })
  }

  const { name, email, password, phone, bio, specializations, isActive, consultationPriceCents, currency, sessionDuration } = parsed.data

  const userUpdateData: { name?: string; email?: string; password?: string; phone?: string | null; isActive?: boolean } = {}
  if (name !== undefined) userUpdateData.name = name
  if (email !== undefined) {
    const normalizedEmail = email.toLowerCase()
    if (normalizedEmail !== doctor.user.email) {
      const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } })
      if (existing) {
        throw createError({ statusCode: 400, message: 'Email already in use' })
      }
    }
    userUpdateData.email = normalizedEmail
  }
  if (password !== undefined) {
    userUpdateData.password = await hashPassword(password)
  }
  if (phone !== undefined) userUpdateData.phone = phone ? phone : null
  if (isActive !== undefined) userUpdateData.isActive = isActive

  const doctorUpdateData: {
    isActive?: boolean
    bio?: string | null
    specializations?: string[]
    consultationPriceCents?: number
    currency?: string
    sessionDuration?: number
  } = {}
  if (isActive !== undefined) doctorUpdateData.isActive = isActive
  if (bio !== undefined) doctorUpdateData.bio = bio ? bio : null
  if (specializations !== undefined) doctorUpdateData.specializations = specializations
  if (consultationPriceCents !== undefined) doctorUpdateData.consultationPriceCents = consultationPriceCents
  if (currency !== undefined) doctorUpdateData.currency = currency
  if (sessionDuration !== undefined) doctorUpdateData.sessionDuration = sessionDuration

  await prisma.$transaction(async (tx) => {
    if (Object.keys(userUpdateData).length > 0) {
      await tx.user.update({ where: { id: doctor.userId }, data: userUpdateData })
    }
    if (Object.keys(doctorUpdateData).length > 0) {
      await tx.doctor.update({ where: { id }, data: doctorUpdateData })
    }
    // Availability drives slot generation; keep it aligned with the profile
    // duration when an ADMIN explicitly changes it.
    if (sessionDuration !== undefined) {
      await tx.availability.updateMany({ where: { doctorId: id }, data: { sessionDuration } })
    }
  })

  const updated = await prisma.doctor.findUnique({
    where: { id },
    include: {
      user: { select: { id: true, name: true, email: true, phone: true, photo: true } },
    },
  })

  if (!updated) {
    throw createError({ statusCode: 404, message: 'Doctor not found' })
  }

  return {
    id: updated.id,
    userId: updated.userId,
    name: updated.user.name,
    email: updated.user.email,
    phone: updated.user.phone,
    photo: updated.user.photo,
    bio: updated.bio,
    consultationPriceCents: updated.consultationPriceCents,
    currency: updated.currency,
    sessionDuration: updated.sessionDuration,
    slug: updated.slug,
    specializations: updated.specializations,
    isActive: updated.isActive,
  }
})
