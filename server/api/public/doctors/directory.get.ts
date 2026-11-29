import { defineEventHandler } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { majorToCents } from '~/lib/doctor-pricing'

/** Public-safe full doctor directory for the homepage link. */
export default defineEventHandler(async (event) => {
  const [doctors, settings] = await Promise.all([
    prisma.doctor.findMany({
      where: { isActive: true, user: { isActive: true } },
      select: {
        id: true,
        slug: true,
        bio: true,
        specializations: true,
        consultationPriceCents: true,
        currency: true,
        sessionDuration: true,
        user: { select: { name: true, photo: true } },
      },
      orderBy: [{ user: { name: 'asc' } }, { id: 'asc' }],
      take: 200,
    }),
    prisma.settings.findUnique({
      where: { id: 'singleton' },
      select: { sessionPricePerHour: true },
    }),
  ])
  const legacyPriceCents = majorToCents(settings?.sessionPricePerHour ?? 0)

  return {
    doctors: doctors.map((doctor) => ({
      id: doctor.id,
      name: doctor.user.name,
      photo: doctor.user.photo,
      slug: doctor.slug,
      bio: doctor.bio,
      specializations: doctor.specializations,
      consultationPriceCents: doctor.consultationPriceCents,
      effectivePriceCents: doctor.consultationPriceCents > 0 ? doctor.consultationPriceCents : legacyPriceCents,
      currency: doctor.currency,
      sessionDuration: doctor.sessionDuration,
    })),
  }
})
