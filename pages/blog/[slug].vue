<script setup lang="ts">
import { setResponseStatus } from 'h3'
import { AlertCircle, ArrowRight, BookOpen, CalendarDays, Clock, List } from 'lucide-vue-next'
import { parseBlogBody } from '~/lib/blog-content'
import { absoluteUrl, blogArticleJsonLd, safeJsonLd } from '~/lib/blog-seo'

definePageMeta({ layout: 'default' })

interface BlogArticle {
  id: string
  slug: string
  title: string
  excerpt: string
  body: string
  author: string
  category: string | null
  coverImage: string | null
  images: Array<{ url: string; alt: string | null }>
  publishedAt: string | null
  updatedAt: string | null
  readingMinutes: number
}

const route = useRoute()
const config = useRuntimeConfig()
const baseUrl = computed(() => String(config.public.appUrl || 'http://localhost:3000'))
const slug = computed(() => String(route.params.slug ?? ''))

const { data, pending, error, refresh } = await useAsyncData(`blog-article-${slug.value}`, () =>
  $fetch<BlogArticle>(`/api/public/blog/${encodeURIComponent(slug.value)}`),
)
const article = computed(() => data.value ?? null)
const blocks = computed(() => (article.value ? parseBlogBody(article.value.body) : []))
const headings = computed(() => blocks.value
  .map((block, index) => ({ ...block, index }))
  .filter((block) => block.type === 'heading'))
const canonical = computed(() => absoluteUrl(baseUrl.value, `/blog/${slug.value}`))

useHead(() => {
  const a = article.value
  const title = a ? `${a.title} — أكاديمية تواصل` : 'مقال غير موجود — أكاديمية تواصل'
  const description = a?.excerpt ?? 'لم يتم العثور على المقال المطلوب.'
  const socialImage = a?.coverImage ?? a?.images[0]?.url ?? null
  return {
    title,
    meta: [
      { name: 'description', content: description },
      { property: 'og:type', content: 'article' },
      { property: 'og:title', content: a?.title ?? title },
      { property: 'og:description', content: description },
      { property: 'og:url', content: canonical.value },
      ...(socialImage ? [{ property: 'og:image', content: absoluteUrl(baseUrl.value, socialImage) }] : []),
    ],
    link: [{ rel: 'canonical', href: canonical.value }],
    script: a ? [{
      type: 'application/ld+json',
      innerHTML: safeJsonLd(blogArticleJsonLd(a, baseUrl.value)),
    }] : [],
    htmlAttrs: { dir: 'rtl', lang: 'ar' },
  }
})

if (error.value && import.meta.server) {
  const event = useRequestEvent()
  if (event) setResponseStatus(event, 404)
}
</script>

<template>
  <div class="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 lg:px-8 lg:py-12">
    <NuxtLink
      to="/blog"
      class="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-2 text-xs font-bold text-foreground transition hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      data-testid="blog-back"
    >
      <ArrowRight class="size-4" aria-hidden="true" />
      العودة إلى المقالات
    </NuxtLink>

    <div v-if="pending" class="mt-8 space-y-5" aria-busy="true" data-testid="article-loading">
      <div class="h-10 w-2/3 animate-pulse rounded-xl bg-muted/40" />
      <div class="h-5 w-1/2 animate-pulse rounded-lg bg-muted/30" />
      <div class="h-72 animate-pulse rounded-3xl bg-muted/30" />
      <div class="h-64 animate-pulse rounded-2xl bg-muted/20" />
    </div>

    <div v-else-if="error || !article" class="mt-10 rounded-3xl border border-destructive/30 bg-destructive/5 p-12 text-center" role="alert" data-testid="article-not-found">
      <AlertCircle class="mx-auto size-8 text-destructive" aria-hidden="true" />
      <h1 class="mt-3 text-xl font-bold text-foreground">المقال غير موجود</h1>
      <p class="mt-2 text-sm text-muted-foreground">ربما تم حذف المقال أو أنه غير منشور.</p>
      <Button class="mt-5 rounded-full" data-testid="article-retry" @click="refresh">إعادة المحاولة</Button>
    </div>

    <article v-else :data-testid="`article-${article.slug}`">
      <header class="mx-auto max-w-4xl text-center">
        <div class="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary">
          <BookOpen class="size-3.5" aria-hidden="true" />
          {{ article.category || 'مدونة تواصل' }}
        </div>
        <h1 class="mt-5 text-3xl font-extrabold leading-[1.25] tracking-tight text-foreground sm:text-4xl lg:text-5xl" data-testid="article-title">
          {{ article.title }}
        </h1>
        <p class="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg" data-testid="article-excerpt">
          {{ article.excerpt }}
        </p>
        <div class="mt-6 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-xs text-muted-foreground sm:text-sm">
          <span class="font-semibold text-foreground" data-testid="article-author">{{ article.author }}</span>
          <span v-if="article.publishedAt" class="inline-flex items-center gap-1.5" data-testid="article-date">
            <CalendarDays class="size-4" aria-hidden="true" />
            {{ new Date(article.publishedAt).toLocaleDateString('ar-EG') }}
          </span>
          <span class="inline-flex items-center gap-1.5">
            <Clock class="size-4" aria-hidden="true" />
            {{ article.readingMinutes }} دقيقة قراءة
          </span>
        </div>
      </header>

      <div v-if="article.images.length" class="mx-auto mt-10 max-w-5xl" data-testid="article-cover-carousel">
        <BlogImageCarousel
          :images="article.images"
          :title="article.title"
          variant="detail"
          eager
          image-test-id="article-cover"
        />
      </div>
      <div
        v-else
        class="mx-auto mt-10 flex max-w-3xl flex-col items-center justify-center rounded-3xl border border-dashed border-border bg-gradient-to-br from-primary/8 via-card to-card p-10 text-center"
        data-testid="article-cover-fallback"
      >
        <BookOpen class="size-10 text-primary/70" aria-hidden="true" />
        <p class="mt-3 text-sm font-semibold text-foreground">مقال من مدونة أكاديمية تواصل</p>
        <p class="mt-1 text-xs text-muted-foreground">لا تحتوي هذه المقالة على صور مرفقة.</p>
      </div>

      <div class="mt-12 grid gap-10 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-12">
        <nav v-if="headings.length" class="hidden lg:block" aria-label="جدول المحتويات" data-testid="article-toc">
          <div class="sticky top-8 rounded-2xl border border-border bg-muted/20 p-4">
            <p class="flex items-center gap-2 text-xs font-bold text-foreground">
              <List class="size-4 text-primary" aria-hidden="true" />
              في هذا المقال
            </p>
            <ul class="mt-3 space-y-2">
              <li v-for="heading in headings" :key="heading.index">
                <a
                  :href="`#blog-section-${heading.index}`"
                  class="block rounded-lg px-2 py-1.5 text-xs leading-relaxed text-muted-foreground transition hover:bg-primary/10 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  {{ heading.text }}
                </a>
              </li>
            </ul>
          </div>
        </nav>

        <div class="mx-auto w-full max-w-prose text-[17px] leading-[1.9] text-foreground/90" data-testid="article-body">
          <template v-for="(block, index) in blocks" :key="index">
            <h2
              v-if="block.type === 'heading'"
              :id="`blog-section-${index}`"
              class="mb-4 mt-12 scroll-mt-24 text-xl font-extrabold leading-snug text-foreground sm:text-2xl"
            >
              {{ block.text }}
            </h2>
            <p v-else-if="block.type === 'paragraph'" class="mb-6">{{ block.text }}</p>
            <ul v-else class="mb-6 list-disc space-y-2 pe-6 marker:text-primary">
              <li v-for="(item, i) in block.items" :key="i">{{ item }}</li>
            </ul>
          </template>
        </div>
      </div>
    </article>
  </div>
</template>
