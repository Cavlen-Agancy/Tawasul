<script setup lang="ts">
definePageMeta({
  layout: 'admin',
  middleware: ['auth', 'admin-only'],
})
</script>

<template>
  <BlogCreateWizard />
</template>
