<script setup lang="ts">
definePageMeta({
  layout: 'admin',
  middleware: ['auth', 'admin-only'],
})

const route = useRoute()
const postId = computed(() => String(route.params.id ?? ''))
</script>

<template>
  <BlogEditor :key="postId" mode="edit" :post-id="postId" />
</template>
