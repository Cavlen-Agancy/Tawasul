<script setup lang="ts">
import {
  CalendarDays,
  CreditCard,
  LogOut,
  Menu as MenuIcon,
  User,
} from 'lucide-vue-next'
import { usePatientCopy } from '~/lib/patient-copy'

const { c, locale, dir } = usePatientCopy()

// The patient area follows the site language (Arabic RTL by default), so the
// document direction is driven by the shared locale instead of being forced.
useHead({
  htmlAttrs: {
    dir: dir.value,
    lang: locale.value,
  },
})

const { logout, user } = useAuth()
const route = useRoute()

const mobileNavOpen = ref(false)

const navItems = computed(() => [
  { label: c.value.layout.appointments, to: '/dashboard/appointments', icon: CalendarDays, dataTestId: 'nav-appointments' },
  { label: c.value.layout.payments, to: '/dashboard/payments', icon: CreditCard, dataTestId: 'nav-payments' },
  { label: c.value.layout.profile, to: '/dashboard/profile', icon: User, dataTestId: 'nav-profile' },
])

const isActive = (to: string) => route.path.startsWith(to)
</script>

<template>
  <div :dir="dir" :lang="locale" class="flex h-screen bg-background text-start">
    <aside class="hidden w-[240px] shrink-0 border-e border-border bg-muted lg:flex lg:flex-col">
      <div class="flex h-full flex-col">
        <div class="flex h-16 items-center border-b border-border px-4">
          <NuxtLink to="/" class="flex items-center text-lg font-semibold">
            {{ c.layout.brand }}
          </NuxtLink>
        </div>

        <nav class="flex-1 space-y-1 p-4" :aria-label="c.layout.navAria">
          <NuxtLink
            v-for="item in navItems"
            :key="item.to"
            :to="item.to"
            :data-testid="item.dataTestId"
            class="flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors duration-150"
            :class="isActive(item.to)
              ? 'bg-primary/10 text-primary'
              : 'text-muted-foreground hover:bg-secondary hover:text-foreground'"
          >
            <component :is="item.icon" class="size-5" />
            {{ item.label }}
          </NuxtLink>
        </nav>

        <div class="border-t border-border p-4">
          <div class="mb-3 flex items-center justify-between gap-3">
            <div class="flex items-center gap-3 min-w-0">
              <Avatar class="size-10 shrink-0">
                <AvatarImage :src="user?.photo" :alt="user?.name" />
                <AvatarFallback class="text-base">{{ user?.name?.slice(0, 1).toUpperCase() }}</AvatarFallback>
              </Avatar>
              <div class="min-w-0">
                <p class="truncate text-sm font-semibold text-foreground">{{ user?.name }}</p>
                <p class="truncate text-xs text-muted-foreground">{{ user?.email }}</p>
              </div>
            </div>
            <ThemeToggle size="sm" />
          </div>
          <div class="flex items-center justify-between gap-2">
            <button
              type="button"
              class="flex flex-1 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-destructive transition-colors duration-150 hover:bg-destructive/10"
              data-testid="nav-logout"
              @click="logout()"
            >
              <LogOut class="size-5" />
              {{ c.layout.logout }}
            </button>
            <LocaleToggle size="sm" />
          </div>
        </div>
      </div>
    </aside>

    <main class="flex min-w-0 flex-1 flex-col overflow-auto">
      <header class="flex h-16 shrink-0 items-center justify-between border-b border-border bg-card px-4 lg:hidden">
        <NuxtLink to="/" class="flex items-center text-lg font-semibold">
          {{ c.layout.brand }}
        </NuxtLink>
        <div class="flex items-center gap-2">
          <LocaleToggle size="sm" />
          <ThemeToggle size="sm" />
          <button
            type="button"
            class="flex h-10 w-10 items-center justify-center rounded-2xl text-foreground transition-colors duration-150 hover:bg-secondary"
            :aria-expanded="mobileNavOpen"
            :aria-label="c.layout.openNav"
            @click="mobileNavOpen = !mobileNavOpen"
          >
            <MenuIcon class="size-5" />
          </button>
        </div>
      </header>

      <nav
        v-if="mobileNavOpen"
        class="flex flex-col gap-1 border-b border-border bg-card px-4 py-4 lg:hidden"
      >
        <div class="flex h-full flex-col">
          <NuxtLink
            v-for="item in navItems"
            :key="item.to"
            :to="item.to"
            :data-testid="`mobile-${item.dataTestId}`"
            class="flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium"
            :class="isActive(item.to) ? 'text-primary' : 'text-muted-foreground'"
          >
            <component :is="item.icon" class="size-5" />
            {{ item.label }}
          </NuxtLink>
          <button
            type="button"
            class="flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-destructive"
            data-testid="mobile-nav-logout"
            @click="logout()"
          >
            <LogOut class="size-5" />
            {{ c.layout.logout }}
          </button>
        </div>
      </nav>

      <div class="flex-1 overflow-auto">
        <div class="p-4 pb-24 md:p-8 lg:pb-8">
          <Toaster />
          <slot />
        </div>
      </div>

      <nav class="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-border bg-card/95 py-2 backdrop-blur lg:hidden">
        <NuxtLink
          v-for="item in navItems"
          :key="item.to"
          :to="item.to"
          :data-testid="`mobile-${item.dataTestId}`"
          class="flex min-w-[64px] flex-1 flex-col items-center gap-1 py-1 text-[11px] font-medium"
          :class="isActive(item.to) ? 'text-primary' : 'text-muted-foreground'"
        >
          <component :is="item.icon" class="size-5" />
          <span>{{ item.label }}</span>
        </NuxtLink>
      </nav>
    </main>
  </div>
</template>
