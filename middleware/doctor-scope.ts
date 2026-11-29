/**
 * Keeps the Doctor panel limited to the doctor's own calendar and session
 * access. Role verification stays in `doctor-only`; this middleware only
 * narrows which Doctor-panel pages are reachable.
 */
export default defineNuxtRouteMiddleware((to) => {
  const { user } = useAuth()
  if (user.value?.accountType !== 'DOCTOR') return

  const path = to.path
  const allowed = path === '/doctor'
    || path === '/doctor/calendar'
    || path.startsWith('/doctor/session/')

  if (!allowed) {
    return navigateTo('/doctor/calendar', { redirectCode: 302 })
  }
})
