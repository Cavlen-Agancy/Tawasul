export default defineNuxtPlugin(() => {
  const { initLocale } = useLocale()
  initLocale()
})
