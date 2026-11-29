<script setup lang="ts">
import { AlertCircle, RefreshCw, Stethoscope } from 'lucide-vue-next'
import { siteConfig } from '~/lib/site'
import { configuredPriceLabel } from '~/lib/doctor-pricing'
import type { PublicDoctor } from '~/modules/booking/composables/types'

definePageMeta({ layout: 'default' })

useHead({
  title: 'الأطباء — أكاديمية تواصل',
  meta: [{ name: 'description', content: 'تصفح الأطباء المتاحين للحجز في أكاديمية تواصل.' }],
})

const doctors = ref<PublicDoctor[]>([])
const loading = ref(true)
const error = ref<string | null>(null)

async function load() {
  loading.value = true
  error.value = null
  try {
    const data = await $fetch<{ doctors: PublicDoctor[] }>('/api/public/doctors/directory')
    doctors.value = data.doctors ?? []
  } catch {
    error.value = 'تعذّر تحميل قائمة الأطباء. يرجى المحاولة مرة أخرى.'
    doctors.value = []
  } finally {
    loading.value = false
  }
}

function priceLabel(doctor: PublicDoctor): string {
  const label = configuredPriceLabel(doctor.effectivePriceCents, doctor.currency)
  return label ? `${label} / ساعة` : 'السعر غير محدد'
}

function durationLabel(doctor: PublicDoctor): string {
  return doctor.sessionDuration ? `${doctor.sessionDuration} دقيقة` : 'مدة الجلسة عند الحجز'
}

onMounted(load)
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
      <Button class="mt-4 gap-2" variant="outline" data-testid="doctors-retry" @click="load">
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
            class="size-14 rounded-full object-cover"
            loading="lazy"
          >
          <span v-else class="flex size-14 items-center justify-center rounded-full bg-primary/10 text-lg font-bold text-primary">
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
          <span class="rounded-full bg-muted px-2.5 py-1 text-muted-foreground" :data-testid="`directory-duration-${doctor.id}`">{{ durationLabel(doctor) }}</span>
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
