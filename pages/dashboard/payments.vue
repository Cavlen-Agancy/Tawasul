<script setup lang="ts">
import { CreditCard, ReceiptText } from 'lucide-vue-next'
import type { PaymentRecord } from '~/modules/patient/composables/types'
import { usePatientCopy } from '~/lib/patient-copy'
import { formatClock, formatLongDate } from '~/lib/datetime'

definePageMeta({
  layout: 'patient-layout',
  middleware: ['auth', 'patient-only'],
})

const { payments, isLoading, error, fetchPayments } = usePatientDashboard()
const { c, locale } = usePatientCopy()

function formatDate(iso: string): string {
  return formatLongDate(iso, locale.value)
}

function formatTime(iso: string): string {
  const d = new Date(iso)
  return formatClock(
    `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
    locale.value,
  )
}

function formatAmount(amount: number, currency: string): string {
  const value = Number(amount).toFixed(2)
  return locale.value === 'ar' ? `${value} ${currency}` : `${currency} ${value}`
}

function statusLabel(status: string): string {
  return c.value.common.paymentStatus[status] ?? status
}

function doctorName(p: PaymentRecord): string {
  const name = p.booking.doctorName
  return name && name !== 'Unknown Doctor' ? name : c.value.payments.unassigned
}

const totals = computed(() => {
  let paid = 0
  let refunded = 0
  for (const p of payments.value) {
    if (p.status === 'SUCCESS') paid += Number(p.amount)
    if (p.status === 'REFUNDED') refunded += Number(p.amount)
  }
  return { paid, refunded, currency: payments.value[0]?.currency ?? 'EGP' }
})

const badgeVariant: Record<string, 'default' | 'success' | 'pending' | 'failed' | 'cancelled'> = {
  SUCCESS: 'success',
  PENDING: 'pending',
  FAILED: 'failed',
  REFUNDED: 'cancelled',
}

onMounted(fetchPayments)
</script>

<template>
  <div>
    <h1 class="text-2xl font-semibold tracking-tight text-foreground" data-testid="page-title">
      {{ c.payments.title }}
    </h1>
    <p class="mt-1 text-sm text-muted-foreground">{{ c.payments.subtitle }}</p>

    <p v-if="error" class="mt-4 text-sm text-destructive">{{ error }}</p>

    <div v-if="isLoading" class="mt-6 space-y-3">
      <Skeleton v-for="i in 4" :key="i" class="h-14 w-full" />
    </div>

    <div v-else-if="payments.length === 0" class="mt-6">
      <Card class="flex flex-col items-center justify-center gap-3 p-10 text-center" data-testid="payments-empty">
        <CreditCard class="size-10 text-muted-foreground" />
        <p class="text-sm font-medium text-foreground">{{ c.payments.empty }}</p>
        <p class="max-w-sm text-sm text-muted-foreground">{{ c.payments.emptyHint }}</p>
      </Card>
    </div>

    <template v-else>
      <div class="mt-6 grid gap-3 sm:grid-cols-2" data-testid="payments-totals">
        <Card class="p-4">
          <p class="text-xs font-medium text-muted-foreground">{{ c.payments.totalPaid }}</p>
          <p class="mt-1 text-xl font-semibold tabular-nums text-foreground">
            {{ formatAmount(totals.paid, totals.currency) }}
          </p>
        </Card>
        <Card class="p-4">
          <p class="text-xs font-medium text-muted-foreground">{{ c.payments.totalRefunded }}</p>
          <p class="mt-1 text-xl font-semibold tabular-nums text-foreground">
            {{ formatAmount(totals.refunded, totals.currency) }}
          </p>
        </Card>
      </div>

      <div class="mt-6 overflow-hidden rounded-2xl border border-border bg-card">
        <div class="hidden md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{{ c.payments.date }}</TableHead>
                <TableHead>{{ c.payments.doctor }}</TableHead>
                <TableHead>{{ c.payments.service }}</TableHead>
                <TableHead>{{ c.payments.amount }}</TableHead>
                <TableHead>{{ c.payments.status }}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              <TableRow v-for="p in payments" :key="p.id" data-testid="payment-row">
                <TableCell>{{ formatDate(p.createdAt) }} · {{ formatTime(p.createdAt) }}</TableCell>
                <TableCell>{{ doctorName(p) }}</TableCell>
                <TableCell>{{ p.booking.service }}</TableCell>
                <TableCell class="tabular-nums">{{ formatAmount(p.amount, p.currency) }}</TableCell>
                <TableCell>
                  <Badge :variant="badgeVariant[p.status] ?? 'default'">
                    {{ statusLabel(p.status) }}
                  </Badge>
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </div>

        <div class="divide-y divide-border md:hidden">
          <div v-for="p in payments" :key="p.id" class="p-4" data-testid="payment-card">
            <div class="flex items-center justify-between gap-2">
              <p class="font-semibold text-foreground">{{ p.booking.service }}</p>
              <Badge :variant="badgeVariant[p.status] ?? 'default'">{{ statusLabel(p.status) }}</Badge>
            </div>
            <p class="mt-1 text-sm text-muted-foreground">{{ doctorName(p) }}</p>
            <p class="text-sm text-muted-foreground">{{ formatDate(p.createdAt) }}</p>
            <p class="mt-2 text-base font-semibold tabular-nums text-foreground">{{ formatAmount(p.amount, p.currency) }}</p>
          </div>
        </div>
      </div>

      <p class="mt-4 flex items-start gap-2 text-xs text-muted-foreground">
        <ReceiptText class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>{{ c.payments.refundNote }}</span>
      </p>
    </template>
  </div>
</template>
