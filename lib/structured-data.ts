// Structured data (schema.org / JSON-LD) for public pages.
// Builders return plain objects; render them with safeJsonLd() from lib/blog-seo.

import { absoluteUrl } from './blog-seo'

export interface OrganizationInfo {
  nameAr: string
  nameEn: string
  baseUrl: string
  logoPath: string
  email?: string | null
  phone?: string | null
  addressAr?: string
  sameAs?: string[]
}

/** The clinic itself — emitted once per page from the default layout. */
export function organizationJsonLd(info: OrganizationInfo) {
  const url = info.baseUrl.replace(/\/$/, '')
  const address = info.addressAr?.trim()
  return {
    '@context': 'https://schema.org',
    '@type': 'MedicalBusiness',
    '@id': `${url}/#organization`,
    name: info.nameAr,
    alternateName: info.nameEn,
    url: `${url}/`,
    logo: absoluteUrl(url, info.logoPath),
    image: absoluteUrl(url, '/img/hero.webp'),
    description: 'أكاديمية تواصل — استشارات نفسية وتربوية وأسرية وتخاطب، أونلاين وحضوريًا بسرية تامة.',
    medicalSpecialty: ['Psychiatric', 'Psychological', 'SpeechPathology'],
    areaServed: { '@type': 'Country', name: 'EG' },
    availableLanguage: ['ar', 'en'],
    ...(info.phone ? { telephone: info.phone } : {}),
    ...(info.email ? { email: info.email } : {}),
    ...(address
      ? { address: { '@type': 'PostalAddress', addressLocality: address, addressCountry: 'EG' } }
      : {}),
    ...(info.sameAs?.length ? { sameAs: info.sameAs } : {}),
  }
}

/** The site itself, so search engines tie pages to the brand name. */
export function websiteJsonLd(baseUrl: string, nameAr: string) {
  const url = baseUrl.replace(/\/$/, '')
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${url}/#website`,
    name: nameAr,
    url: `${url}/`,
    inLanguage: 'ar',
    publisher: { '@id': `${url}/#organization` },
  }
}

export function faqJsonLd(items: Array<{ question: string; answer: string }>) {
  if (items.length === 0) return null
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map((item) => ({
      '@type': 'Question',
      name: item.question,
      acceptedAnswer: { '@type': 'Answer', text: item.answer },
    })),
  }
}

export interface DoctorListing {
  id: string
  slug?: string | null
  name: string
  photo?: string | null
  specializations?: string[] | null
  bio?: string | null
  priceLabel?: string | null
}

/** The doctor directory as a crawlable list of physicians. */
export function doctorsItemListJsonLd(doctors: DoctorListing[], baseUrl: string, nameAr: string) {
  if (doctors.length === 0) return null
  const url = baseUrl.replace(/\/$/, '')
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: nameAr,
    numberOfItems: doctors.length,
    itemListElement: doctors.map((doctor, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      item: {
        '@type': 'Physician',
        name: doctor.name,
        url: absoluteUrl(url, `/doctors?doctor=${encodeURIComponent(doctor.slug || doctor.id)}`),
        ...(doctor.photo ? { image: absoluteUrl(url, doctor.photo) } : {}),
        ...(doctor.bio ? { description: doctor.bio } : {}),
        ...(doctor.specializations?.length ? { medicalSpecialty: doctor.specializations } : {}),
        ...(doctor.priceLabel
          ? {
              makesOffer: {
                '@type': 'Offer',
                name: doctor.priceLabel,
                priceCurrency: 'EGP',
                availability: 'https://schema.org/InStock',
              },
            }
          : {}),
      },
    })),
  }
}

export function breadcrumbJsonLd(trail: Array<{ name: string; path: string }>, baseUrl: string) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: trail.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: absoluteUrl(baseUrl, item.path),
    })),
  }
}
