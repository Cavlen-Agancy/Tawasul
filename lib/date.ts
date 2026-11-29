/** Stable, locale-independent date label for admin surfaces. */
export function formatAdminDate(value: string | null): string {
  if (!value) return 'Not published'
  return new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
}
