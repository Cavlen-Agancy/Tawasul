<script setup lang="ts">
import { AlertCircle, ArrowLeft, BookOpen, CalendarDays, ChevronLeft, ChevronRight, Clock, RefreshCw } from 'lucide-vue-next'
import { absoluteUrl, safeJsonLd } from '~/lib/blog-seo'
import { breadcrumbJsonLd } from '~/lib/structured-data'
import { paginationWindow } from '~/lib/pagination'

definePageMeta({ layout: 'default' })

interface BlogImage {
  url: string
  alt: string | null
}

interface BlogListItem {
  id: string
  slug: string
  title: string
  excerpt: string
  author: string
  category: string | null
  coverImage: string | null
  images: BlogImage[]
  publishedAt: string | null
  readingMinutes: number
}

interface BlogListResponse {
  articles: BlogListItem[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

const route = useRoute()
const router = useRouter()
const config = useRuntimeConfig()
const baseUrl = computed(() => String(config.public.appUrl || 'http://localhost:3000'))
const requestedPage = computed(() => {
  const value = Number.parseInt(String(route.query.page ?? '1'), 10)
  return Number.isFinite(value) && value > 0 ? value : 1
})

const { data, pending, error, refresh } = await useAsyncData('public-blog-list', () =>
  $fetch<BlogListResponse>('/api/public/blog', {
    query: { page: requestedPage.value, pageSize: 9 },
  }), {
  watch: [requestedPage],
})

const articles = computed(() => data.value?.articles ?? [])
const total = computed(() => data.value?.total ?? 0)
const page = computed(() => data.value?.page ?? requestedPage.value)
const totalPages = computed(() => data.value?.totalPages ?? 1)
const pages = computed(() => paginationWindow(page.value, totalPages.value))

watch(data, (value) => {
  if (!import.meta.client || !value) return
  if (value.page !== requestedPage.value) {
    void router.replace({
      path: '/blog',
      query: value.page > 1 ? { page: String(value.page) } : {},
    })
  }
})

function pageLink(target: number) {
  return target > 1 ? { path: '/blog', query: { page: String(target) } } : { path: '/blog' }
}

const canonical = computed(() => absoluteUrl(
  baseUrl.value,
  page.value > 1 ? `/blog?page=${page.value}` : '/blog',
))

useHead(() => ({
  title: page.value > 1
    ? `مدونة أكاديمية تواصل — الصفحة ${page.value}`
    : 'مدونة أكاديمية تواصل — مقالات ونصائح',
  meta: [
    { name: 'description', content: 'مقالات أكاديمية تواصل حول الصحة النفسية والعلاج الأسري والاستشارات، يكتبها فريق الأكاديمية.' },
    { property: 'og:title', content: page.value > 1 ? `مدونة أكاديمية تواصل — الصفحة ${page.value}` : 'مدونة أكاديمية تواصل' },
    { property: 'og:description', content: 'مقالات وقراءات مختارة من فريق أكاديمية تواصل.' },
    { property: 'og:type', content: 'website' },
    { property: 'og:url', content: canonical.value },
    { property: 'og:image', content: `${String(baseUrl.value).replace(/\/$/, '')}/img/hero.webp` },
    { name: 'twitter:card', content: 'summary_large_image' },
  ],
  link: [{ rel: 'canonical', href: canonical.value }],
  script: [{
    type: 'application/ld+json',
    innerHTML: safeJsonLd(breadcrumbJsonLd([
      { name: 'الرئيسية', path: '/' },
      { name: 'المدونة', path: '/blog' },
    ], baseUrl.value)),
  }],
  htmlAttrs: { dir: 'rtl', lang: 'ar' },
}))
</script>

<template>
  <div class="mx-auto w-full max-w-6xl px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
    <header class="relative overflow-hidden rounded-3xl border border-border bg-gradient-to-br from-primary/12 via-card to-card p-6 shadow-soft sm:p-9 lg:p-12">
      <div class="pointer-events-none absolute -left-16 -top-20 size-64 rounded-full bg-primary/10 blur-3xl" aria-hidden="true" />
      <div class="relative max-w-3xl">
        <div class="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary">
          <BookOpen class="size-3.5" aria-hidden="true" />
          مدونة أكاديمية تواصل
        </div>
        <h1 class="mt-5 text-3xl font-extrabold leading-tight tracking-tight text-foreground sm:text-4xl lg:text-[2.9rem]">
          قراءات تساعدك على فهم نفسك ومن حولك
        </h1>
        <p class="mt-4 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
          مقالات يكتبها ويستعرضها فريق الأكاديمية حول الصحة النفسية، العلاج الأسري، والاستشارات. تصفح المقالات واختر ما يناسبك.
        </p>
        <p v-if="total > 0" class="mt-5 inline-flex items-center gap-2 rounded-full bg-background/70 px-3 py-1.5 text-xs font-semibold text-muted-foreground">
          <span class="size-1.5 rounded-full bg-primary" aria-hidden="true" />
          {{ total }} مقال منشور
        </p>
      </div>
    </header>

    <div v-if="pending" class="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" data-testid="blog-loading">
      <div v-for="i in 9" :key="i" class="h-80 animate-pulse rounded-2xl border border-border bg-muted/30" />
    </div>

    <div v-else-if="error" class="mt-10 rounded-3xl border border-destructive/30 bg-destructive/5 p-10 text-center" role="alert" data-testid="blog-error">
      <AlertCircle class="mx-auto size-7 text-destructive" aria-hidden="true" />
      <h2 class="mt-3 text-lg font-bold text-foreground">تعذّر تحميل المقالات</h2>
      <p class="mt-1 text-sm text-muted-foreground">يرجى التحقق من الاتصال ثم المحاولة مرة أخرى.</p>
      <Button class="mt-5 gap-2" variant="outline" data-testid="blog-retry" @click="refresh">
        <RefreshCw class="size-4" aria-hidden="true" />
        إعادة المحاولة
      </Button>
    </div>

    <div v-else-if="articles.length === 0" class="mt-10 rounded-3xl border border-dashed border-border bg-muted/20 p-12 text-center" data-testid="blog-empty">
      <BookOpen class="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
      <h2 class="mt-3 text-lg font-bold text-foreground">لا توجد مقالات منشورة بعد</h2>
      <p class="mt-1 text-sm text-muted-foreground">نعمل على إعداد مقالات جديدة. عد إلينا قريباً.</p>
    </div>

    <template v-else>
      <div class="mt-10 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 class="text-lg font-bold text-foreground sm:text-xl">أحدث المقالات</h2>
          <p class="mt-1 text-xs text-muted-foreground">صفحة {{ page }} من {{ totalPages }}</p>
        </div>
        <p class="text-xs font-semibold text-muted-foreground">{{ articles.length }} مقال في هذه الصفحة</p>
      </div>

      <div class="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3" data-testid="blog-grid">
        <article
          v-for="article in articles"
          :key="article.id"
          class="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-soft transition hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-medium"
          :data-testid="`blog-card-${article.slug}`"
        >
          <div class="relative aspect-[16/10] overflow-hidden bg-muted">
            <BlogImageCarousel
              v-if="article.images.length"
              :images="article.images"
              :title="article.title"
              variant="card"
            />
            <div v-else class="absolute inset-0 flex items-center justify-center bg-primary/5 text-primary">
              <BookOpen class="size-9" aria-hidden="true" />
            </div>
          </div>

          <div class="flex flex-1 flex-col p-5">
            <p v-if="article.category" class="text-[11px] font-bold text-primary">{{ article.category }}</p>
            <h3 class="mt-2 text-base font-bold leading-snug text-foreground sm:text-lg">
              <NuxtLink :to="`/blog/${article.slug}`" class="transition group-hover:text-primary" :data-testid="`blog-link-${article.slug}`">
                {{ article.title }}
              </NuxtLink>
            </h3>
            <p class="mt-2 line-clamp-3 text-sm leading-relaxed text-muted-foreground">{{ article.excerpt }}</p>
            <div class="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border/70 pt-3 text-[11px] text-muted-foreground">
              <span>{{ article.author }}</span>
              <span v-if="article.publishedAt" class="inline-flex items-center gap-1">
                <CalendarDays class="size-3" aria-hidden="true" />
                {{ new Date(article.publishedAt).toLocaleDateString('ar-EG') }}
              </span>
              <span class="inline-flex items-center gap-1">
                <Clock class="size-3" aria-hidden="true" />
                {{ article.readingMinutes }} دقيقة
              </span>
              <span v-if="article.images.length > 1" class="inline-flex items-center gap-1 text-primary">
                {{ article.images.length }} صور
              </span>
            </div>
            <NuxtLink
              :to="`/blog/${article.slug}`"
              class="mt-4 inline-flex w-fit items-center gap-1.5 rounded-lg text-xs font-bold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              :data-testid="`blog-read-${article.slug}`"
            >
              اقرأ المقال
              <ArrowLeft class="size-3.5" aria-hidden="true" />
            </NuxtLink>
          </div>
        </article>
      </div>

      <nav v-if="totalPages > 1" class="mt-10 flex flex-wrap items-center justify-center gap-2" aria-label="التنقل بين صفحات المقالات" data-testid="blog-pagination">
        <NuxtLink
          v-if="page > 1"
          :to="pageLink(page - 1)"
          class="inline-flex min-h-11 items-center gap-1 rounded-full border border-border bg-card px-4 text-xs font-bold text-foreground transition hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          data-testid="blog-pagination-prev"
        >
          <ChevronRight class="size-4" aria-hidden="true" />
          السابق
        </NuxtLink>
        <span
          v-else
          class="inline-flex min-h-11 cursor-not-allowed items-center gap-1 rounded-full border border-border/60 bg-muted/40 px-4 text-xs font-bold text-muted-foreground/60"
          aria-disabled="true"
        >
          <ChevronRight class="size-4" aria-hidden="true" />
          السابق
        </span>

        <template v-for="(entry, index) in pages" :key="`${entry}-${index}`">
          <span v-if="entry === 'ellipsis'" class="px-1 text-sm text-muted-foreground" aria-hidden="true">…</span>
          <NuxtLink
            v-else
            :to="pageLink(entry)"
            class="inline-flex size-11 items-center justify-center rounded-full border text-xs font-bold tabular-nums transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            :class="entry === page
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-border bg-card text-foreground hover:border-primary hover:text-primary'"
            :aria-current="entry === page ? 'page' : undefined"
            :aria-label="`الصفحة ${entry}`"
            :data-testid="`blog-page-${entry}`"
          >
            {{ entry }}
          </NuxtLink>
        </template>

        <NuxtLink
          v-if="page < totalPages"
          :to="pageLink(page + 1)"
          class="inline-flex min-h-11 items-center gap-1 rounded-full border border-border bg-card px-4 text-xs font-bold text-foreground transition hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          data-testid="blog-pagination-next"
        >
          التالي
          <ChevronLeft class="size-4" aria-hidden="true" />
        </NuxtLink>
        <span
          v-else
          class="inline-flex min-h-11 cursor-not-allowed items-center gap-1 rounded-full border border-border/60 bg-muted/40 px-4 text-xs font-bold text-muted-foreground/60"
          aria-disabled="true"
        >
          التالي
          <ChevronLeft class="size-4" aria-hidden="true" />
        </span>
      </nav>
    </template>
  </div>
</template>
