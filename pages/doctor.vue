<script setup lang="ts">
definePageMeta({
  layout: false,
  middleware: ['auth', 'doctor-only', 'doctor-scope'],
  redirect: '/doctor/calendar',
})
</script>

<template>
  <div />
</template>
