<script setup lang="ts">
import { Loader2, Trash2 } from 'lucide-vue-next'

defineProps<{
  open: boolean
  patient: { id: string; name: string; email: string } | null
  deleting?: boolean
  error?: string
}>()

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'confirm'): void
}>()
</script>

<template>
  <Dialog :open="open" @update:open="emit('update:open', $event)">
    <DialogContent class="max-w-md" data-testid="delete-patient-dialog">
      <DialogHeader>
        <DialogTitle>Delete patient account?</DialogTitle>
        <DialogDescription class="text-xs leading-relaxed mt-1">
          <strong class="text-foreground">{{ patient?.name }}</strong>
          <span v-if="patient?.email"> ({{ patient.email }})</span>
          will be deleted and can no longer sign in or book sessions. Their bookings, payments and doctor notes stay in the admin records.
        </DialogDescription>
      </DialogHeader>

      <p v-if="error" class="mt-3 text-xs text-destructive" data-testid="delete-patient-error">
        {{ error }}
      </p>

      <DialogFooter class="mt-4 gap-2">
        <Button type="button" variant="outline" :disabled="deleting" @click="emit('update:open', false)">
          Cancel
        </Button>
        <Button
          variant="destructive"
          class="gap-2"
          data-testid="delete-patient-confirm"
          :disabled="deleting"
          @click="emit('confirm')"
        >
          <Loader2 v-if="deleting" class="size-3.5 animate-spin" />
          <Trash2 v-else class="size-3.5" />
          {{ deleting ? 'Deleting…' : 'Delete Patient Account' }}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
