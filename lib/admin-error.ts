const SENSITIVE = /(postgres|database|password|secret|prisma|connect|econn|stack|socket)/i

/** Keeps actionable server copy while hiding infrastructure details. */
export function cleanAdminMessage(raw: string | null | undefined, fallback: string): string {
  const value = raw?.trim()
  if (!value || value.length > 160) return fallback
  if (SENSITIVE.test(value)) return fallback
  return value
}
