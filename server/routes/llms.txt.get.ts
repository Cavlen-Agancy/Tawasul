import { defineEventHandler } from 'h3'
import { prisma } from '~/server/utils/prisma'
import { configuredPriceLabel } from '~/lib/doctor-pricing'

/**
 * /llms.txt — a short, link-first summary for AI answer engines (GEO).
 * Same facts the site already publishes: services, doctors, articles, contact.
 * Falls back to the static sections if the database is unavailable.
 */
export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const base = String(config.public.appUrl || 'http://localhost:3000').replace(/\/$/, '')

  let doctors: Array<{ id: string; slug: string; name: string; specializations: string[]; price: string | null; currency: string }> = []
  let posts: Array<{ slug: string; title: string; excerpt: string }> = []
  let contact: { email: string | null; phone: string | null; whatsapp: string | null } = { email: null, phone: null, whatsapp: null }

  try {
    const [doctorRows, postRows, settings] = await Promise.all([
      prisma.doctor.findMany({
        where: { isActive: true, user: { isActive: true } },
        select: {
          id: true,
          slug: true,
          specializations: true,
          consultationPriceCents: true,
          currency: true,
          user: { select: { name: true } },
        },
        orderBy: [{ user: { name: 'asc' } }, { id: 'asc' }],
        take: 100,
      }),
      prisma.blogPost.findMany({
        where: { status: 'PUBLISHED' },
        select: { slug: true, title: true, excerpt: true },
        orderBy: { publishedAt: 'desc' },
        take: 50,
      }),
      prisma.settings.findUnique({
        where: { id: 'singleton' },
        select: { contactEmail: true, contactPhone: true, whatsappNumber: true },
      }),
    ])

    doctors = doctorRows.map((doctor) => ({
      id: doctor.id,
      slug: doctor.slug,
      name: doctor.user.name,
      specializations: doctor.specializations ?? [],
      price: configuredPriceLabel(doctor.consultationPriceCents, doctor.currency),
      currency: doctor.currency,
    }))
    posts = postRows
    contact = {
      email: settings?.contactEmail ?? null,
      phone: settings?.contactPhone ?? null,
      whatsapp: settings?.whatsappNumber ?? null,
    }
  } catch {
    // Static sections below are still useful if the database is down.
  }

  const lines: string[] = [
    '# أكاديمية تواصل — Tawasul Academy',
    '',
    '> أكاديمية تواصل منصة استشارات نفسية وتربوية وأسرية وتخاطب في مصر، بجلسات أونلاين وحضورية، مع نخبة من الاستشاريين والأخصائيين المعتمدين وبسرية تامة.',
    '',
    '## عن الأكاديمية',
    '- الاسم: أكاديمية تواصل (Tawasul Academy)',
    '- المجال: الصحة النفسية، الإرشاد الأسري والتربوي، التخاطب وتعديل السلوك',
    '- طريقة تقديم الجلسات: أونلاين بالفيديو أو حضوريًا',
    '- السعر: سعر ثابت لكل جلسة يظهر في صفحة الطبيب',
    '',
    '## الصفحات الرئيسية',
    `- [الرئيسية](${base}/): تعريف بالخدمات وطريقة الحجز`,
    `- [الأطباء](${base}/doctors): قائمة الأطباء والأخصائيين المتاحين وأسعار الجلسات`,
    `- [المدونة](${base}/blog): مقالات عن الصحة النفسية والأسرية`,
    `- [حجز جلسة](${base}/book): اختيار الطبيب والموعد وإتمام الحجز`,
    '',
  ]

  if (doctors.length > 0) {
    lines.push('## الأطباء والأخصائيون')
    for (const doctor of doctors) {
      const specialty = doctor.specializations.length > 0 ? ` — ${doctor.specializations.join('، ')}` : ''
      const price = doctor.price ? ` — ${doctor.price}` : ''
      lines.push(`- [${doctor.name}](${base}/doctors?doctor=${encodeURIComponent(doctor.slug || doctor.id)})${specialty}${price}`)
    }
    lines.push('')
  }

  if (posts.length > 0) {
    lines.push('## مقالات منشورة')
    for (const post of posts) {
      const excerpt = post.excerpt ? `: ${post.excerpt.replace(/\s+/g, ' ').trim()}` : ''
      lines.push(`- [${post.title}](${base}/blog/${post.slug})${excerpt}`)
    }
    lines.push('')
  }

  const contactLines = [
    contact.phone ? `- هاتف: ${contact.phone}` : null,
    contact.whatsapp ? `- واتساب: ${contact.whatsapp}` : null,
    contact.email ? `- بريد إلكتروني: ${contact.email}` : null,
  ].filter(Boolean) as string[]

  if (contactLines.length > 0) {
    lines.push('## التواصل', ...contactLines, '')
  }

  lines.push('## ملاحظات', '- الأسعار والمواعيد المتاحة تُحدَّث على الموقع، وتُعتمد القيمة الظاهرة في صفحة الحجز.')

  event.node.res.setHeader('Content-Type', 'text/plain; charset=utf-8')
  event.node.res.setHeader('Cache-Control', 'public, max-age=600')
  return `${lines.join('\n')}\n`
})
