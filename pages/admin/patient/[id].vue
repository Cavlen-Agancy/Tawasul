<script setup lang="ts">
import { Trash2 } from 'lucide-vue-next'

definePageMeta({
  layout: 'admin',
  middleware: ['auth', 'staff-only'],
  permission: { resource: 'PATIENTS', action: 'READ' },
})

const route = useRoute()
const patientId = String(route.params.id ?? '')

const { currentPatient, loading, error, fetchPatient, deletePatient } = useAdminDashboard()
const { toast } = useToast()
const { hasPermission } = useAuth()

const canDeletePatient = computed(() => hasPermission('PATIENTS', 'DELETE'))
const isDeleted = computed(() => currentPatient.value?.isActive === false)
const deletionPending = computed(() => !!currentPatient.value?.deletionRequestedAt && !currentPatient.value?.anonymizedAt)
const deleteOpen = ref(false)
const deleting = ref(false)
const deleteError = ref('')

async function confirmDelete() {
  deleting.value = true
  deleteError.value = ''
  try {
    const wasRequested = deletionPending.value
    const ok = await deletePatient(patientId)
    if (ok) {
      toast({ title: wasRequested ? 'Personal data erased' : 'Patient account deactivated', variant: 'success' })
      deleteOpen.value = false
      await navigateTo('/admin/patients')
    } else {
      deleteError.value = 'Could not delete this patient account'
    }
  } catch (e: unknown) {
    deleteError.value =
      (e as { data?: { message?: string } })?.data?.message || 'Failed to delete patient account'
  } finally {
    deleting.value = false
  }
}

interface BookingNote {
  id: string
  content: string
  doctorName: string
  createdAt: string
}

// Runtime field from GET /api/admin/patients/[id]; not yet on AdminPatientDetail.
const bookingsWithNotes = computed(() =>
  (currentPatient.value?.bookings ?? []).map((b) => ({
    ...b,
    doctorNotes: ((b as unknown as { doctorNotes?: BookingNote[] }).doctorNotes ?? []),
  })),
)

const bookingsHavingNotes = computed(() => bookingsWithNotes.value.filter((b) => b.doctorNotes.length > 0))

function formatDate(value: string | Date): string {
  return new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}

onMounted(() => {
  void fetchPatient(patientId)
})
</script>

<template>
  <div class="w-full p-4 md:p-8">
    <NuxtLink to="/admin/patients" class="text-sm font-medium text-primary hover:underline">← All patients</NuxtLink>
    <div class="mt-2 flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-2.5">
        <h1 class="text-2xl font-semibold tracking-tight text-foreground" data-testid="page-title">
          {{ currentPatient?.name ?? 'Patient' }}
        </h1>
        <span
          v-if="isDeleted"
          class="inline-flex items-center rounded-full bg-destructive/10 px-2.5 py-0.5 text-xs font-semibold text-destructive"
          data-testid="patient-deleted-badge"
        >
          {{ currentPatient?.anonymizedAt ? 'Personal data erased' : 'Deleted account' }}
        </span>
        <span
          v-if="deletionPending"
          class="inline-flex items-center rounded-full bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold text-amber-700"
          data-testid="patient-deletion-requested-badge"
        >
          Deletion requested {{ formatDate(currentPatient!.deletionRequestedAt!) }}
        </span>
      </div>
      <Button
        v-if="currentPatient && canDeletePatient && !isDeleted"
        variant="outline"
        size="sm"
        class="gap-2 text-xs font-semibold text-destructive border-destructive/30 hover:bg-destructive/10 hover:text-destructive"
        data-testid="detail-delete-patient"
        @click="deleteOpen = true"
      >
        <Trash2 class="size-3.5" />
        {{ deletionPending ? 'Approve Deletion Request' : 'Delete Patient Account' }}
      </Button>
    </div>
    <p v-if="error" class="mt-4 text-sm text-destructive">{{ error }}</p>

    <div v-if="loading && !currentPatient" class="mt-6 grid gap-2">
      <Skeleton v-for="i in 4" :key="i" class="h-14 w-full" />
    </div>

    <div v-else-if="currentPatient" class="mt-6 grid gap-6">
      <Card>
        <CardContent class="flex items-center gap-4 p-6">
          <Avatar class="size-16">
            <AvatarImage :src="currentPatient.photo || undefined" :alt="currentPatient.name" />
            <AvatarFallback class="text-xl">{{ currentPatient.name.slice(0, 1).toUpperCase() }}</AvatarFallback>
          </Avatar>
          <div>
            <p class="text-sm text-muted-foreground">{{ currentPatient.email }}</p>
            <p class="text-sm text-muted-foreground">{{ currentPatient.phone ?? 'No phone' }}</p>
            <p class="text-xs text-muted-foreground">Registered {{ formatDate(currentPatient.createdAt) }}</p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Booking history</CardTitle>
        </CardHeader>
        <CardContent class="p-0">
          <p v-if="currentPatient.bookings.length === 0" class="px-6 py-8 text-center text-sm text-muted-foreground">
            No bookings yet.
          </p>
          <div v-else class="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Doctor</TableHead>
                  <TableHead>Service</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow v-for="b in currentPatient.bookings" :key="b.id">
                  <TableCell>{{ formatDate(b.date) }} · {{ b.startTime }}</TableCell>
                  <TableCell>{{ b.doctorName ?? 'Unassigned' }}</TableCell>
                  <TableCell>{{ b.service }}</TableCell>
                  <TableCell><Badge>{{ b.status }}</Badge></TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Card v-if="bookingsHavingNotes.length > 0">
        <CardHeader>
          <CardTitle>Doctor Notes</CardTitle>
          <p class="mt-1 text-xs text-muted-foreground">Visible to doctors and admin only.</p>
        </CardHeader>
        <CardContent class="grid gap-5">
          <div v-for="b in bookingsHavingNotes" :key="b.id">
            <p class="text-sm font-semibold text-foreground">
              {{ formatDate(b.date) }} · {{ b.startTime }} — {{ b.doctorName ?? 'Unassigned' }}
            </p>
            <div class="mt-2 grid gap-2.5">
              <div
                v-for="n in b.doctorNotes"
                :key="n.id"
                class="rounded-xl border border-border/70 bg-muted/20 p-3.5"
                :data-testid="`admin-note-${n.id}`"
              >
                <p class="text-xs font-semibold text-foreground">{{ n.doctorName }}</p>
                <p class="mt-0.5 text-[11px] text-muted-foreground">{{ formatDate(n.createdAt) }}</p>
                <p class="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-foreground">{{ n.content }}</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Payment history</CardTitle>
        </CardHeader>
        <CardContent class="p-0">
          <p v-if="currentPatient.payments.length === 0" class="px-6 py-8 text-center text-sm text-muted-foreground">
            No payments yet.
          </p>
          <div v-else class="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Reference</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow v-for="p in currentPatient.payments" :key="p.id">
                  <TableCell>{{ formatDate(p.createdAt) }}</TableCell>
                  <TableCell>{{ p.amount }} {{ p.currency }}</TableCell>
                  <TableCell><Badge>{{ p.status }}</Badge></TableCell>
                  <TableCell class="max-w-[160px] truncate">{{ p.gatewayReference ?? '—' }}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>

    <DeletePatientDialog
      v-model:open="deleteOpen"
      :patient="currentPatient"
      :deleting="deleting"
      :error="deleteError"
      @confirm="confirmDelete"
    />
  </div>
</template>
