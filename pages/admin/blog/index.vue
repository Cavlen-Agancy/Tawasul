<script setup lang="ts">
import {
  AlertCircle,
  BookOpen,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FileText,
  Image as ImageIcon,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-vue-next'
import type { AdminBlogPost } from '~/modules/admin/composables/types'
import { cleanAdminMessage } from '~/lib/admin-error'
import { formatAdminDate } from '~/lib/date'
import { paginationWindow } from '~/lib/pagination'

const PAGE_SIZE = 9

definePageMeta({
  layout: 'admin',
  middleware: ['auth', 'admin-only'],
})

const {
  fetchBlogPosts,
  updateBlogPost,
  deleteBlogPost,
  error: dashboardError,
} = useAdminDashboard()
const { toast } = useToast()
const route = useRoute()
const router = useRouter()

const page = computed(() => {
  const value = Number.parseInt(String(route.query.page ?? '1'), 10)
  return Number.isFinite(value) && value > 0 ? value : 1
})

const articles = ref<AdminBlogPost[]>([])
const total = ref(0)
const totalPages = ref(1)
const pageSize = ref(PAGE_SIZE)
const counts = ref({ total: 0, published: 0, drafts: 0 })
const loading = ref(false)
const error = ref<string | null>(null)
const statusUpdatingId = ref<string | null>(null)

const deleteTarget = ref<AdminBlogPost | null>(null)
const deleteOpen = ref(false)
const deleting = ref(false)
const deleteError = ref<string | null>(null)

const pages = computed(() => paginationWindow(page.value, totalPages.value))
const showingFrom = computed(() => (total.value === 0 ? 0 : (page.value - 1) * pageSize.value + 1))
const showingTo = computed(() => Math.min(total.value, page.value * pageSize.value))

function setPage(target: number) {
  if (target === page.value || target < 1 || target > totalPages.value) return
  void router.push({
    path: '/admin/blog',
    query: target > 1 ? { page: String(target) } : {},
  })
}

async function load() {
  loading.value = true
  error.value = null
  articles.value = []
  try {
    const result = await fetchBlogPosts(page.value, PAGE_SIZE)
    if (dashboardError.value) throw new Error(cleanAdminMessage(dashboardError.value, 'Could not load articles'))
    if (!result) throw new Error('Could not load articles')
    articles.value = result.articles
    total.value = result.total
    totalPages.value = result.totalPages
    pageSize.value = result.pageSize
    counts.value = result.counts
    if (result.page !== page.value) {
      void router.replace({
        path: '/admin/blog',
        query: result.page > 1 ? { page: String(result.page) } : {},
      })
    }
  } catch (e) {
    articles.value = []
    error.value = cleanAdminMessage(e instanceof Error ? e.message : null, 'Could not load articles')
  } finally {
    loading.value = false
  }
}

watch(() => route.query.page, () => { void load() }, { immediate: true })

async function togglePublish(post: AdminBlogPost) {
  if (statusUpdatingId.value) return
  statusUpdatingId.value = post.id
  try {
    const updated = await updateBlogPost(post.id, {
      status: post.status === 'PUBLISHED' ? 'DRAFT' : 'PUBLISHED',
    })
    if (!updated) throw new Error(cleanAdminMessage(dashboardError.value, 'Could not change status'))
    toast({ title: post.status === 'PUBLISHED' ? 'Moved to drafts' : 'Article published', variant: 'success' })
    await load()
  } catch (e) {
    const message = cleanAdminMessage(e instanceof Error ? e.message : null, 'Could not change status')
    toast({ title: message, variant: 'destructive' })
  } finally {
    statusUpdatingId.value = null
  }
}

function askDelete(post: AdminBlogPost) {
  deleteTarget.value = post
  deleteError.value = null
  deleteOpen.value = true
}

async function confirmDelete() {
  const target = deleteTarget.value
  if (!target || deleting.value) return
  deleting.value = true
  deleteError.value = null
  try {
    const deletedId = await deleteBlogPost(target.id)
    if (!deletedId) throw new Error(cleanAdminMessage(dashboardError.value, 'Could not delete article'))
    if (deletedId !== target.id) throw new Error('The server confirmed a different article; refreshing the list')
    // Remove only the article whose deletion was confirmed, then read the
    // server's current page so the list never silently drops unrelated items.
    articles.value = articles.value.filter((post) => post.id !== target.id)
    deleteOpen.value = false
    deleteTarget.value = null
    toast({ title: 'Article deleted', variant: 'success' })
    if (articles.value.length === 0 && page.value > 1) {
      setPage(page.value - 1)
    } else {
      await load()
    }
  } catch (e) {
    deleteError.value = cleanAdminMessage(e instanceof Error ? e.message : null, 'Could not delete article')
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <div class="mx-auto w-full max-w-6xl p-4 md:p-8">
    <div class="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 class="text-2xl font-bold tracking-tight text-foreground" data-testid="page-title">Blog articles</h1>
        <p class="mt-1 text-sm text-muted-foreground">Manage the public blog, its galleries, and its published state.</p>
      </div>
      <NuxtLink
        to="/admin/blog/new"
        class="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-magenta transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        data-testid="blog-new"
      >
        <Plus class="size-4" aria-hidden="true" />
        New article
      </NuxtLink>
    </div>

    <div class="mt-6 grid gap-3 sm:grid-cols-3">
      <Card class="p-4">
        <p class="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Total articles</p>
        <p class="mt-1 text-2xl font-extrabold text-foreground" data-testid="blog-count-total">{{ counts.total }}</p>
      </Card>
      <Card class="p-4">
        <p class="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Published</p>
        <p class="mt-1 text-2xl font-extrabold text-emerald-600 dark:text-emerald-400" data-testid="blog-count-published">{{ counts.published }}</p>
      </Card>
      <Card class="p-4">
        <p class="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Drafts</p>
        <p class="mt-1 text-2xl font-extrabold text-amber-600 dark:text-amber-400" data-testid="blog-count-drafts">{{ counts.drafts }}</p>
      </Card>
    </div>

    <div v-if="loading" class="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" data-testid="blog-admin-loading">
      <div v-for="i in PAGE_SIZE" :key="i" class="h-80 animate-pulse rounded-2xl border border-border bg-muted/30" />
    </div>

    <div v-else-if="error" class="mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive" role="alert" data-testid="blog-admin-error">
      <AlertCircle class="size-4 shrink-0" aria-hidden="true" />
      <span class="min-w-0 flex-1">{{ error }}</span>
      <Button variant="outline" size="sm" class="h-9 text-xs" data-testid="blog-admin-retry" @click="load">Retry</Button>
    </div>

    <div v-else-if="articles.length === 0" class="mt-6 rounded-3xl border border-dashed border-border bg-muted/20 p-12 text-center" data-testid="blog-admin-empty">
        <BookOpen class="mx-auto size-8 text-muted-foreground" aria-hidden="true" />
        <h2 class="mt-3 text-lg font-bold text-foreground">{{ counts.total === 0 ? 'No articles yet' : 'No articles on this page' }}</h2>
        <p class="mt-1 text-sm text-muted-foreground">
          {{ counts.total === 0 ? 'Create the first article to get started.' : 'Go back to the previous page to see more articles.' }}
        </p>
        <NuxtLink
          v-if="counts.total === 0"
          to="/admin/blog/new"
          class="mt-5 inline-flex h-11 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-magenta transition hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <Plus class="size-4" aria-hidden="true" />
          New article
        </NuxtLink>
        <Button v-else-if="page > 1" variant="outline" size="sm" class="mt-5 h-10 text-xs" @click="setPage(page - 1)">
          Previous page
        </Button>
      </div>

      <template v-else>
        <div class="mt-6 flex flex-wrap items-center justify-between gap-2">
          <p class="text-xs text-muted-foreground">
            Showing {{ showingFrom }}–{{ showingTo }} of {{ total }} articles
          </p>
          <p class="text-xs text-muted-foreground">Page {{ page }} of {{ totalPages }}</p>
        </div>

        <div class="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3" data-testid="blog-admin-grid">
          <article
            v-for="post in articles"
            :key="post.id"
            class="group flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-soft transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-medium"
            :data-testid="`blog-admin-row-${post.slug}`"
          >
            <div class="relative aspect-[16/10] overflow-hidden bg-muted">
              <img
                v-if="post.coverImage"
                :src="post.coverImage"
                :alt="`Cover for ${post.title}`"
                width="320"
                height="200"
                class="size-full object-cover transition duration-300 group-hover:scale-[1.03]"
                loading="lazy"
                :data-testid="`blog-row-cover-${post.slug}`"
              >
              <div v-else class="flex size-full items-center justify-center bg-primary/5 text-primary">
                <BookOpen class="size-8" aria-hidden="true" />
              </div>
              <div class="absolute start-2 top-2 flex flex-wrap gap-1.5">
                <Badge :variant="post.status === 'PUBLISHED' ? 'success' : 'pending'" class="shadow-sm ring-1 ring-black/10" data-testid="blog-row-status">
                  {{ post.status }}
                </Badge>
                <Badge v-if="post.imageCount > 1" variant="outline" class="bg-card/90 backdrop-blur-sm">
                  <ImageIcon class="size-3" aria-hidden="true" />
                  {{ post.imageCount }}
                </Badge>
              </div>
            </div>

            <div class="flex flex-1 flex-col p-4">
              <div class="flex items-start justify-between gap-2">
                <h2 class="min-w-0 text-base font-bold leading-snug text-foreground">
                  {{ post.title }}
                </h2>
              </div>
              <p class="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">/{{ post.slug }}</p>
              <p class="mt-2 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{{ post.excerpt }}</p>

              <dl class="mt-3 space-y-1 text-[11px] text-muted-foreground">
                <div class="flex items-center gap-1.5">
                  <CalendarDays class="size-3" aria-hidden="true" />
                  <dt class="sr-only">Published</dt>
                  <dd>{{ formatAdminDate(post.publishedAt) }}</dd>
                </div>
                <div class="flex items-center gap-1.5">
                  <FileText class="size-3" aria-hidden="true" />
                  <dt class="sr-only">Updated</dt>
                  <dd>Updated {{ formatAdminDate(post.updatedAt) }} · {{ post.author }}</dd>
                </div>
              </dl>

              <div class="mt-4 flex flex-wrap gap-1.5 border-t border-border/70 pt-3">
                <NuxtLink
                  :to="`/admin/blog/${post.id}`"
                  class="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-3 text-[11px] font-bold text-foreground transition hover:border-primary hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  :data-testid="`blog-edit-${post.slug}`"
                >
                  <Pencil class="size-3.5" aria-hidden="true" />
                  Edit
                </NuxtLink>
                <Button
                  variant="outline"
                  size="sm"
                  class="h-9 text-[11px]"
                  :disabled="statusUpdatingId === post.id"
                  :data-testid="`blog-toggle-${post.slug}`"
                  @click="togglePublish(post)"
                >
                  {{ statusUpdatingId === post.id ? 'Updating…' : post.status === 'PUBLISHED' ? 'Unpublish' : 'Publish' }}
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  class="h-9 text-[11px]"
                  :disabled="deleting"
                  :data-testid="`blog-delete-${post.slug}`"
                  @click="askDelete(post)"
                >
                  <Trash2 class="size-3.5" aria-hidden="true" />
                  Delete
                </Button>
              </div>
            </div>
          </article>
        </div>

        <nav v-if="totalPages > 1" class="mt-8 flex flex-wrap items-center justify-center gap-2" aria-label="Blog article pages" data-testid="blog-admin-pagination">
          <Button variant="outline" size="sm" class="h-10 text-xs" :disabled="page <= 1" data-testid="blog-admin-page-prev" @click="setPage(page - 1)">
            <ChevronLeft class="size-4" aria-hidden="true" />
            Previous
          </Button>
          <template v-for="(entry, index) in pages" :key="`${entry}-${index}`">
            <span v-if="entry === 'ellipsis'" class="px-1 text-sm text-muted-foreground" aria-hidden="true">…</span>
            <Button
              v-else
              :variant="entry === page ? 'default' : 'outline'"
              size="sm"
              class="h-10 min-w-10 px-3 text-xs tabular-nums"
              :aria-current="entry === page ? 'page' : undefined"
              :aria-label="`Page ${entry}`"
              :data-testid="`blog-admin-page-${entry}`"
              @click="setPage(entry)"
            >
              {{ entry }}
            </Button>
          </template>
          <Button variant="outline" size="sm" class="h-10 text-xs" :disabled="page >= totalPages" data-testid="blog-admin-page-next" @click="setPage(page + 1)">
            Next
            <ChevronRight class="size-4" aria-hidden="true" />
          </Button>
        </nav>
      </template>

    <Dialog v-model:open="deleteOpen">
      <DialogContent class="max-w-md" data-testid="blog-delete-dialog">
        <DialogHeader>
          <DialogTitle>Delete this article?</DialogTitle>
          <DialogDescription class="mt-2 text-sm leading-relaxed text-muted-foreground">
            You are deleting
            <strong class="font-semibold text-foreground">“{{ deleteTarget?.title }}”</strong>
            <span class="font-mono text-[11px]">(/{{ deleteTarget?.slug }})</span>.
            This cannot be undone. Other articles and retained image files are not affected.
          </DialogDescription>
        </DialogHeader>
        <p v-if="deleteError" class="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 p-2 text-xs text-destructive" role="alert" data-testid="blog-delete-error">
          {{ deleteError }}
        </p>
        <DialogFooter class="mt-5 flex justify-end gap-2">
          <Button variant="outline" size="sm" :disabled="deleting" data-testid="blog-delete-cancel" @click="deleteOpen = false">Cancel</Button>
          <Button variant="destructive" size="sm" :disabled="deleting" data-testid="blog-delete-confirm" @click="confirmDelete">
            {{ deleting ? 'Deleting…' : 'Delete article' }}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  </div>
</template>
