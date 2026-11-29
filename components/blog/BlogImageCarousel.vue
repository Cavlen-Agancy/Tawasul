<script setup lang="ts">
import { ChevronLeft, ChevronRight } from 'lucide-vue-next'

export interface BlogCarouselImage {
  url: string
  alt?: string | null
}

const props = withDefaults(defineProps<{
  images: BlogCarouselImage[]
  title: string
  variant?: 'card' | 'detail'
  eager?: boolean
  imageTestId?: string
}>(), {
  variant: 'card',
  eager: false,
  imageTestId: 'blog-carousel-image',
})

const index = ref(0)
const count = computed(() => props.images.length)
const safeIndex = computed(() => Math.min(index.value, Math.max(0, count.value - 1)))
const current = computed(() => props.images[safeIndex.value] ?? null)
const isDetail = computed(() => props.variant === 'detail')

watch(count, (value) => {
  if (value > 0 && index.value > value - 1) index.value = value - 1
})

function altFor(image: BlogCarouselImage, position: number): string {
  return image.alt?.trim() || `${props.title} — ${position + 1} من ${count.value}`
}

function go(step: number) {
  if (count.value < 2) return
  index.value = (safeIndex.value + step + count.value) % count.value
}

function goTo(position: number) {
  if (position >= 0 && position < count.value) index.value = position
}

function onKeydown(event: KeyboardEvent) {
  if (count.value < 2) return
  // RTL reading direction: ArrowLeft advances, ArrowRight goes back.
  if (event.key === 'ArrowLeft') { event.preventDefault(); go(1) }
  else if (event.key === 'ArrowRight') { event.preventDefault(); go(-1) }
  else if (event.key === 'Home') { event.preventDefault(); goTo(0) }
  else if (event.key === 'End') { event.preventDefault(); goTo(count.value - 1) }
}
</script>

<template>
  <div
    v-if="current"
    class="group/carousel relative overflow-hidden bg-muted"
    :class="isDetail ? 'rounded-3xl border border-border shadow-soft' : 'size-full'"
    role="region"
    aria-roledescription="carousel"
    :aria-label="`صور مقال ${title}`"
    tabindex="0"
    data-testid="blog-carousel"
    @keydown="onKeydown"
  >
    <div
      class="relative"
      :class="isDetail ? 'aspect-[16/9] max-h-[520px] w-full' : 'absolute inset-0'"
      aria-live="polite"
    >
      <img
        :key="current.url"
        :src="current.url"
        :alt="altFor(current, safeIndex)"
        width="1200"
        height="675"
        class="size-full object-cover"
        :loading="eager ? 'eager' : 'lazy'"
        :fetchpriority="eager ? 'high' : 'auto'"
        :data-testid="imageTestId"
      >

      <template v-if="count > 1">
        <div class="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/55 to-transparent" aria-hidden="true" />

        <div class="absolute inset-x-0 bottom-0 z-10 flex items-center justify-between gap-2 p-3">
          <span
            dir="ltr"
            class="rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-white backdrop-blur-sm"
            data-testid="blog-carousel-position"
            :aria-label="`الصورة ${safeIndex + 1} من ${count}`"
          >
            {{ safeIndex + 1 }} / {{ count }}
          </span>
          <div class="flex items-center gap-2">
            <button
              type="button"
              class="inline-flex size-11 items-center justify-center rounded-full border border-white/25 bg-black/55 text-white backdrop-blur-sm transition hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              aria-label="الصورة السابقة"
              data-testid="blog-carousel-prev"
              @click.stop="go(-1)"
            >
              <ChevronRight class="size-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              class="inline-flex size-11 items-center justify-center rounded-full border border-white/25 bg-black/55 text-white backdrop-blur-sm transition hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              aria-label="الصورة التالية"
              data-testid="blog-carousel-next"
              @click.stop="go(1)"
            >
              <ChevronLeft class="size-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </template>
    </div>

    <div v-if="isDetail && count > 1" class="relative z-10 flex gap-2 overflow-x-auto border-t border-border bg-card p-3">
      <button
        v-for="(image, position) in images"
        :key="image.url"
        type="button"
        class="relative h-16 w-24 shrink-0 overflow-hidden rounded-lg border-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        :class="position === safeIndex ? 'border-primary' : 'border-transparent opacity-70 hover:opacity-100'"
        :aria-label="`عرض الصورة ${position + 1} من ${count}`"
        :aria-current="position === safeIndex ? 'true' : undefined"
        :data-testid="`blog-carousel-thumb-${position}`"
        @click="goTo(position)"
      >
        <img :src="image.url" alt="" width="96" height="64" class="size-full object-cover" loading="lazy">
      </button>
    </div>
  </div>
</template>
