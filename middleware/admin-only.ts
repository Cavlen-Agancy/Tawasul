export default defineNuxtRouteMiddleware(async () => {
  const { isLoggedIn, user, fetchMe } = useAuth()
  if (!isLoggedIn.value || !user.value) {
    await fetchMe()
  }
  if (!isLoggedIn.value || !user.value) {
    return navigateTo('/login', { redirectCode: 302 })
  }
  if (user.value.accountType !== 'ADMIN') {
    return navigateTo(dashboardFor(user.value.accountType), { redirectCode: 302 })
  }
})

function dashboardFor(accountType?: string): string {
  switch (accountType) {
    case 'PATIENT':
      return '/dashboard'
    case 'DOCTOR':
      return '/doctor'
    case 'STAFF':
    case 'ADMIN':
      return '/admin'
    default:
      return '/login'
  }
}
