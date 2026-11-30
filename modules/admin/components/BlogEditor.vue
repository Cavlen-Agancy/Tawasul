<script setup lang="ts">
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Eye,
  Image as ImageIcon,
  Loader2,
  Plus,
  RefreshCw,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-vue-next'
import type { AdminBlogImage, AdminBlogPost, AdminBlogPostCreateInput } from '~/modules/admin/composables/types'
import { onBeforeRouteLeave } from 'vue-router'
import { cleanAdminMessage } from '~/lib/admin-error'
import { formatAdminDate } from '~/lib/date'

const props = defineProps<{
  mode: 'create' | 'edit'
  postId?: string
}>()

const {
  fetchBlogPost,
  createBlogPost,
  updateBlogPost,
  uploadBlogImageWithProgress,
  setBlogCover,
  updateBlogImageAlt,
  deleteBlogImage,
  reorderBlogImages,
  error: dashboardError,
} = useAdminDashboard()
const { toast } = useToast()

type Form = {
  title: string
  excerpt: string
  body: string
  author: string
  category: string
  status: 'DRAFT' | 'PUBLISHED'
}

type UploadState = 'queued' | 'uploading' | 'success' | 'error' | 'cancelled'

interface UploadItem {
  key: string
  file: File
  previewUrl: string
  progress: number
  state: UploadState
  error: string | null
  controller: AbortController | null
  replaceImageId?: string
  replaceLegacy?: boolean
}

const emptyForm = (): Form => ({
  title: '', excerpt: '', body: '', author: '', category: '', status: 'DRAFT',
})

const post = ref<AdminBlogPost | null>(null)
const form = ref<Form>(emptyForm())
const loading = ref(false)
const saving = ref(false)
const error = ref<string | null>(null)
const formError = ref<string | null>(null)
const uploadQueue = ref<UploadItem[]>([])
const processing = ref(false)
const altDrafts = reactive<Record<string, string>>({})
const savingAltId = ref<string | null>(null)
const reordering = ref(false)
const coverSavingId = ref<string | null>(null)

const removeTarget = ref<AdminBlogImage | null>(null)
const removeDialogOpen = ref(false)
const removing = ref(false)
const removeError = ref<string | null>(null)

const replaceInput = ref<HTMLInputElement | null>(null)
const replaceTarget = ref<AdminBlogImage | null>(null)

const blogImages = computed(() => post.value?.images ?? [])
const uploading = computed(() => uploadQueue.value.some((item) => item.state === 'queued' || item.state === 'uploading'))
const galleryImages = computed(() => blogImages.value.filter((image) => image.id))
const restGallery = computed(() => galleryImages.value.filter((image) => image.url !== post.value?.coverImage))
const bodyWords = computed(() => form.value.body.trim().split(/\s+/).filter(Boolean).length)
const busy = computed(() => processing.value || saving.value || reordering.value || Boolean(coverSavingId.value) || Boolean(savingAltId.value))

/**
 * Compares the editable fields against the last server state so the page can
 * warn before an accidental navigation throws away typed content.
 */
const dirty = computed(() => {
  const saved = post.value
  if (!saved) return false
  return form.value.title !== saved.title
    || form.value.excerpt !== saved.excerpt
    || form.value.body !== saved.body
    || form.value.author !== saved.author
    || form.value.category !== (saved.category ?? '')
    || form.value.status !== saved.status
})

function hasUnsavedWork(): boolean {
  return props.mode === 'edit' && Boolean(post.value) && (dirty.value || uploading.value)
}

function onBeforeUnload(event: BeforeUnloadEvent) {
  if (!hasUnsavedWork()) return
  event.preventDefault()
  event.returnValue = ''
}

function imageKey(image: AdminBlogImage): string {
  return image.id ?? 'legacy'
}

function syncAltDrafts(value: AdminBlogPost) {
  for (const image of value.images) {
    const key = imageKey(image)
    if (altDrafts[key] === undefined) altDrafts[key] = image.alt ?? ''
  }
}

/**
 * Applies a server response. Image actions must not overwrite unsaved form
 * edits, so the form is only re-synced on load or an explicit save.
 */
function applyPost(value: AdminBlogPost, syncForm = false) {
  post.value = value
  if (syncForm) {
    form.value = {
      title: value.title,
      excerpt: value.excerpt,
      body: value.body,
      author: value.author,
      category: value.category ?? '',
      status: value.status,
    }
  }
  syncAltDrafts(value)
}

async function load() {
  if (props.mode !== 'edit' || !props.postId) return
  loading.value = true
  error.value = null
  try {
    const result = await fetchBlogPost(props.postId)
    if (dashboardError.value) throw new Error(cleanAdminMessage(dashboardError.value, 'Could not load article'))
    if (!result) throw new Error('Could not load article')
    applyPost(result, true)
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Could not load article'
  } finally {
    loading.value = false
  }
}

function validate(): string | null {
  if (form.value.title.trim().length < 3) return 'Title must be at least 3 characters'
  if (!form.value.excerpt.trim()) return 'Excerpt is required'
  if (!form.value.body.trim()) return 'Body is required'
  if (form.value.author.trim().length < 2) return 'Author must be at least 2 characters'
  return null
}

function payload(): AdminBlogPostCreateInput {
  const data: AdminBlogPostCreateInput = {
    title: form.value.title.trim(),
    excerpt: form.value.excerpt.trim(),
    body: form.value.body.trim(),
    author: form.value.author.trim(),
    category: form.value.category.trim(),
    status: form.value.status,
  }
  return data
}

async function save() {
  if (saving.value) return
  formError.value = validate()
  if (formError.value) return
  saving.value = true
  error.value = null
  try {
    if (props.mode === 'create') {
      const created = await createBlogPost(payload())
      if (!created) throw new Error(cleanAdminMessage(dashboardError.value, 'Could not create article'))
      toast({ title: 'Article created — add images next', variant: 'success' })
      await navigateTo(`/admin/blog/${created.id}`)
      return
    }
    if (!props.postId) throw new Error('Article ID is missing')
    const updated = await updateBlogPost(props.postId, payload())
    if (!updated) throw new Error(cleanAdminMessage(dashboardError.value, 'Could not save article'))
    applyPost(updated, true)
    toast({ title: 'Article saved', variant: 'success' })
  } catch (e) {
    const message = cleanAdminMessage(e instanceof Error ? e.message : null, 'Could not save article')
    formError.value = message
    toast({ title: message, variant: 'destructive' })
  } finally {
    saving.value = false
  }
}

function addFiles(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files ?? [])
  input.value = ''
  if (files.length === 0 || !post.value) return
  const stamp = Date.now()
  for (const [index, file] of files.entries()) {
    uploadQueue.value.push({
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
      const item = uploadQueue.value.find((entry) => entry.state === 'queued')
      if (!item || !post.value) break
      item.state = 'uploading'
      item.error = null
      item.progress = 0
      item.controller = new AbortController()
      try {
        const updated = await uploadBlogImageWithProgress(
          post.value.id,
          item.file,
          {
            replaceImageId: item.replaceImageId,
            replaceLegacy: item.replaceLegacy,
          },
          (percent) => { item.progress = percent },
          item.controller.signal,
        )
        item.state = 'success'
        item.progress = 100
        applyPost(updated)
        if (item.replaceImageId || item.replaceLegacy) {
          toast({ title: 'Image replaced', variant: 'success' })
        } else {
          toast({ title: 'Image uploaded', variant: 'success' })
        }
        const key = item.key
        setTimeout(() => removeQueueItem(key), 1400)
      } catch (e) {
        const aborted = (e as Error).name === 'AbortError'
        item.state = aborted ? 'cancelled' : 'error'
        item.error = aborted
          ? 'Upload cancelled'
          : cleanAdminMessage((e as Error).message, 'Could not upload image')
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
  const index = uploadQueue.value.findIndex((item) => item.key === key)
  if (index === -1) return
  URL.revokeObjectURL(uploadQueue.value[index]!.previewUrl)
  uploadQueue.value.splice(index, 1)
}

function cancelUpload(item: UploadItem) {
  if (item.controller) {
    item.controller.abort()
    return
  }
  if (item.state === 'queued') {
    item.state = 'cancelled'
    item.error = 'Upload cancelled'
  }
}

function retryUpload(item: UploadItem) {
  item.state = 'queued'
  item.error = null
  item.progress = 0
  void processQueue()
}

function retryUploads() {
  for (const item of uploadQueue.value) {
    if (item.state === 'error' || item.state === 'cancelled') {
      item.state = 'queued'
      item.error = null
      item.progress = 0
    }
  }
  void processQueue()
}

function triggerReplace(image: AdminBlogImage) {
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
  if (!file || !target || !post.value) return
  const replaceLegacy = !target.id
  uploadQueue.value.push({
    key: `replace-${Date.now()}-${file.name}`,
    file,
    previewUrl: URL.createObjectURL(file),
    progress: 0,
    state: 'queued',
    error: null,
    controller: null,
    replaceImageId: target.id ?? undefined,
    replaceLegacy,
  })
  void processQueue()
}

async function makeCover(image: AdminBlogImage) {
  if (!post.value || !image.id || image.url === post.value.coverImage) return
  coverSavingId.value = image.id
  try {
    const updated = await setBlogCover(post.value.id, image.id)
    if (!updated) throw new Error(cleanAdminMessage(dashboardError.value, 'Could not set cover'))
    applyPost(updated)
    toast({ title: 'Cover image updated', variant: 'success' })
  } catch (e) {
    toast({ title: cleanAdminMessage(e instanceof Error ? e.message : null, 'Could not set cover'), variant: 'destructive' })
  } finally {
    coverSavingId.value = null
  }
}

async function saveAlt(image: AdminBlogImage) {
  if (!post.value || !image.id) return
  const key = imageKey(image)
  const next = (altDrafts[key] ?? '').trim()
  if (next === (image.alt ?? '')) return
  savingAltId.value = image.id
  try {
    const updated = await updateBlogImageAlt(post.value.id, image.id, next)
    if (!updated) throw new Error(cleanAdminMessage(dashboardError.value, 'Could not save alt text'))
    post.value = updated
    altDrafts[key] = updated.images.find((entry) => entry.id === image.id)?.alt ?? ''
  } catch (e) {
    toast({ title: cleanAdminMessage(e instanceof Error ? e.message : null, 'Could not save alt text'), variant: 'destructive' })
  } finally {
    savingAltId.value = null
  }
}

function moveImage(image: AdminBlogImage, direction: -1 | 1) {
  if (!post.value || !image.id || reordering.value) return
  const rest = restGallery.value.map((entry) => entry.id) as string[]
  const index = rest.indexOf(image.id)
  const target = index + direction
  if (index < 0 || target < 0 || target >= rest.length) return
  ;[rest[index], rest[target]] = [rest[target]!, rest[index]!]
  const coverId = galleryImages.value.find((entry) => entry.url === post.value?.coverImage)?.id
  const ids = coverId ? [coverId, ...rest] : rest
  void persistOrder(ids)
}

async function persistOrder(ids: string[]) {
  if (!post.value) return
  reordering.value = true
  try {
    const updated = await reorderBlogImages(post.value.id, ids)
    if (!updated) throw new Error(cleanAdminMessage(dashboardError.value, 'Could not reorder images'))
    applyPost(updated)
  } catch (e) {
    toast({ title: cleanAdminMessage(e instanceof Error ? e.message : null, 'Could not reorder images'), variant: 'destructive' })
  } finally {
    reordering.value = false
  }
}

function askRemove(image: AdminBlogImage) {
  removeTarget.value = image
  removeError.value = null
  removeDialogOpen.value = true
}

async function confirmRemove() {
  const target = removeTarget.value
  if (!target || !post.value) return
  removing.value = true
  removeError.value = null
  try {
    const updated = target.id
      ? await deleteBlogImage(post.value.id, target.id)
      : await updateBlogPost(post.value.id, { coverImage: '' })
    if (!updated) throw new Error(cleanAdminMessage(dashboardError.value, 'Could not remove image'))
    applyPost(updated)
    removeDialogOpen.value = false
    toast({ title: 'Image removed from article', variant: 'success' })
  } catch (e) {
    removeError.value = cleanAdminMessage(e instanceof Error ? e.message : null, 'Could not remove image')
  } finally {
    removing.value = false
  }
}

function coverLabel(image: AdminBlogImage): string {
  return image.alt?.trim() || post.value?.title || 'Article image'
}

onMounted(() => {
  window.addEventListener('beforeunload', onBeforeUnload)
  if (props.mode === 'edit') void load()
  else form.value = emptyForm()
})

onBeforeUnmount(() => {
  window.removeEventListener('beforeunload', onBeforeUnload)
  for (const item of uploadQueue.value) {
    item.controller?.abort()
    URL.revokeObjectURL(item.previewUrl)
  }
})

onBeforeRouteLeave(() => {
  if (!hasUnsavedWork()) return true
  return window.confirm('You have unsaved changes to this article. Leave without saving?')
})
</script>

<template>
  <div class="mx-auto w-full max-w-6xl p-4 md:p-8">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <NuxtLink
        to="/admin/blog"
        class="inline-flex min-h-10 items-center gap-2 rounded-full border border-border bg-card px-4 text-xs font-bold text-foreground transition hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        data-testid="blog-editor-back"
      >
        <ArrowLeft class="size-4" aria-hidden="true" />
        All articles
      </NuxtLink>
      <div v-if="post" class="flex flex-wrap items-center gap-2">
        <Badge :variant="post.status === 'PUBLISHED' ? 'success' : 'pending'">{{ post.status }}</Badge>
        <NuxtLink
          v-if="post.status === 'PUBLISHED'"
          :to="`/blog/${post.slug}`"
          target="_blank"
          rel="noopener"
          class="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-border bg-card px-4 text-xs font-bold text-foreground transition hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          data-testid="blog-editor-view-public"
        >
          <Eye class="size-4" aria-hidden="true" />
          View public
        </NuxtLink>
      </div>
    </div>

    <div class="mt-6">
      <h1 class="text-2xl font-bold tracking-tight text-foreground" data-testid="page-title">
        {{ mode === 'create' ? 'New article' : 'Edit article' }}
      </h1>
      <p class="mt-1 text-sm text-muted-foreground">
        {{ mode === 'create' ? 'Save the article as a draft first, then add a gallery and choose its cover.' : 'Update the content, manage the gallery, and choose which image appears as the cover.' }}
      </p>
    </div>

    <div v-if="loading" class="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px]" aria-busy="true" data-testid="blog-editor-loading">
      <div class="h-[560px] animate-pulse rounded-2xl border border-border bg-muted/30" />
      <div class="h-[420px] animate-pulse rounded-2xl border border-border bg-muted/30" />
    </div>

    <div v-else-if="error" class="mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive" role="alert" data-testid="blog-editor-error">
      <AlertCircle class="size-4 shrink-0" aria-hidden="true" />
      <span class="min-w-0 flex-1">{{ error }}</span>
      <Button variant="outline" size="sm" class="h-9 text-xs" data-testid="blog-editor-retry" @click="load">Retry</Button>
    </div>

    <div v-else class="mt-6 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
      <Card class="p-5 sm:p-6">
        <form class="space-y-6" @submit.prevent="save">
          <section class="space-y-4" aria-labelledby="blog-content-heading">
            <h2 id="blog-content-heading" class="text-xs font-bold uppercase tracking-wide text-primary">Content</h2>
            <div>
              <label for="blog-title" class="mb-1.5 block text-sm font-medium text-foreground">Title</label>
              <Input id="blog-title" v-model="form.title" data-testid="blog-form-title" placeholder="e.g. Understanding anxiety…" required />
            </div>
            <div>
              <label for="blog-excerpt" class="mb-1.5 block text-sm font-medium text-foreground">Excerpt</label>
              <textarea id="blog-excerpt" v-model="form.excerpt" rows="3" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm leading-relaxed outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/30" data-testid="blog-form-excerpt" placeholder="A short summary for article previews…" required />
              <p class="mt-1 text-[11px] text-muted-foreground">Keep it concise; this text appears in search results and social previews.</p>
            </div>
            <div>
              <div class="mb-1.5 flex items-center justify-between gap-3">
                <label for="blog-body" class="text-sm font-medium text-foreground">Body</label>
                <span class="text-[11px] text-muted-foreground">{{ bodyWords }} words</span>
              </div>
              <textarea id="blog-body" v-model="form.body" rows="16" class="w-full rounded-lg border border-border bg-background px-3 py-3 text-sm leading-relaxed outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/30" data-testid="blog-form-body" placeholder="Write the article. Use ## for headings…" required />
              <p class="mt-1 text-[11px] leading-relaxed text-muted-foreground">Plain text only. Use <code>## Heading</code> for section headings and <code>- item</code> for bullet lists.</p>
            </div>
          </section>

          <section class="space-y-4 border-t border-border/70 pt-5" aria-labelledby="blog-details-heading">
            <h2 id="blog-details-heading" class="text-xs font-bold uppercase tracking-wide text-primary">Details</h2>
            <div class="grid gap-4 sm:grid-cols-2">
              <div>
                <label for="blog-author" class="mb-1.5 block text-sm font-medium text-foreground">Author</label>
                <Input id="blog-author" v-model="form.author" data-testid="blog-form-author" placeholder="Author name" required />
              </div>
              <div>
                <label for="blog-category" class="mb-1.5 block text-sm font-medium text-foreground">Category <span class="text-muted-foreground">(optional)</span></label>
                <Input id="blog-category" v-model="form.category" data-testid="blog-form-category" placeholder="e.g. Mental health" />
              </div>
            </div>
          </section>

          <section class="space-y-3 border-t border-border/70 pt-5" aria-labelledby="blog-status-heading">
            <h2 id="blog-status-heading" class="text-xs font-bold uppercase tracking-wide text-primary">Publishing</h2>
            <div>
              <label for="blog-status" class="mb-1.5 block text-sm font-medium text-foreground">Status</label>
              <select id="blog-status" v-model="form.status" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary focus-visible:ring-2 focus-visible:ring-primary/30" data-testid="blog-form-status">
                <option value="DRAFT">Draft — not visible to patients</option>
                <option value="PUBLISHED">Published — visible and indexable</option>
              </select>
              <p class="mt-1 text-[11px] text-muted-foreground">Publishing sets the publication date if this is the first time the article goes live.</p>
            </div>
          </section>

          <p v-if="formError" class="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive" role="alert" data-testid="blog-editor-form-error">
            <AlertCircle class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            {{ formError }}
          </p>

          <div class="flex flex-wrap items-center gap-3 border-t border-border/70 pt-5">
            <Button :disabled="saving || uploading" data-testid="blog-form-save" @click="save">
              <Loader2 v-if="saving" class="size-4 animate-spin" aria-hidden="true" />
              {{ saving ? 'Saving…' : mode === 'create' ? 'Create article' : 'Save changes' }}
            </Button>
            <p v-if="dirty" class="flex items-center gap-1.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400" data-testid="blog-editor-unsaved">
              <AlertCircle class="size-3.5" aria-hidden="true" />
              Unsaved changes
            </p>
            <NuxtLink to="/admin/blog" class="inline-flex min-h-10 items-center rounded-full px-4 text-xs font-bold text-muted-foreground transition hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
              Cancel
            </NuxtLink>
            <p class="ms-auto text-[11px] text-muted-foreground">Only administrators can publish or edit articles.</p>
          </div>
        </form>
      </Card>

      <div class="space-y-4">
        <Card class="p-5" data-testid="blog-images-panel">
          <div class="flex items-start justify-between gap-3 border-b border-border/70 pb-4">
            <div>
              <h2 class="flex items-center gap-2 text-base font-bold text-foreground">
                <ImageIcon class="size-4 text-primary" aria-hidden="true" />
                Article images
              </h2>
              <p class="mt-1 text-[11px] text-muted-foreground">
                {{ post ? `${blogImages.length} image${blogImages.length === 1 ? '' : 's'} — the cover appears first.` : 'Images are available after the first save.' }}
              </p>
            </div>
            <Badge v-if="post" variant="outline">{{ blogImages.length }}</Badge>
          </div>

          <template v-if="mode === 'create'">
            <div class="mt-4 rounded-xl border border-dashed border-border bg-muted/20 p-5 text-center">
              <Upload class="mx-auto size-6 text-muted-foreground" aria-hidden="true" />
              <p class="mt-3 text-sm font-semibold text-foreground">Save the article first</p>
              <p class="mt-1 text-xs leading-relaxed text-muted-foreground">
                Create the article, then upload multiple images, choose the cover, and set alt text on the edit page.
              </p>
            </div>
          </template>

          <template v-else>
            <div class="mt-4">
              <label
                for="blog-images"
                class="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-primary/40 bg-primary/5 px-4 text-xs font-bold text-primary transition hover:border-primary hover:bg-primary/10 focus-within:ring-2 focus-within:ring-primary/40"
                :class="uploading ? 'pointer-events-none opacity-60' : ''"
              >
                <Plus class="size-4" aria-hidden="true" />
                Add images
              </label>
              <input
                id="blog-images"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                class="sr-only"
                data-testid="blog-images-input"
                @change="addFiles"
              >
              <input
                ref="replaceInput"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                class="sr-only"
                data-testid="blog-image-replace-input"
                @change="onReplaceSelected"
              >
              <p class="mt-2 text-[11px] text-muted-foreground">JPEG, PNG or WebP. Originals are stored unchanged; the upload limit is enforced by the server.</p>
            </div>

            <div v-if="uploadQueue.length" class="mt-4 space-y-3" data-testid="blog-upload-queue">
              <div
                v-for="item in uploadQueue"
                :key="item.key"
                class="rounded-xl border border-border bg-card p-3"
                data-testid="blog-upload-item"
              >
                <div class="flex items-center gap-3">
                  <img :src="item.previewUrl" alt="" width="48" height="48" class="size-12 shrink-0 rounded-lg border border-border object-cover">
                  <div class="min-w-0 flex-1">
                    <p class="truncate text-xs font-bold text-foreground">{{ item.file.name }}</p>
                    <p class="mt-0.5 text-[11px] text-muted-foreground" aria-live="polite" data-testid="blog-upload-status">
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
                    aria-label="Cancel upload"
                    data-testid="blog-upload-cancel"
                    @click="cancelUpload(item)"
                  >
                    <X class="size-4" aria-hidden="true" />
                  </button>
                  <Button
                    v-else-if="item.state === 'error' || item.state === 'cancelled'"
                    variant="outline"
                    size="sm"
                    class="h-8 text-xs"
                    data-testid="blog-upload-retry"
                    @click="retryUpload(item)"
                  >
                    Retry
                  </Button>
                  <button
                    v-if="item.state === 'error' || item.state === 'cancelled'"
                    type="button"
                    class="rounded-full p-2 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    aria-label="Dismiss failed upload"
                    data-testid="blog-upload-dismiss"
                    @click="removeQueueItem(item.key)"
                  >
                    <X class="size-4" aria-hidden="true" />
                  </button>
                  <button
                    v-else-if="item.state === 'success'"
                    type="button"
                    class="rounded-full p-2 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    aria-label="Dismiss upload"
                    @click="removeQueueItem(item.key)"
                  >
                    <Check class="size-4" aria-hidden="true" />
                  </button>
                </div>
                <div
                  v-if="item.state === 'uploading' || item.state === 'queued'"
                  class="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted"
                  role="progressbar"
                  aria-valuemin="0"
                  aria-valuemax="100"
                  :aria-valuenow="item.progress"
                  :aria-label="`Upload progress for ${item.file.name}`"
                  data-testid="blog-upload-progress"
                >
                  <div class="h-full bg-primary transition-[width] duration-150" :style="{ width: `${item.progress}%` }" />
                </div>
              </div>
              <Button
                v-if="uploadQueue.some((item) => item.state === 'error' || item.state === 'cancelled')"
                variant="outline"
                size="sm"
                class="h-9 w-full text-xs"
                data-testid="blog-upload-retry-all"
                @click="retryUploads"
              >
                <RefreshCw class="size-3.5" aria-hidden="true" />
                Retry failed uploads
              </Button>
            </div>

            <div v-if="blogImages.length === 0 && uploadQueue.length === 0" class="mt-4 rounded-xl border border-dashed border-border bg-muted/20 p-6 text-center" data-testid="blog-images-empty">
              <BookOpen class="mx-auto size-6 text-muted-foreground" aria-hidden="true" />
              <p class="mt-2 text-sm font-semibold text-foreground">No images yet</p>
              <p class="mt-1 text-xs text-muted-foreground">Add one or more images, then choose the cover.</p>
            </div>

            <div v-else class="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-1" data-testid="blog-images-grid">
              <div
                v-for="image in blogImages"
                :key="imageKey(image)"
                class="overflow-hidden rounded-xl border border-border bg-card"
                :data-testid="`blog-image-card-${imageKey(image)}`"
              >
                <div class="relative aspect-[16/10] bg-muted">
                  <img :src="image.url" :alt="coverLabel(image)" width="320" height="200" class="size-full object-cover" loading="lazy">
                  <Badge
                    v-if="image.url === post?.coverImage"
                    variant="default"
                    class="absolute start-2 top-2 bg-primary text-primary-foreground shadow-medium ring-2 ring-white/80"
                    data-testid="blog-image-cover-badge"
                  >
                    <Star class="size-3" aria-hidden="true" />
                    Cover
                  </Badge>
                </div>
                <div class="space-y-2 p-3">
                  <div v-if="image.id">
                    <label :for="`blog-image-alt-${image.id}`" class="sr-only">Alt text</label>
                    <Input
                      :id="`blog-image-alt-${image.id}`"
                      v-model="altDrafts[imageKey(image)]"
                      placeholder="Describe this image"
                      class="h-9 text-xs"
                      data-testid="blog-image-alt"
                      @blur="saveAlt(image)"
                      @keydown.enter.prevent="saveAlt(image)"
                    />
                  </div>
                  <p v-else class="rounded-lg bg-muted/50 px-2 py-1.5 text-[11px] text-muted-foreground">
                    Legacy cover — set another image as cover to retire it from the gallery.
                  </p>
                  <div class="flex flex-wrap gap-1.5">
                    <Button
                      v-if="image.id && image.url !== post?.coverImage"
                      variant="outline"
                      size="sm"
                      class="h-8 text-[11px]"
                      :disabled="busy"
                      :data-testid="`blog-image-set-cover-${image.id}`"
                      @click="makeCover(image)"
                    >
                      <Star class="size-3" aria-hidden="true" />
                      Set cover
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      class="h-8 text-[11px]"
                      :disabled="busy"
                      :data-testid="`blog-image-replace-${imageKey(image)}`"
                      @click="triggerReplace(image)"
                    >
                      Replace
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      class="h-8 text-[11px]"
                      :disabled="busy"
                      :data-testid="`blog-image-remove-${imageKey(image)}`"
                      @click="askRemove(image)"
                    >
                      <Trash2 class="size-3" aria-hidden="true" />
                      Remove
                    </Button>
                  </div>
                  <div v-if="image.id && restGallery.length > 1" class="flex items-center gap-1">
                    <Button
                      variant="outline"
                      size="sm"
                      class="h-7 px-2 text-[11px]"
                      :disabled="busy || restGallery.findIndex((entry) => entry.id === image.id) <= 0"
                      :aria-label="`Move ${coverLabel(image)} earlier`"
                      :data-testid="`blog-image-up-${image.id}`"
                      @click="moveImage(image, -1)"
                    >
                      <ChevronUp class="size-3.5" aria-hidden="true" />
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      class="h-7 px-2 text-[11px]"
                      :disabled="busy || restGallery.findIndex((entry) => entry.id === image.id) === restGallery.length - 1"
                      :aria-label="`Move ${coverLabel(image)} later`"
                      :data-testid="`blog-image-down-${image.id}`"
                      @click="moveImage(image, 1)"
                    >
                      <ChevronDown class="size-3.5" aria-hidden="true" />
                    </Button>
                    <span class="text-[10px] text-muted-foreground">Gallery order</span>
                  </div>
                </div>
              </div>
            </div>
          </template>
        </Card>

        <Card v-if="post" class="p-5">
          <h2 class="text-sm font-bold text-foreground">Article info</h2>
          <dl class="mt-3 space-y-2 text-xs">
            <div class="flex justify-between gap-3">
              <dt class="text-muted-foreground">Created</dt>
              <dd class="font-semibold text-foreground">{{ formatAdminDate(post.createdAt) }}</dd>
            </div>
            <div class="flex justify-between gap-3">
              <dt class="text-muted-foreground">Updated</dt>
              <dd class="font-semibold text-foreground">{{ formatAdminDate(post.updatedAt) }}</dd>
            </div>
            <div class="flex justify-between gap-3">
              <dt class="text-muted-foreground">Published</dt>
              <dd class="font-semibold text-foreground">{{ formatAdminDate(post.publishedAt) }}</dd>
            </div>
            <div class="flex justify-between gap-3">
              <dt class="text-muted-foreground">Slug</dt>
              <dd class="truncate font-mono text-[11px] text-foreground">/{{ post.slug }}</dd>
            </div>
          </dl>
        </Card>
      </div>
    </div>

    <Dialog v-model:open="removeDialogOpen">
      <DialogContent class="max-w-md" data-testid="blog-image-remove-dialog">
        <DialogHeader>
          <DialogTitle>Remove this image?</DialogTitle>
          <DialogDescription class="mt-2 text-sm leading-relaxed text-muted-foreground">
            The image will be removed from “{{ post?.title }}”. The stored file is kept and is not deleted.
          </DialogDescription>
        </DialogHeader>
        <p v-if="removeError" class="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 p-2 text-xs text-destructive" role="alert">
          {{ removeError }}
        </p>
        <DialogFooter class="mt-5 flex justify-end gap-2">
          <Button variant="outline" size="sm" :disabled="removing" @click="removeDialogOpen = false">Cancel</Button>
          <Button variant="destructive" size="sm" :disabled="removing" data-testid="blog-image-remove-confirm" @click="confirmRemove">
            {{ removing ? 'Removing…' : 'Remove image' }}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>
