<script setup lang="ts">
import { AlertCircle, RefreshCw, Stethoscope } from 'lucide-vue-next'
import { siteConfig } from '~/lib/site'
import { configuredPriceLabel } from '~/lib/doctor-pricing'
import { breadcrumbJsonLd, doctorsItemListJsonLd } from '~/lib/structured-data'
import { safeJsonLd } from '~/lib/blog-seo'
import type { PublicDoctor } from '~/modules/booking/composables/types'

definePageMeta({ layout: 'default' })

const config = useRuntimeConfig()
const baseUrl = computed(() => String(config.public.appUrl || '').replace(/\/$/, ''))
const canonical = computed(() => `${baseUrl.value}/doctors`)

const { locale: siteLocale } = useLocale()

// Fetched during SSR so the directory is in the HTML for crawlers, and the
// page no longer shows a loading skeleton before the first paint.
const { data, status, error: fetchError, refresh } = await useAsyncData(
  'doctors-directory',
  () => $fetch<{ doctors: PublicDoctor[] }>('/api/public/doctors/directory'),
  { default: () => ({ doctors: [] as PublicDoctor[] }) },
)

const doctors = computed(() => data.value?.doctors ?? [])
const loading = computed(() => status.value === 'pending')
const error = computed(() => (fetchError.value ? 'تعذّر تحميل قائمة الأطباء. يرجى المحاولة مرة أخرى.' : null))

function priceLabel(doctor: PublicDoctor): string {
  // The listed price is the flat per-session price.
  return configuredPriceLabel(doctor.effectivePriceCents, doctor.currency) ?? 'السعر غير محدد'
}

const directoryStructuredData = computed(() => doctorsItemListJsonLd(
  doctors.value.map((doctor) => ({
    id: doctor.id,
    slug: doctor.slug,
    name: doctor.name,
    photo: doctor.photo,
    specializations: doctor.specializations,
    bio: doctor.bio,
    priceLabel: configuredPriceLabel(doctor.effectivePriceCents, doctor.currency),
  })),
  baseUrl.value,
  'أطباء أكاديمية تواصل',
))

useHead(() => ({
  title: 'الأطباء والأخصائيون — أكاديمية تواصل',
  meta: [
    { name: 'description', content: 'قائمة أطباء وأخصائيي أكاديمية تواصل: استشارات نفسية وأسرية وتربوية وتخاطب، أونلاين وحضوريًا، مع سعر الجلسة لكل طبيب.' },
    { property: 'og:type', content: 'website' },
    { property: 'og:site_name', content: siteConfig.brand.nameAr },
    { property: 'og:url', content: canonical.value },
    { property: 'og:title', content: 'الأطباء والأخصائيون — أكاديمية تواصل' },
    { property: 'og:description', content: 'تعرّف على أطباء وأخصائيي أكاديمية تواصل واحجز جلستك أونلاين أو حضوريًا.' },
    { property: 'og:image', content: `${baseUrl.value}/img/hero.webp` },
    { property: 'og:locale', content: siteLocale.value === 'ar' ? 'ar_EG' : 'en_US' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ],
  link: [{ rel: 'canonical', href: canonical.value }],
  script: [
    {
      type: 'application/ld+json',
      innerHTML: safeJsonLd(breadcrumbJsonLd([
        { name: 'الرئيسية', path: '/' },
        { name: 'الأطباء', path: '/doctors' },
      ], baseUrl.value)),
    },
    ...(directoryStructuredData.value
      ? [{ type: 'application/ld+json', innerHTML: safeJsonLd(directoryStructuredData.value) }]
      : []),
  ],
}))
</script>

<template>
  <div class="mx-auto w-full max-w-6xl px-4 py-12">
    <header class="mb-8 text-center">
      <h1 class="text-2xl font-bold text-foreground sm:text-3xl">أطباؤنا</h1>
      <p class="mt-2 text-sm text-muted-foreground">اختر المتخصص المناسب ثم أكمل الحجز في خطوات بسيطة.</p>
    </header>

    <div v-if="loading" class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" data-testid="doctors-loading">
      <div v-for="i in 6" :key="i" class="h-40 animate-pulse rounded-2xl border border-border bg-muted/30" />
    </div>

    <div v-else-if="error" class="rounded-2xl border border-destructive/30 bg-destructive/5 p-8 text-center" role="alert" data-testid="doctors-error">
      <AlertCircle class="mx-auto size-6 text-destructive" aria-hidden="true" />
      <p class="mt-2 text-sm text-foreground">{{ error }}</p>
      <Button class="mt-4 gap-2" variant="outline" data-testid="doctors-retry" @click="refresh()">
        <RefreshCw class="size-4" aria-hidden="true" />
        إعادة المحاولة
      </Button>
    </div>

    <div v-else-if="doctors.length === 0" class="rounded-2xl border border-dashed border-border p-10 text-center" data-testid="doctors-empty">
      <Stethoscope class="mx-auto size-7 text-muted-foreground" aria-hidden="true" />
      <p class="mt-3 text-sm font-medium text-foreground">لا يوجد أطباء متاحون حالياً</p>
      <p class="mt-1 text-xs text-muted-foreground">يرجى المحاولة لاحقاً.</p>
    </div>

    <div v-else class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="doctor-directory-grid">
      <article
        v-for="doctor in doctors"
        :key="doctor.id"
        class="flex flex-col rounded-2xl border border-border bg-card p-5 shadow-soft transition hover:border-primary/50"
        :data-testid="`directory-doctor-${doctor.id}`"
      >
        <div class="flex items-center gap-3">
          <img
            v-if="doctor.photo"
            :src="doctor.photo"
            :alt="doctor.name"
            class="size-24 rounded-full object-cover"
            width="96"
            height="96"
            loading="lazy"
            decoding="async"
          >
          <span v-else class="flex size-24 items-center justify-center rounded-full bg-primary/10 text-2xl font-bold text-primary">
            {{ doctor.name.slice(0, 1) }}
          </span>
          <div class="min-w-0">
            <h2 class="truncate text-sm font-semibold text-foreground">{{ doctor.name }}</h2>
            <p class="truncate text-xs text-muted-foreground">
              {{ doctor.specializations?.join(' · ') || 'أخصائي صحة نفسية' }}
            </p>
          </div>
        </div>
        <p v-if="doctor.bio" class="mt-3 line-clamp-3 text-xs leading-relaxed text-muted-foreground">{{ doctor.bio }}</p>
        <div class="mt-3 flex flex-wrap gap-2 text-xs">
          <span class="rounded-full bg-primary/10 px-2.5 py-1 font-medium text-primary" :data-testid="`directory-price-${doctor.id}`">{{ priceLabel(doctor) }}</span>
        </div>
        <NuxtLink
          class="mt-4 rounded-xl bg-primary px-4 py-2 text-center text-xs font-semibold text-primary-foreground transition hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          :to="`${siteConfig.booking.basePath}?doctorId=${encodeURIComponent(doctor.id)}`"
          :data-testid="`directory-book-${doctor.id}`"
        >
          احجز موعداً
        </NuxtLink>
      </article>
    </div>
  </div>
</template>
