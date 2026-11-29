/** Parses a positive integer query parameter, falling back when absent/invalid. */
export function positiveInt(value: unknown, fallback: number): number {
  const parsed = Number.parseInt(String(value ?? ''), 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

/**
 * Compact page list with ellipses, e.g. 1 … 4 5 6 … 12.
 * The returned sequence never exceeds `maxVisible` entries.
 */
export function paginationWindow(
  current: number,
  totalPages: number,
  maxVisible = 7,
): Array<number | 'ellipsis'> {
  const total = Math.max(1, Math.floor(totalPages))
  const page = Math.min(Math.max(1, Math.floor(current) || 1), total)
  const max = Math.max(5, Math.floor(maxVisible))
  if (total <= max) return Array.from({ length: total }, (_, index) => index + 1)

  // Reserve two slots for the outer pages and up to two for ellipses.
  const inner = Math.max(1, max - 4)
  let start = page - Math.floor(inner / 2)
  let end = start + inner - 1
  if (end > total - 1) {
    end = total - 1
    start = end - inner + 1
  }
  if (start < 2) {
    start = 2
    end = start + inner - 1
  }

  const pages: Array<number | 'ellipsis'> = [1]
  if (start > 2) pages.push('ellipsis')
  for (let value = start; value <= end; value += 1) pages.push(value)
  if (end < total - 1) pages.push('ellipsis')
  pages.push(total)
  return pages
}
