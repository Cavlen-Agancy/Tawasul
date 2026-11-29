<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    size?: 'sm' | 'default'
  }>(),
  {
    size: 'default',
  },
)

const { locale, toggleLocale, t } = useLocale()

// Show the language the button switches TO, mirroring the theme toggle.
const targetLabel = computed(() => (locale.value === 'ar' ? 'EN' : 'ع'))
</script>

<template>
  <button
    type="button"
    class="relative inline-flex items-center justify-center rounded-2xl border border-border/70 bg-card/60 p-2 text-xs font-bold text-foreground/80 backdrop-blur-sm transition-all duration-200 hover:border-border hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring active:scale-95"
    :class="[props.size === 'sm' ? 'h-9 w-9' : 'h-10 w-10']"
    :title="t('locale.switch')"
    :aria-label="t('locale.switch')"
    data-testid="locale-toggle"
    @click="toggleLocale"
  >
    {{ targetLabel }}
  </button>
</template>
