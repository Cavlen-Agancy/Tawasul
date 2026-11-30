<script setup lang="ts">
import { z } from 'zod'
import { getApiMessage } from '~/lib/api'
import { usePatientCopy } from '~/lib/patient-copy'

definePageMeta({ layout: 'default' })

const { c } = usePatientCopy()
const { t } = useLocale()

useHead(() => ({ title: t('meta.resetTitle') }))
const route = useRoute()

const newPassword = ref('')
const confirmPassword = ref('')
const error = ref('')
const success = ref(false)
const submitting = ref(false)

function buildSchema() {
  return z
    .object({
      newPassword: z.string().min(8, c.value.auth.passwordMin),
      confirmPassword: z.string(),
    })
    .refine((v) => v.newPassword === v.confirmPassword, {
      path: ['confirmPassword'],
      message: c.value.auth.passwordsMismatch,
    })
}

function issueFor(field: string): string | undefined {
  const parsed = buildSchema().safeParse({
    newPassword: newPassword.value,
    confirmPassword: confirmPassword.value,
  })
  if (!parsed.success) {
    return parsed.error.issues.find((i) => i.path[0] === field)?.message
  }
  return undefined
}

async function onSubmit() {
  error.value = ''
  const parsed = buildSchema().safeParse({
    newPassword: newPassword.value,
    confirmPassword: confirmPassword.value,
  })
  if (!parsed.success) return

  const token = route.query.token
  if (typeof token !== 'string' || !token) {
    error.value = c.value.auth.invalidLink
    return
  }

  submitting.value = true
  try {
    await $fetch('/api/auth/reset-password', {
      method: 'POST',
      body: { token, newPassword: newPassword.value },
    })
    success.value = true
    setTimeout(() => navigateTo('/login'), 2000)
  } catch (e) {
    error.value = getApiMessage(e, c.value.auth.invalidLink)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <div class="flex w-full justify-center px-4 py-12 lg:py-20">
    <Card class="w-full max-w-[440px] p-6 sm:p-8">
      <CardHeader class="p-0 pb-6">
        <CardTitle class="text-2xl font-semibold tracking-tight">
          {{ c.auth.resetTitle }}
        </CardTitle>
        <CardDescription class="mt-2 text-sm">
          {{ c.auth.resetSubtitle }}
        </CardDescription>
      </CardHeader>

      <form v-if="!success" class="flex flex-col gap-4" @submit.prevent="onSubmit">
        <div class="flex flex-col gap-1.5">
          <label for="reset-password" class="text-sm font-medium">{{ c.auth.newPassword }}</label>
          <Input
            id="reset-password"
            v-model="newPassword"
            data-testid="reset-password"
            type="password"
            name="newPassword"
            autocomplete="new-password"
            dir="ltr"
            :error="Boolean(issueFor('newPassword'))"
          >
          </Input>
          <p v-if="issueFor('newPassword')" class="text-xs text-destructive">{{ issueFor('newPassword') }}</p>
        </div>

        <div class="flex flex-col gap-1.5">
          <label for="reset-confirm" class="text-sm font-medium">{{ c.auth.confirmPassword }}</label>
          <Input
            id="reset-confirm"
            v-model="confirmPassword"
            data-testid="reset-confirm"
            type="password"
            name="confirmPassword"
            autocomplete="new-password"
            dir="ltr"
            :error="Boolean(issueFor('confirmPassword'))"
          >
          </Input>
          <p v-if="issueFor('confirmPassword')" class="text-xs text-destructive">{{ issueFor('confirmPassword') }}</p>
        </div>

        <p v-if="error" data-testid="reset-error" class="text-sm text-destructive">{{ error }}</p>

        <Button type="submit" data-testid="reset-submit" class="mt-2 w-full" :disabled="submitting">
          {{ submitting ? c.auth.resetSubmitting : c.auth.resetSubmit }}
        </Button>

        <NuxtLink to="/forgot-password" class="text-center text-sm font-semibold text-primary hover:underline">
          {{ c.auth.requestNewLink }}
        </NuxtLink>
      </form>

      <CardContent v-else data-testid="reset-success" class="p-0">
        <p class="text-base font-medium text-success">✓ {{ c.auth.resetDone }}</p>
      </CardContent>
    </Card>
  </div>
</template>
