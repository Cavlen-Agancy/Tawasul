<script setup lang="ts">
import FullCalendar from '@fullcalendar/vue3'
import dayGridPlugin from '@fullcalendar/daygrid'
import interactionPlugin from '@fullcalendar/interaction'
import { Check, RotateCcw, Trash2, X } from 'lucide-vue-next'
import { DAYS_OF_WEEK } from '~/modules/admin/composables/types'
import { doctorPhotoErrorMessage, doctorPhotoViewState, warnDoctorPhotoDecodeFailure } from '~/lib/doctor-photo'

definePageMeta({
  layout: 'admin',
  middleware: ['auth', 'staff-only'],
  permission: { resource: 'DOCTORS', action: 'READ' },
})

const route = useRoute()
const doctorId = String(route.params.id ?? '')

const {
  currentDoctor,
  doctorAvailability,
  doctorBlockedSlots,
  bookings,
  loading,
  error,
  fetchDoctor,
  updateDoctor,
  uploadDoctorPhotoWithProgress,
  fetchAvailability,
  updateAvailability,
  blockSlot,
  unblockSlot,
  fetchBookings,
  deleteDoctor,
} = useAdminDashboard()
const { hasPermission } = useAuth()
const { toast } = useToast()

const activeTab = ref('profile')
const canUpdate = computed(() => hasPermission('DOCTORS', 'UPDATE'))

const deleteDialogOpen = ref(false)
const deleting = ref(false)

async function confirmDeleteDoctor() {
  deleting.value = true
  try {
    const ok = await deleteDoctor(doctorId)
    if (ok) {
      toast({ title: 'Doctor profile removed successfully', variant: 'success' })
      await navigateTo('/admin/doctors')
    } else {
      toast({ title: 'Could not remove doctor profile', variant: 'destructive' })
    }
  } catch (e: unknown) {
    toast({
      title: (e as { data?: { message?: string } })?.data?.message || 'Could not remove doctor profile',
      variant: 'destructive',
    })
  } finally {
    deleting.value = false
  }
}

const profileForm = ref({ name: '', phone: '', bio: '', specializations: [] as string[], price: '0', currency: 'EGP', duration: 60 })
const savingProfile = ref(false)

type PhotoUploadState = 'idle' | 'uploading' | 'success' | 'error' | 'cancelled'
const photoUpload = ref<{
  state: PhotoUploadState
  progress: number
  error: string | null
  controller: AbortController | null
  file: File | null
  previewUrl: string | null
  verifying: boolean
}>({ state: 'idle', progress: 0, error: null, controller: null, file: null, previewUrl: null, verifying: false })
const uploadingPhoto = computed(() => photoUpload.value.state === 'uploading')
const showPhotoPreview = computed(() => Boolean(photoUpload.value.previewUrl))
const photoDecodeFailed = ref(false)
const photoWarned = ref(false)
const photoViewState = computed(() => doctorPhotoViewState(currentDoctor.value?.photo, photoDecodeFailed.value))

watch(() => currentDoctor.value?.photo, () => { photoDecodeFailed.value = false })

interface AvailRow {
  dayOfWeek: number
  startTime: string
  endTime: string
  sessionDuration: number
}
const defaultAvailRows = (): AvailRow[] => [{ dayOfWeek: 1, startTime: '09:00', endTime: '17:00', sessionDuration: 60 }]
const availRows = ref<AvailRow[]>(defaultAvailRows())
const savingAvail = ref(false)

// The editor must always start from what is actually saved; a bare default row
// plus "saving replaces everything" would silently wipe the doctor's real slots.
function syncAvailRows() {
  availRows.value = doctorAvailability.value.length > 0
    ? doctorAvailability.value.map((s) => ({
      dayOfWeek: s.dayOfWeek,
      startTime: s.startTime,
      endTime: s.endTime,
      sessionDuration: s.sessionDuration,
    }))
    : defaultAvailRows()
}

const blockForm = ref({ date: '', startTime: '09:00', endTime: '10:00' })
const blocking = ref(false)

const doctorBookings = computed(() => bookings.value.filter((b) => b.doctorId === doctorId))

const calendarEvents = computed(() =>
  doctorBookings.value.map((b) => ({
    id: b.id,
    title: `${b.patientName} ${b.startTime}`,
    start: `${b.date}T${b.startTime}`,
    end: `${b.date}T${b.endTime}`,
    classNames: [b.status === 'CANCELLED' ? 'fc-tawasul-event-cancelled' : 'fc-tawasul-event-confirmed'],
  })),
)

function formatTime(time: string): string {
  const [hh, mm] = time.split(':').map((v) => parseInt(v, 10))
  const period = (hh || 0) >= 12 ? 'PM' : 'AM'
  const hour = (hh || 0) % 12 === 0 ? 12 : (hh || 0) % 12
  return `${hour}:${String(mm).padStart(2, '0')} ${period}`
}

function formatDateLabel(dateStr: string): string {
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

async function loadAll() {
  await fetchDoctor(doctorId)
  syncAvailRows()
  if (currentDoctor.value) {
    profileForm.value = {
      name: currentDoctor.value.name,
      phone: currentDoctor.value.phone ?? '',
      bio: currentDoctor.value.bio ?? '',
      specializations: [...(currentDoctor.value.specializations ?? [])],
      price: ((currentDoctor.value.consultationPriceCents ?? 0) / 100).toFixed(2),
      currency: currentDoctor.value.currency ?? 'EGP',
      duration: currentDoctor.value.sessionDuration ?? 60,
    }
  }
  await fetchBookings()
}

function resetPhotoUpload() {
  const current = photoUpload.value
  current.controller?.abort()
  if (current.previewUrl) URL.revokeObjectURL(current.previewUrl)
  photoUpload.value = { state: 'idle', progress: 0, error: null, controller: null, file: null, previewUrl: null, verifying: false }
}

function onPhotoDecodeError() {
  if (photoDecodeFailed.value) return
  photoDecodeFailed.value = true
  if (!photoWarned.value) {
    photoWarned.value = true
    warnDoctorPhotoDecodeFailure()
  }
}

function onPhotoChange(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file || photoUpload.value.state === 'uploading') return
  resetPhotoUpload()
  photoUpload.value = {
    state: 'uploading',
    progress: 0,
    error: null,
    controller: new AbortController(),
    file,
    previewUrl: URL.createObjectURL(file),
    verifying: false,
  }
  void runPhotoUpload()
}

function verifySavedPhoto(url: string): Promise<boolean> {
  return new Promise((resolve) => {
    const image = new Image()
    image.onload = () => resolve(true)
    image.onerror = () => resolve(false)
    image.src = url
  })
}

async function runPhotoUpload() {
  const pending = photoUpload.value
  if (!pending.file || !pending.controller) return
  try {
    const url = await uploadDoctorPhotoWithProgress(
      doctorId,
      pending.file,
      (percent) => { if (photoUpload.value === pending) pending.progress = percent },
      pending.controller.signal,
    )
    if (photoUpload.value !== pending) return
    pending.progress = 100
    pending.verifying = true
    const loads = await verifySavedPhoto(url)
    if (photoUpload.value !== pending) return
    pending.verifying = false
    if (!loads) {
      onPhotoDecodeError()
      pending.state = 'error'
      pending.error = 'Upload succeeded, but the saved image could not be displayed. Replace the photo.'
      return
    }
    if (pending.previewUrl) URL.revokeObjectURL(pending.previewUrl)
    pending.previewUrl = null
    pending.state = 'success'
    photoDecodeFailed.value = false
    await fetchDoctor(doctorId)
    toast({ title: 'Profile photo updated', variant: 'success' })
  } catch (error) {
    if (photoUpload.value !== pending) return
    if ((error as Error).name === 'AbortError') {
      pending.state = 'cancelled'
      pending.error = 'Upload cancelled'
    } else {
      pending.state = 'error'
      pending.error = doctorPhotoErrorMessage(error)
      toast({ title: pending.error, variant: 'destructive' })
    }
  } finally {
    if (photoUpload.value === pending) pending.controller = null
  }
}

function cancelPhotoUpload() {
  photoUpload.value.controller?.abort()
}

function retryPhotoUpload() {
  const file = photoUpload.value.file
  if (!file || photoUpload.value.state === 'uploading') return
  const previewUrl = photoUpload.value.previewUrl
  photoUpload.value = { state: 'idle', progress: 0, error: null, controller: null, file: null, previewUrl, verifying: false }
  onPhotoChange({ target: { files: [file], value: '' } } as unknown as Event)
}

function dismissPhotoUpload() {
  resetPhotoUpload()
}

onBeforeUnmount(() => {
  photoUpload.value.controller?.abort()
  if (photoUpload.value.previewUrl) URL.revokeObjectURL(photoUpload.value.previewUrl)
})

async function saveProfile() {
  savingProfile.value = true
  try {
    const price = Number(profileForm.value.price)
    const ok = await updateDoctor(doctorId, {
      ...profileForm.value,
      consultationPriceCents: Number.isFinite(price) && price >= 0 ? Math.round(price * 100) : 0,
      currency: profileForm.value.currency,
    })
    if (ok) {
      toast({ title: 'Doctor updated', variant: 'success' })
      await fetchDoctor(doctorId)
    }
  } catch (e) {
    toast({
      title: (e as { data?: { message?: string } }).data?.message || 'Could not update',
      variant: 'destructive',
    })
  } finally {
    savingProfile.value = false
  }
}

function addAvailRow() {
  availRows.value.push({ dayOfWeek: 1, startTime: '09:00', endTime: '17:00', sessionDuration: 60 })
}

function removeAvailRow(i: number) {
  availRows.value.splice(i, 1)
}

async function saveAvailability() {
  savingAvail.value = true
  try {
    const ok = await updateAvailability(doctorId, availRows.value)
    if (ok) {
      syncAvailRows()
      toast({ title: 'Availability updated successfully', variant: 'success' })
    }
  } catch (e) {
    toast({
      title: (e as { data?: { message?: string } }).data?.message || 'Could not update availability',
      variant: 'destructive',
    })
  } finally {
    savingAvail.value = false
  }
}

async function submitBlock() {
  blocking.value = true
  try {
    const ok = await blockSlot(doctorId, { ...blockForm.value })
    if (ok) {
      toast({ title: 'Slot blocked', variant: 'success' })
      blockForm.value = { date: '', startTime: '09:00', endTime: '10:00' }
    }
  } catch (e) {
    toast({
      title: (e as { data?: { message?: string } }).data?.message || 'Could not block slot',
      variant: 'destructive',
    })
  } finally {
    blocking.value = false
  }
}

async function removeBlock(blockId: string) {
  try {
    const ok = await unblockSlot(doctorId, blockId)
    if (ok) toast({ title: 'Block removed', variant: 'success' })
  } catch (e) {
    toast({
      title: (e as { data?: { message?: string } }).data?.message || 'Could not remove block',
      variant: 'destructive',
    })
  }
}

onMounted(() => {
  void loadAll()
})
</script>

<template>
  <div class="mx-auto w-full max-w-[1100px] p-4 md:p-8">
    <div class="flex flex-wrap items-center justify-between gap-4">
      <div>
        <NuxtLink to="/admin/doctors" class="text-sm font-medium text-primary hover:underline">← All doctors</NuxtLink>
        <h1 class="mt-2 text-2xl font-semibold tracking-tight text-foreground" data-testid="page-title">
          {{ currentDoctor?.name ?? 'Doctor' }}
        </h1>
      </div>
      <Button
        v-if="canUpdate"
        variant="outline"
        size="sm"
        class="text-xs text-destructive border-destructive/30 hover:bg-destructive/10 hover:text-destructive gap-1.5 shadow-xs"
        data-testid="remove-doctor-profile-btn"
        @click="deleteDialogOpen = true"
      >
        <Trash2 class="size-4" />
        Remove Doctor Profile
      </Button>
    </div>
    <p v-if="error" class="mt-4 text-sm text-destructive">{{ error }}</p>

    <div v-if="loading && !currentDoctor" class="mt-6 grid gap-2">
      <Skeleton v-for="i in 4" :key="i" class="h-14 w-full" />
    </div>

    <Tabs v-else v-model="activeTab" class="mt-6 w-full" data-testid="doctor-tabs">
      <TabsList>
        <TabsTrigger value="profile" data-testid="tab-profile">Profile</TabsTrigger>
        <TabsTrigger value="calendar" data-testid="tab-calendar">Calendar</TabsTrigger>
        <TabsTrigger value="availability" data-testid="tab-availability">Availability</TabsTrigger>
      </TabsList>

      <TabsContent value="profile" class="mt-4">
        <Card>
          <CardContent class="grid gap-4 p-6">
            <div class="flex items-start gap-4">
              <div class="relative shrink-0">
                <Avatar class="size-16">
                  <img
                    v-if="showPhotoPreview"
                    :src="photoUpload.previewUrl ?? undefined"
                    alt="Selected photo preview, not saved yet"
                    width="64"
                    height="64"
                    data-testid="doctor-photo-staged-preview"
                    class="aspect-square h-full w-full rounded-full object-cover"
                  >
                  <img
                    v-else-if="currentDoctor?.photo && !photoDecodeFailed"
                    :src="currentDoctor.photo"
                    :alt="`Photo for ${currentDoctor.name}`"
                    width="64"
                    height="64"
                    data-testid="doctor-photo-image"
                    class="aspect-square h-full w-full rounded-full object-cover"
                    @error="onPhotoDecodeError"
                    @load="photoDecodeFailed = false"
                  >
                  <AvatarFallback v-else class="text-xl">{{ currentDoctor?.name?.slice(0, 1).toUpperCase() }}</AvatarFallback>
                </Avatar>
                <span
                  v-if="showPhotoPreview"
                  class="absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground"
                  data-testid="doctor-photo-pending-badge"
                >
                  Not saved yet
                </span>
              </div>
              <div class="min-w-0 flex-1">
                <p class="truncate text-sm text-muted-foreground">{{ currentDoctor?.email }}</p>
                <Badge :variant="currentDoctor?.isActive ? 'default' : 'secondary'">
                  {{ currentDoctor?.isActive ? 'Active' : 'Inactive' }}
                </Badge>
                <div v-if="canUpdate" class="mt-2 space-y-2">
                  <label class="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-primary hover:text-primary/80 focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2">
                    <input type="file" accept="image/jpeg,image/png,image/webp" class="sr-only" data-testid="doctor-photo-input" :disabled="uploadingPhoto" @change="onPhotoChange">
                    {{ uploadingPhoto ? 'Uploading…' : photoViewState === 'failed' ? 'Replace photo' : 'Change photo' }}
                  </label>

                  <div
                    v-if="photoUpload.state === 'uploading' || photoUpload.verifying"
                    class="h-2 w-full overflow-hidden rounded-full bg-muted"
                    role="progressbar"
                    aria-valuemin="0"
                    aria-valuemax="100"
                    :aria-valuenow="photoUpload.progress"
                    aria-label="Photo upload progress"
                    data-testid="doctor-photo-progress"
                  >
                    <div class="h-full bg-primary transition-[width] duration-150" :style="{ width: `${photoUpload.progress}%` }" />
                  </div>
                  <p class="text-[11px] text-muted-foreground tabular-nums" aria-live="polite" :role="photoUpload.state === 'error' ? 'alert' : undefined" data-testid="doctor-photo-status">
                    <span v-if="photoUpload.state === 'uploading'">Uploading… {{ photoUpload.progress }}%</span>
                    <span v-else-if="photoUpload.verifying">Verifying saved image…</span>
                    <span v-else-if="photoUpload.state === 'success'" class="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300"><Check class="size-3.5" aria-hidden="true" /> Uploaded</span>
                    <span v-else-if="photoUpload.state === 'cancelled'">Upload cancelled</span>
                    <span v-else-if="photoUpload.state === 'error'" class="text-destructive">{{ photoUpload.error }}</span>
                  </p>
                  <div v-if="photoUpload.state !== 'idle'" class="flex flex-wrap items-center gap-2">
                    <Button v-if="uploadingPhoto" variant="outline" size="sm" class="h-8 text-xs" data-testid="doctor-photo-cancel" @click="cancelPhotoUpload">Cancel</Button>
                    <Button v-if="photoUpload.state === 'error' || photoUpload.state === 'cancelled'" variant="outline" size="sm" class="h-8 text-xs" data-testid="doctor-photo-retry" @click="retryPhotoUpload">
                      <RotateCcw class="size-3.5" aria-hidden="true" />
                      Retry
                    </Button>
                    <button
                      v-if="photoUpload.state === 'success' || photoUpload.state === 'error' || photoUpload.state === 'cancelled'"
                      type="button"
                      class="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      aria-label="Dismiss photo upload status"
                      data-testid="doctor-photo-dismiss"
                      @click="dismissPhotoUpload"
                    >
                      <X class="size-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
            <div>
              <label class="mb-1.5 block text-sm font-medium" for="d-name">Name</label>
              <Input id="d-name" v-model="profileForm.name" :disabled="!canUpdate" data-testid="doctor-name" />
            </div>
            <div>
              <label class="mb-1.5 block text-sm font-medium" for="d-phone">Phone</label>
              <Input id="d-phone" v-model="profileForm.phone" :disabled="!canUpdate" data-testid="doctor-phone" />
            </div>
            <div class="grid gap-4 sm:grid-cols-2">
              <div>
                <label class="mb-1.5 block text-sm font-medium" for="d-price">Hourly price (EGP)</label>
                <Input id="d-price" v-model="profileForm.price" type="number" min="0" step="0.01" :disabled="!canUpdate" data-testid="doctor-price" />
              </div>
              <div>
                <label class="mb-1.5 block text-sm font-medium" for="d-currency">Currency</label>
                <Input id="d-currency" v-model="profileForm.currency" maxlength="3" :disabled="!canUpdate" data-testid="doctor-currency" />
              </div>
              <div>
                <label class="mb-1.5 block text-sm font-medium" for="d-duration">Session duration</label>
                <select id="d-duration" v-model.number="profileForm.duration" :disabled="!canUpdate" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm" data-testid="doctor-duration">
                  <option :value="30">30 minutes</option>
                  <option :value="45">45 minutes</option>
                  <option :value="60">60 minutes</option>
                </select>
              </div>
            </div>
            <div>
              <label class="mb-1.5 block text-sm font-medium" for="d-bio">Bio</label>
              <textarea id="d-bio" v-model="profileForm.bio" rows="4" :disabled="!canUpdate" class="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary" data-testid="doctor-bio" />
            </div>
            <div>
              <span class="mb-1.5 block text-sm font-medium">Specializations</span>
              <SpecializationsTagInput v-model="profileForm.specializations" />
            </div>
            <div v-if="canUpdate">
              <Button data-testid="save-doctor" :disabled="savingProfile" @click="saveProfile">
                {{ savingProfile ? 'Saving…' : 'Save Changes' }}
              </Button>
            </div>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="calendar" class="mt-4">
        <Card>
          <CardContent class="p-3 sm:p-5">
            <ClientOnly>
              <FullCalendar
                :options="{
                  plugins: [dayGridPlugin, interactionPlugin],
                  initialView: 'dayGridMonth',
                  headerToolbar: false,
                  height: 'auto',
                  events: calendarEvents,
                }"
              />
              <template #fallback>
                <div class="py-10 text-center text-sm text-muted-foreground">Loading calendar…</div>
              </template>
            </ClientOnly>
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="availability" class="mt-4">
        <div class="grid gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Weekly availability</CardTitle>
              <CardDescription>Saving replaces all existing slots for this doctor.</CardDescription>
            </CardHeader>
            <CardContent class="grid gap-3">
              <div
                v-for="(row, i) in availRows"
                :key="i"
                class="grid grid-cols-2 gap-2 rounded-xl border border-border p-3 sm:grid-cols-5"
              >
                <select v-model.number="row.dayOfWeek" class="rounded-lg border border-border bg-background px-2 py-2 text-sm" :data-testid="`avail-day-${i}`">
                  <option v-for="(day, di) in DAYS_OF_WEEK" :key="di" :value="di">{{ day }}</option>
                </select>
                <input v-model="row.startTime" type="time" class="rounded-lg border border-border bg-background px-2 py-2 text-sm" :data-testid="`avail-start-${i}`" />
                <input v-model="row.endTime" type="time" class="rounded-lg border border-border bg-background px-2 py-2 text-sm" :data-testid="`avail-end-${i}`" />
                <select v-model.number="row.sessionDuration" class="rounded-lg border border-border bg-background px-2 py-2 text-sm" :data-testid="`avail-duration-${i}`">
                  <option :value="30">30 min</option>
                  <option :value="45">45 min</option>
                  <option :value="60">60 min</option>
                </select>
                <Button variant="ghost" size="sm" :data-testid="`avail-remove-${i}`" @click="removeAvailRow(i)">Remove</Button>
              </div>
              <div class="flex flex-wrap gap-2">
                <Button variant="outline" data-testid="avail-add-row" @click="addAvailRow">Add row</Button>
                <Button v-if="canUpdate" data-testid="avail-save" :disabled="savingAvail" @click="saveAvailability">
                  {{ savingAvail ? 'Saving…' : 'Save Availability' }}
                </Button>
              </div>
              <div v-if="doctorAvailability.length > 0" class="mt-2">
                <p class="text-sm font-medium">Current slots</p>
                <ul class="mt-1 grid gap-1 text-sm text-muted-foreground">
                  <li v-for="s in doctorAvailability" :key="s.id">
                    {{ DAYS_OF_WEEK[s.dayOfWeek] }} · {{ s.startTime }}–{{ s.endTime }} · {{ s.sessionDuration }} min
                  </li>
                </ul>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Blocked slots</CardTitle>
            </CardHeader>
            <CardContent class="grid gap-3">
              <div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <input v-model="blockForm.date" type="date" class="rounded-lg border border-border bg-background px-2 py-2 text-sm" data-testid="block-date" />
                <input v-model="blockForm.startTime" type="time" class="rounded-lg border border-border bg-background px-2 py-2 text-sm" data-testid="block-start" />
                <input v-model="blockForm.endTime" type="time" class="rounded-lg border border-border bg-background px-2 py-2 text-sm" data-testid="block-end" />
                <Button v-if="canUpdate" data-testid="block-submit" :disabled="blocking" @click="submitBlock">
                  {{ blocking ? 'Blocking…' : 'Block' }}
                </Button>
              </div>
              <ul class="grid gap-2">
                <li
                  v-for="b in doctorBlockedSlots"
                  :key="b.id"
                  class="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-sm"
                >
                  <span>{{ formatDateLabel(typeof b.date === 'string' ? b.date.slice(0, 10) : '') }} · {{ formatTime(b.startTime) }} – {{ formatTime(b.endTime) }}</span>
                  <Button v-if="canUpdate" variant="ghost" size="sm" :data-testid="`unblock-${b.id}`" @click="removeBlock(b.id)">Remove</Button>
                </li>
              </ul>
              <p v-if="doctorBlockedSlots.length === 0" class="text-sm text-muted-foreground">No blocked slots.</p>
            </CardContent>
          </Card>
        </div>
      </TabsContent>
    </Tabs>

    <!-- Delete Doctor Confirmation Dialog -->
    <Teleport to="body">
      <Dialog v-model:open="deleteDialogOpen">
        <DialogContent class="max-w-md" data-testid="delete-doctor-dialog">
          <DialogHeader>
            <DialogTitle>Remove Doctor Profile</DialogTitle>
            <DialogDescription class="text-xs leading-relaxed mt-1">
              Are you sure you want to remove <strong class="text-foreground">{{ currentDoctor?.name }}</strong>'s doctor profile?
              This will permanently delete their profile, schedule availability, and login access. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>

          <DialogFooter class="mt-4 gap-2">
            <Button type="button" variant="outline" @click="deleteDialogOpen = false">
              Cancel
            </Button>
            <Button
              variant="destructive"
              data-testid="confirm-delete-doctor-btn"
              :disabled="deleting"
              @click="confirmDeleteDoctor"
            >
              <span v-if="deleting" class="size-3.5 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent mr-2" />
              {{ deleting ? 'Removing…' : 'Remove Doctor Profile' }}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Teleport>
  </div>
</template>

<style>
.fc-tawasul-event-confirmed {
  background-color: #16a34a;
  border-color: #16a34a;
}
.fc-tawasul-event-cancelled {
  background-color: #94a3b8;
  border-color: #94a3b8;
}
</style>
