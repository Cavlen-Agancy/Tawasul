<script setup lang="ts">
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Image as ImageIcon,
  Loader2,
  Plus,
  RefreshCw,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-vue-next'
import type { AdminBlogPost, BlogStagingState, StagedBlogImage } from '~/modules/admin/composables/types'
import { cleanAdminMessage } from '~/lib/admin-error'

type Step = 1 | 2 | 3 | 4
type QueueState = 'queued' | 'uploading' | 'success' | 'error' | 'cancelled'

interface QueueItem {
  key: string
  file: File
  previewUrl: string
  progress: number
  state: QueueState
  error: string | null
  controller: AbortController | null
  replaceId?: string
}

const steps: Array<{ number: Step; name: string }> = [
  { number: 1, name: 'Article Content' },
  { number: 2, name: 'Author' },
  { number: 3, name: 'Media' },
  { number: 4, name: 'Review & Create' },
]

const route = useRoute()
const router = useRouter()
const { user } = useAuth()
const { toast } = useToast()
const {
  fetchBlogStaging,
  uploadStagedBlogImageWithProgress,
  patchStagedBlogImage,
  deleteStagedBlogImage,
  reorderStagedBlogImages,
  discardBlogStaging,
  createBlogPostFromStaging,
  error: dashboardError,
} = useAdminDashboard()

function parseStep(value: unknown): Step {
  const parsed = Number.parseInt(String(value ?? '1'), 10)
  return parsed >= 1 && parsed <= 4 ? (parsed as Step) : 1
}

const step = ref<Step>(parseStep(route.query.step))
const furthest = ref<Step>(step.value)
const form = reactive({
  title: '',
  excerpt: '',
  body: '',
  author: user.value?.name ?? '',
  status: 'DRAFT' as 'DRAFT' | 'PUBLISHED',
})
const errors = reactive<Record<string, string>>({})
const stepError = ref<string | null>(null)

const staging = ref<BlogStagingState>({ images: [], coverId: null })
const mediaLoading = ref(false)
const mediaError = ref<string | null>(null)
const queue = ref<QueueItem[]>([])
const processing = ref(false)
const altDrafts = reactive<Record<string, string>>({})
const savingImageId = ref<string | null>(null)
const removingImageId = ref<string | null>(null)
const removeDialogOpen = ref(false)
const discardDialogOpen = ref(false)

const replaceInput = ref<HTMLInputElement | null>(null)
const replaceTarget = ref<StagedBlogImage | null>(null)

const submitting = ref(false)
const created = ref(false)
const finalError = ref<string | null>(null)
const confirmOpen = ref(false)

const images = computed(() => [...staging.value.images].sort((a, b) => a.position - b.position))
const coverImage = computed(() => images.value.find((image) => image.id === staging.value.coverId) ?? null)
const uploading = computed(() => queue.value.some((item) => item.state === 'queued' || item.state === 'uploading'))
const busy = computed(() => processing.value || submitting.value || Boolean(savingImageId.value))
const dirty = computed(() =>
  Boolean(form.title || form.excerpt || form.body || form.author) ||
  images.value.length > 0 ||
  queue.value.length > 0,
)
const currentStepName = computed(() => steps.find((entry) => entry.number === step.value)?.name ?? '')

watch(() => route.query.step, (value) => {
  const next = parseStep(value)
  if (next !== step.value) step.value = next
})

function syncAltDrafts(state: BlogStagingState) {
  for (const image of state.images) {
    if (altDrafts[image.id] === undefined) altDrafts[image.id] = image.alt ?? ''
  }
}

function applyStaging(state: BlogStagingState) {
  staging.value = state
  syncAltDrafts(state)
}

function setStep(target: Step) {
  if (target < 1 || target > 4 || target > furthest.value) return
  step.value = target
  void router.replace({
    path: '/admin/blog/new',
    query: target === 1 ? {} : { step: String(target) },
  })
}

function clearErrors() {
  for (const key of Object.keys(errors)) delete errors[key]
}

function validateStep(target: Step): boolean {
  clearErrors()
  if (target >= 1) {
    if (form.title.trim().length < 3) errors.title = 'Enter a title of at least 3 characters.'
    if (!form.excerpt.trim()) errors.excerpt = 'Enter a short excerpt for article previews.'
    if (!form.body.trim()) errors.body = 'Enter the article content.'
  }
  if (target >= 2 && form.author.trim().length < 2) {
    errors.author = 'Enter the author name shown on the article.'
  }
  if (target >= 3) {
    if (images.value.length === 0) errors.media = 'Add at least one image before creating the article.'
    else if (!coverImage.value) errors.media = 'Select one image as the cover.'
  }
  const firstKey = Object.keys(errors)[0]
  if (firstKey) {
    void nextTick(() => {
      document.querySelector<HTMLElement>(`[data-field="${firstKey}"]`)?.focus()
    })
  }
  return Object.keys(errors).length === 0
}

function next() {
  if (step.value === 4 || !validateStep(step.value)) return
  const target = (step.value + 1) as Step
  furthest.value = Math.max(furthest.value, target) as Step
  setStep(target)
}

function back() {
  if (step.value > 1) setStep((step.value - 1) as Step)
}

function addFiles(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (files.length === 0) return
  const stamp = Date.now()
  for (const [index, file] of files.entries()) {
    queue.value.push({
      key: `${stamp}-${index}-${file.name}`,
      file,
      previewUrl: URL.createObjectURL(file),
      progress: 0,
      state: 'queued',
      error: null,
      controller: null,
    })
  }
  void processQueue()
}

async function processQueue() {
  if (processing.value) return
  processing.value = true
  try {
    while (true) {
      const item = queue.value.find((entry) => entry.state === 'queued')
      if (!item) break
      item.state = 'uploading'
      item.error = null
      item.progress = 0
      item.controller = new AbortController()
      try {
        const state = await uploadStagedBlogImageWithProgress(
          item.file,
          item.replaceId,
          (percent) => { item.progress = percent },
          item.controller.signal,
        )
        item.state = 'success'
        item.progress = 100
        applyStaging(state)
        toast({ title: item.replaceId ? 'Staged image replaced' : 'Staged image uploaded', variant: 'success' })
        const key = item.key
        setTimeout(() => removeQueueItem(key), 1400)
      } catch (error) {
        const aborted = (error as Error).name === 'AbortError'
        item.state = aborted ? 'cancelled' : 'error'
        item.error = aborted
          ? 'Upload cancelled'
          : cleanAdminMessage((error as Error).message, 'Could not upload image')
        if (!aborted) toast({ title: item.error, variant: 'destructive' })
      } finally {
        item.controller = null
      }
    }
  } finally {
    processing.value = false
  }
}

function removeQueueItem(key: string) {
  const index = queue.value.findIndex((item) => item.key === key)
  if (index === -1) return
  URL.revokeObjectURL(queue.value[index]!.previewUrl)
  queue.value.splice(index, 1)
}

function cancelUpload(item: QueueItem) {
  if (item.controller) {
    item.controller.abort()
    return
  }
  if (item.state === 'queued') {
    item.state = 'cancelled'
    item.error = 'Upload cancelled'
  }
}

function retryUpload(item: QueueItem) {
  item.state = 'queued'
  item.error = null
  item.progress = 0
  void processQueue()
}

function retryFailedUploads() {
  for (const item of queue.value) {
    if (item.state === 'error' || item.state === 'cancelled') {
      item.state = 'queued'
      item.error = null
      item.progress = 0
    }
  }
  void processQueue()
}

function triggerReplace(image: StagedBlogImage) {
  if (busy.value) return
  replaceTarget.value = image
  if (replaceInput.value) {
    replaceInput.value.value = ''
    replaceInput.value.click()
  }
}

function onReplaceSelected(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  const target = replaceTarget.value
  replaceTarget.value = null
  if (!file || !target) return
  queue.value.push({
    key: `replace-${Date.now()}-${file.name}`,
    file,
    previewUrl: URL.createObjectURL(file),
    progress: 0,
    state: 'queued',
    error: null,
    controller: null,
    replaceId: target.id,
  })
  void processQueue()
}

async function runImageAction(action: () => Promise<BlogStagingState | null>, id: string | null) {
  if (busy.value) return
  if (id) savingImageId.value = id
  stepError.value = null
  try {
    const state = await action()
    if (!state) throw new Error(cleanAdminMessage(dashboardError.value, 'Could not update staged images'))
    applyStaging(state)
  } catch (error) {
    stepError.value = cleanAdminMessage((error as Error).message, 'Could not update staged images')
    toast({ title: stepError.value, variant: 'destructive' })
  } finally {
    savingImageId.value = null
  }
}

function saveAlt(image: StagedBlogImage) {
  const next = (altDrafts[image.id] ?? '').trim()
  if (next === (image.alt ?? '')) return
  void runImageAction(() => patchStagedBlogImage(image.id, { alt: next }), image.id)
}

function makeCover(image: StagedBlogImage) {
  if (image.id === staging.value.coverId) return
  void runImageAction(() => patchStagedBlogImage(image.id, { isCover: true }), image.id)
}

function moveImage(image: StagedBlogImage, direction: -1 | 1) {
  const ids = images.value.map((entry) => entry.id)
  const index = ids.indexOf(image.id)
  const target = index + direction
  if (index < 0 || target < 0 || target >= ids.length) return
  ;[ids[index], ids[target]] = [ids[target]!, ids[index]!]
  void runImageAction(() => reorderStagedBlogImages(ids), image.id)
}

function askRemove(image: StagedBlogImage) {
  removingImageId.value = image.id
  removeDialogOpen.value = true
}

async function confirmRemove() {
  const id = removingImageId.value
  removeDialogOpen.value = false
  removingImageId.value = null
  if (!id) return
  await runImageAction(() => deleteStagedBlogImage(id), id)
}

async function confirmDiscard() {
  discardDialogOpen.value = false
  mediaError.value = null
  try {
    const ok = await discardBlogStaging()
    if (!ok) throw new Error(cleanAdminMessage(dashboardError.value, 'Could not clear staged images'))
    applyStaging({ images: [], coverId: null })
    for (const item of queue.value) URL.revokeObjectURL(item.previewUrl)
    queue.value = []
    toast({ title: 'Staged images cleared', variant: 'success' })
  } catch (error) {
    mediaError.value = cleanAdminMessage((error as Error).message, 'Could not clear staged images')
  }
}

function requestCreate() {
  if (submitting.value || !validateStep(4)) return
  finalError.value = null
  confirmOpen.value = true
}

async function confirmCreate() {
  if (submitting.value || !staging.value.coverId) return
  submitting.value = true
  finalError.value = null
  try {
    const createdPost = await createBlogPostFromStaging({
      title: form.title.trim(),
      excerpt: form.excerpt.trim(),
      body: form.body.trim(),
      author: form.author.trim(),
      status: form.status,
      coverImageId: staging.value.coverId,
    })
    if (!createdPost) throw new Error(cleanAdminMessage(dashboardError.value, 'Could not create the article'))
    created.value = true
    confirmOpen.value = false
    toast({ title: 'Article created', variant: 'success' })
    await navigateTo(`/admin/blog/${(createdPost as AdminBlogPost).id}`)
  } catch (error) {
    finalError.value = cleanAdminMessage((error as Error).message, 'Could not create the article')
    confirmOpen.value = false
    toast({ title: finalError.value, variant: 'destructive' })
  } finally {
    submitting.value = false
  }
}

function onBeforeUnload(event: BeforeUnloadEvent) {
  if (!dirty.value || created.value) return
  event.preventDefault()
  event.returnValue = ''
}

onBeforeRouteLeave(() => {
  if (created.value || !dirty.value) return true
  return window.confirm('Discard this article and its staged images?')
})

onMounted(async () => {
  window.addEventListener('beforeunload', onBeforeUnload)
  mediaLoading.value = true
  try {
    const state = await fetchBlogStaging()
    if (!state) throw new Error(cleanAdminMessage(dashboardError.value, 'Could not load staged images'))
    applyStaging(state)
    if (step.value > 1 && !validateStep((step.value - 1) as Step)) {
      furthest.value = 1
      setStep(1)
    }
  } catch (error) {
    mediaError.value = cleanAdminMessage((error as Error).message, 'Could not load staged images')
  } finally {
    mediaLoading.value = false
  }
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', onBeforeUnload)
  for (const item of queue.value) {
    item.controller?.abort()
    URL.revokeObjectURL(item.previewUrl)
  }
})
</script>

<template>
  <div class="mx-auto w-full max-w-5xl p-4 md:p-8">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div class="min-w-0">
        <h1 class="text-2xl font-bold tracking-tight text-foreground" data-testid="page-title">New Article</h1>
        <p class="mt-1 text-sm text-muted-foreground">
          Prepare the content, author, and images first. The article is created only after you confirm the final review.
        </p>
      </div>
      <NuxtLink
        to="/admin/blog"
        class="inline-flex min-h-10 items-center gap-2 rounded-full border border-border bg-card px-4 text-xs font-bold text-foreground transition-colors hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        data-testid="wizard-exit"
      >
        <ArrowLeft class="size-4" aria-hidden="true" />
        All Articles
      </NuxtLink>
    </div>

    <nav aria-label="New article steps" class="mt-6" data-testid="wizard-stepper">
      <ol class="grid gap-2 sm:grid-cols-4">
        <li v-for="entry in steps" :key="entry.number">
          <button
            type="button"
            class="flex w-full items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            :class="[
              entry.number === step ? 'border-primary bg-primary/10 text-primary' : 'border-border bg-card text-muted-foreground',
              entry.number > furthest ? 'cursor-not-allowed opacity-60' : 'hover:border-primary/60 hover:text-foreground',
            ]"
            :disabled="entry.number > furthest"
            :aria-current="entry.number === step ? 'step' : undefined"
            :aria-label="`Step ${entry.number}: ${entry.name}`"
            :data-testid="`wizard-step-${entry.number}`"
            @click="setStep(entry.number)"
          >
            <span
              class="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold"
              :class="entry.number < step ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'"
              aria-hidden="true"
            >
              <Check v-if="entry.number < step" class="size-3.5" />
              <template v-else>{{ entry.number }}</template>
            </span>
            <span class="min-w-0 truncate">{{ entry.name }}</span>
          </button>
        </li>
      </ol>
    </nav>

    <p class="mt-3 text-xs font-semibold text-muted-foreground" aria-live="polite" data-testid="wizard-step-status">
      Step {{ step }} of 4: {{ currentStepName }}
    </p>

    <div v-if="stepError" class="mt-4 flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive" role="alert" data-testid="wizard-image-error">
      <AlertCircle class="size-4 shrink-0" aria-hidden="true" />
      <span class="min-w-0">{{ stepError }}</span>
    </div>

    <Card class="mt-5 p-5 sm:p-6">
      <section v-if="step === 1" aria-labelledby="wizard-content-heading">
        <h2 id="wizard-content-heading" class="text-lg font-bold text-foreground">Article Content</h2>
        <p class="mt-1 text-xs text-muted-foreground">Fields required to create the article. The URL slug is generated from the title.</p>

        <div class="mt-5 space-y-5">
          <div>
            <label for="wizard-title" class="mb-1.5 block text-sm font-medium text-foreground">Title</label>
            <Input
              id="wizard-title"
              v-model="form.title"
              name="title"
              autocomplete="off"
              data-field="title"
              placeholder="e.g. Understanding anxiety…"
              :error="Boolean(errors.title)"
              :aria-invalid="Boolean(errors.title)"
              aria-describedby="wizard-title-error"
              data-testid="wizard-title"
            />
            <p v-if="errors.title" id="wizard-title-error" class="mt-1 text-xs text-destructive" role="alert">{{ errors.title }}</p>
          </div>

          <div>
            <label for="wizard-excerpt" class="mb-1.5 block text-sm font-medium text-foreground">Excerpt</label>
            <textarea
              id="wizard-excerpt"
              v-model="form.excerpt"
              name="excerpt"
              rows="3"
              autocomplete="off"
              data-field="excerpt"
              placeholder="A short summary shown in article previews…"
              class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm leading-relaxed outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/30"
              :aria-invalid="Boolean(errors.excerpt)"
              aria-describedby="wizard-excerpt-error"
              data-testid="wizard-excerpt"
            />
            <p v-if="errors.excerpt" id="wizard-excerpt-error" class="mt-1 text-xs text-destructive" role="alert">{{ errors.excerpt }}</p>
          </div>

          <div>
            <label for="wizard-body" class="mb-1.5 block text-sm font-medium text-foreground">Content</label>
            <textarea
              id="wizard-body"
              v-model="form.body"
              name="body"
              rows="12"
              autocomplete="off"
              data-field="body"
              placeholder="Write the article. Use ## for headings and - for bullet points…"
              class="w-full rounded-lg border border-border bg-background px-3 py-3 text-sm leading-relaxed outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/30"
              :aria-invalid="Boolean(errors.body)"
              aria-describedby="wizard-body-error"
              data-testid="wizard-body"
            />
            <p v-if="errors.body" id="wizard-body-error" class="mt-1 text-xs text-destructive" role="alert">{{ errors.body }}</p>
            <p class="mt-1 text-[11px] text-muted-foreground">Plain text only. Use <code>## Heading</code> and <code>- item</code>.</p>
          </div>
        </div>
      </section>

      <section v-else-if="step === 2" aria-labelledby="wizard-author-heading">
        <h2 id="wizard-author-heading" class="text-lg font-bold text-foreground">Author</h2>
        <p class="mt-1 text-xs text-muted-foreground">This name appears on the published article. It starts with your account name, which you can change.</p>
        <div class="mt-5 max-w-md">
          <label for="wizard-author" class="mb-1.5 block text-sm font-medium text-foreground">Author Name</label>
          <Input
            id="wizard-author"
            v-model="form.author"
            name="author"
            autocomplete="off"
            data-field="author"
            placeholder="e.g. Tawasul Editorial Team…"
            :error="Boolean(errors.author)"
            :aria-invalid="Boolean(errors.author)"
            aria-describedby="wizard-author-error"
            data-testid="wizard-author"
          />
          <p v-if="errors.author" id="wizard-author-error" class="mt-1 text-xs text-destructive" role="alert">{{ errors.author }}</p>
          <p class="mt-1 text-[11px] text-muted-foreground">2–100 characters. Your account name: <span class="font-semibold text-foreground">{{ user?.name || 'not loaded' }}</span>.</p>
        </div>
      </section>

      <section v-else-if="step === 3" aria-labelledby="wizard-media-heading">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0">
            <h2 id="wizard-media-heading" class="text-lg font-bold text-foreground">Media</h2>
            <p class="mt-1 text-xs text-muted-foreground">Upload and arrange images before the article exists. Originals are stored unchanged.</p>
          </div>
          <Button
            v-if="images.length"
            variant="outline"
            size="sm"
            class="h-9 text-xs"
            :disabled="busy"
            data-testid="wizard-discard-staged"
            @click="discardDialogOpen = true"
          >
            <Trash2 class="size-3.5" aria-hidden="true" />
            Clear Staged Images
          </Button>
        </div>

        <div class="mt-5">
          <label
            for="wizard-images"
            class="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary/40 bg-primary/5 px-4 text-xs font-bold text-primary transition-colors hover:border-primary hover:bg-primary/10 focus-within:ring-2 focus-within:ring-primary"
            :class="uploading ? 'pointer-events-none opacity-60' : ''"
          >
            <Plus class="size-4" aria-hidden="true" />
            Add Images
          </label>
          <input
            id="wizard-images"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            data-field="media"
            class="sr-only"
            data-testid="wizard-images-input"
            @change="addFiles"
          >
          <input
            ref="replaceInput"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            class="sr-only"
            data-testid="wizard-replace-input"
            @change="onReplaceSelected"
          >
          <p v-if="errors.media" class="mt-2 text-xs text-destructive" role="alert">{{ errors.media }}</p>
        </div>

        <div v-if="mediaError" class="mt-4 flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive" role="alert">
          <AlertCircle class="size-4 shrink-0" aria-hidden="true" />
          <span>{{ mediaError }}</span>
        </div>

        <div v-if="queue.length" class="mt-4 space-y-3" data-testid="wizard-upload-queue">
          <div v-for="item in queue" :key="item.key" class="rounded-xl border border-border bg-card p-3" data-testid="wizard-upload-item">
            <div class="flex items-center gap-3">
              <img :src="item.previewUrl" alt="Selected upload preview" width="48" height="48" class="size-12 shrink-0 rounded-lg border border-border object-cover">
              <div class="min-w-0 flex-1">
                <p class="truncate text-xs font-bold text-foreground">{{ item.file.name }}</p>
                <p class="mt-0.5 text-[11px] text-muted-foreground" aria-live="polite" data-testid="wizard-upload-status">
                  <span v-if="item.state === 'queued'">Waiting to upload…</span>
                  <span v-else-if="item.state === 'uploading'">Uploading… {{ item.progress }}%</span>
                  <span v-else-if="item.state === 'success'" class="font-semibold text-emerald-700 dark:text-emerald-300">Uploaded</span>
                  <span v-else-if="item.state === 'cancelled'" class="text-amber-700 dark:text-amber-300">Upload cancelled</span>
                  <span v-else class="text-destructive">{{ item.error || 'Upload failed' }}</span>
                </p>
              </div>
              <button
                v-if="item.state === 'queued' || item.state === 'uploading'"
                type="button"
                class="rounded-full p-2 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                aria-label="Cancel staged upload"
                data-testid="wizard-upload-cancel"
                @click="cancelUpload(item)"
              >
                <X class="size-4" aria-hidden="true" />
              </button>
              <Button
                v-else-if="item.state === 'error' || item.state === 'cancelled'"
                variant="outline"
                size="sm"
                class="h-8 text-xs"
                data-testid="wizard-upload-retry"
                @click="retryUpload(item)"
              >
                <RefreshCw class="size-3.5" aria-hidden="true" />
                Retry
              </Button>
              <button
                v-if="item.state === 'error' || item.state === 'cancelled' || item.state === 'success'"
                type="button"
                class="rounded-full p-2 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                aria-label="Dismiss upload item"
                data-testid="wizard-upload-dismiss"
                @click="removeQueueItem(item.key)"
              >
                <X class="size-4" aria-hidden="true" />
              </button>
            </div>
            <div
              v-if="item.state === 'queued' || item.state === 'uploading'"
              class="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-valuemin="0"
              aria-valuemax="100"
              :aria-valuenow="item.progress"
              :aria-label="`Upload progress for ${item.file.name}`"
              data-testid="wizard-upload-progress"
            >
              <div class="h-full bg-primary transition-[width] duration-150" :style="{ width: `${item.progress}%` }" />
            </div>
          </div>
          <Button
            v-if="queue.some((item) => item.state === 'error' || item.state === 'cancelled')"
            variant="outline"
            size="sm"
            class="h-9 w-full text-xs"
            data-testid="wizard-upload-retry-all"
            @click="retryFailedUploads"
          >
            <RefreshCw class="size-3.5" aria-hidden="true" />
            Retry Failed Uploads
          </Button>
        </div>

        <div v-if="mediaLoading" class="mt-6 flex items-center gap-2 text-xs text-muted-foreground" aria-busy="true">
          <Loader2 class="size-4 animate-spin" aria-hidden="true" />
          Loading staged images…
        </div>
        <div v-else-if="images.length === 0 && queue.length === 0" class="mt-6 rounded-xl border border-dashed border-border bg-muted/20 p-8 text-center" data-testid="wizard-images-empty">
          <ImageIcon class="mx-auto size-7 text-muted-foreground" aria-hidden="true" />
          <p class="mt-2 text-sm font-semibold text-foreground">No Images Yet</p>
          <p class="mt-1 text-xs text-muted-foreground">Add at least one image, then choose a cover.</p>
        </div>
        <div v-else class="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="wizard-images-grid">
          <article
            v-for="(image, index) in images"
            :key="image.id"
            class="overflow-hidden rounded-xl border border-border bg-card"
            :data-testid="`wizard-image-${index}`"
          >
            <div class="relative aspect-[16/10] bg-muted">
              <img
                :src="image.url"
                :alt="image.alt?.trim() || `Article image ${index + 1}`"
                width="320"
                height="200"
                loading="lazy"
                class="size-full object-cover"
                data-testid="wizard-image-preview"
              >
              <Badge v-if="image.id === staging.coverId" class="absolute start-2 top-2 bg-primary text-primary-foreground shadow-medium ring-2 ring-white/80" data-testid="wizard-cover-badge">
                <Star class="size-3" aria-hidden="true" />
                Cover
              </Badge>
              <span class="absolute end-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white" dir="ltr">{{ index + 1 }} / {{ images.length }}</span>
            </div>
            <div class="space-y-2 p-3">
              <label class="sr-only" :for="`wizard-alt-${image.id}`">Alt text for image {{ index + 1 }}</label>
              <Input
                :id="`wizard-alt-${image.id}`"
                v-model="altDrafts[image.id]"
                name="alt"
                autocomplete="off"
                class="h-9 text-xs"
                placeholder="Describe this image…"
                data-testid="wizard-image-alt"
                @blur="saveAlt(image)"
                @keydown.enter.prevent="saveAlt(image)"
              />
              <div class="flex flex-wrap gap-1.5">
                <Button
                  v-if="image.id !== staging.coverId"
                  variant="outline"
                  size="sm"
                  class="h-8 text-[11px]"
                  :disabled="busy"
                  :aria-pressed="false"
                  :data-testid="`wizard-set-cover-${image.id}`"
                  @click="makeCover(image)"
                >
                  <Star class="size-3" aria-hidden="true" />
                  Set Cover
                </Button>
                <Button
                  v-else
                  variant="default"
                  size="sm"
                  class="h-8 text-[11px]"
                  disabled
                  aria-pressed="true"
                  data-testid="wizard-current-cover"
                >
                  <Star class="size-3" aria-hidden="true" />
                  Cover Selected
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  class="h-8 text-[11px]"
                  :disabled="busy"
                  :data-testid="`wizard-replace-${image.id}`"
                  @click="triggerReplace(image)"
                >
                  Replace
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  class="h-8 text-[11px]"
                  :disabled="busy"
                  :data-testid="`wizard-remove-${image.id}`"
                  @click="askRemove(image)"
                >
                  <Trash2 class="size-3" aria-hidden="true" />
                  Remove
                </Button>
              </div>
              <div class="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  class="h-7 px-2 text-[11px]"
                  :disabled="busy || index === 0"
                  :aria-label="`Move image ${index + 1} earlier`"
                  :data-testid="`wizard-move-up-${image.id}`"
                  @click="moveImage(image, -1)"
                >
                  <ChevronUp class="size-3.5" aria-hidden="true" />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  class="h-7 px-2 text-[11px]"
                  :disabled="busy || index === images.length - 1"
                  :aria-label="`Move image ${index + 1} later`"
                  :data-testid="`wizard-move-down-${image.id}`"
                  @click="moveImage(image, 1)"
                >
                  <ChevronDown class="size-3.5" aria-hidden="true" />
                </Button>
                <span class="text-[10px] text-muted-foreground">Image order</span>
              </div>
            </div>
          </article>
        </div>
      </section>

      <section v-else aria-labelledby="wizard-review-heading">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="min-w-0">
            <h2 id="wizard-review-heading" class="text-lg font-bold text-foreground">Review &amp; Create</h2>
            <p class="mt-1 text-xs text-muted-foreground">Check each section. Nothing is saved until you confirm creation.</p>
          </div>
          <Badge variant="outline" data-testid="wizard-review-status">Ready to create</Badge>
        </div>

        <div class="mt-5 space-y-4">
          <div class="rounded-xl border border-border p-4">
            <div class="flex items-center justify-between gap-2">
              <h3 class="text-sm font-bold text-foreground">Article Content</h3>
              <Button variant="outline" size="sm" class="h-8 text-xs" data-testid="wizard-edit-content" @click="setStep(1)">Edit</Button>
            </div>
            <p class="mt-2 break-words text-sm font-semibold text-foreground">{{ form.title }}</p>
            <p class="mt-1 break-words text-xs text-muted-foreground">{{ form.excerpt }}</p>
            <p class="mt-2 line-clamp-4 whitespace-pre-wrap break-words text-xs leading-relaxed text-foreground" data-testid="wizard-review-body">{{ form.body }}</p>
          </div>

          <div class="rounded-xl border border-border p-4">
            <div class="flex items-center justify-between gap-2">
              <h3 class="text-sm font-bold text-foreground">Author</h3>
              <Button variant="outline" size="sm" class="h-8 text-xs" data-testid="wizard-edit-author" @click="setStep(2)">Edit</Button>
            </div>
            <p class="mt-2 break-words text-sm text-foreground" data-testid="wizard-review-author">{{ form.author }}</p>
          </div>

          <div class="rounded-xl border border-border p-4">
            <div class="flex items-center justify-between gap-2">
              <h3 class="text-sm font-bold text-foreground">Media</h3>
              <Button variant="outline" size="sm" class="h-8 text-xs" data-testid="wizard-edit-media" @click="setStep(3)">Edit</Button>
            </div>
            <p class="mt-1 text-xs text-muted-foreground">{{ images.length }} image{{ images.length === 1 ? '' : 's' }} · cover: {{ coverImage?.alt || 'image ' + (images.findIndex((image) => image.id === staging.coverId) + 1) }}</p>
            <ol class="mt-3 flex flex-wrap gap-2" data-testid="wizard-review-images">
              <li v-for="(image, index) in images" :key="image.id" class="w-24">
                <div class="relative overflow-hidden rounded-lg border border-border bg-muted">
                  <img
                    :src="image.url"
                    :alt="image.alt?.trim() || `Article image ${index + 1}`"
                    width="96"
                    height="64"
                    loading="lazy"
                    class="aspect-[3/2] w-full object-cover"
                  >
                  <span class="absolute bottom-1 end-1 rounded-full bg-black/60 px-1.5 text-[10px] font-semibold tabular-nums text-white" dir="ltr">{{ index + 1 }}</span>
                </div>
                <Badge v-if="image.id === staging.coverId" class="mt-1 w-full justify-center text-[10px]" data-testid="wizard-review-cover">Cover</Badge>
              </li>
            </ol>
          </div>

          <div class="rounded-xl border border-border p-4">
            <h3 class="text-sm font-bold text-foreground">Publishing</h3>
            <label for="wizard-status" class="mt-2 block text-xs font-medium text-muted-foreground">Status</label>
            <select
              id="wizard-status"
              v-model="form.status"
              name="status"
              autocomplete="off"
              class="mt-1 w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/30"
              data-testid="wizard-status"
            >
              <option value="DRAFT">Draft — hidden from patients</option>
              <option value="PUBLISHED">Published — visible and indexable</option>
            </select>
          </div>

          <p v-if="finalError" class="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive" role="alert" data-testid="wizard-create-error">
            <AlertCircle class="size-4 shrink-0" aria-hidden="true" />
            {{ finalError }}
          </p>
        </div>
      </section>
    </Card>

    <div class="mt-5 flex flex-wrap items-center justify-between gap-3">
      <Button
        variant="outline"
        class="h-11 text-xs"
        :disabled="step === 1 || busy"
        data-testid="wizard-back"
        @click="back"
      >
        <ArrowLeft class="size-4" aria-hidden="true" />
        Back
      </Button>
      <Button
        v-if="step < 4"
        class="h-11 text-xs"
        :disabled="busy || mediaLoading"
        data-testid="wizard-next"
        @click="next"
      >
        Next Step
        <ArrowRight class="size-4" aria-hidden="true" />
      </Button>
      <Button
        v-else
        class="h-11 text-xs"
        :disabled="submitting || busy || !staging.coverId"
        data-testid="wizard-create"
        @click="requestCreate"
      >
        <Loader2 v-if="submitting" class="size-4 animate-spin" aria-hidden="true" />
        <BookOpen v-else class="size-4" aria-hidden="true" />
        {{ submitting ? 'Creating…' : 'Create Article' }}
      </Button>
    </div>

    <Dialog v-model:open="removeDialogOpen">
      <DialogContent class="max-w-md" data-testid="wizard-remove-dialog">
        <DialogHeader>
          <DialogTitle>Remove this staged image?</DialogTitle>
          <DialogDescription class="mt-2 text-xs leading-relaxed text-muted-foreground">
            The image will be removed from this staging session. No article has been created yet.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter class="mt-5 flex justify-end gap-2">
          <Button variant="outline" size="sm" class="h-9 text-xs" @click="removeDialogOpen = false">Cancel</Button>
          <Button variant="destructive" size="sm" class="h-9 text-xs" data-testid="wizard-remove-confirm" @click="confirmRemove">Remove Image</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <Dialog v-model:open="discardDialogOpen">
      <DialogContent class="max-w-md" data-testid="wizard-discard-dialog">
        <DialogHeader>
          <DialogTitle>Clear all staged images?</DialogTitle>
          <DialogDescription class="mt-2 text-xs leading-relaxed text-muted-foreground">
            This removes only the temporary images for this new article. Existing article images are not affected.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter class="mt-5 flex justify-end gap-2">
          <Button variant="outline" size="sm" class="h-9 text-xs" @click="discardDialogOpen = false">Cancel</Button>
          <Button variant="destructive" size="sm" class="h-9 text-xs" data-testid="wizard-discard-confirm" @click="confirmDiscard">Clear Images</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <Dialog v-model:open="confirmOpen">
      <DialogContent class="max-w-md" data-testid="wizard-confirm-dialog">
        <DialogHeader>
          <DialogTitle>Create this article?</DialogTitle>
          <DialogDescription class="mt-2 text-xs leading-relaxed text-muted-foreground">
            This creates the article with {{ images.length }} image{{ images.length === 1 ? '' : 's' }} and applies “{{ coverImage?.alt || 'the selected cover' }}” as the cover.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter class="mt-5 flex justify-end gap-2">
          <Button variant="outline" size="sm" class="h-9 text-xs" :disabled="submitting" @click="confirmOpen = false">Keep Editing</Button>
          <Button size="sm" class="h-9 text-xs" :disabled="submitting" data-testid="wizard-confirm-create" @click="confirmCreate">
            {{ submitting ? 'Creating…' : 'Create Article' }}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>
