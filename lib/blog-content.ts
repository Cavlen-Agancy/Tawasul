export type BlogBlock =
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; items: string[] }

/** Plain-text article representation. No HTML is accepted or produced. */
export function parseBlogBody(body: string): BlogBlock[] {
  const blocks: BlogBlock[] = []
  let paragraph: string[] = []
  let list: string[] = []

  const flush = () => {
    if (list.length) {
      blocks.push({ type: 'list', items: list })
      list = []
    }
    if (paragraph.length) {
      blocks.push({ type: 'paragraph', text: paragraph.join(' ') })
      paragraph = []
    }
  }

  for (const rawLine of body.replace(/\r\n/g, '\n').split('\n')) {
    const line = rawLine.trim()
    if (!line) {
      flush()
      continue
    }
    if (line.startsWith('## ')) {
      flush()
      blocks.push({ type: 'heading', text: line.slice(3).trim() })
      continue
    }
    if (line.startsWith('- ')) {
      if (paragraph.length) flush()
      list.push(line.slice(2).trim())
      continue
    }
    if (list.length) flush()
    paragraph.push(line)
  }
  flush()
  return blocks
}

export function readingMinutes(body: string): number {
  const words = body.trim().split(/\s+/).filter(Boolean).length
  return Math.max(1, Math.ceil(words / 200))
}

/**
 * Deterministic Arabic → Latin mapping for URL slugs. It is intentionally
 * simple and stable: routing only accepts ASCII, so any script we cannot map
 * is dropped and the caller supplies an opaque fallback.
 */
const ARABIC_TO_LATIN: Record<string, string> = {
  'ا': 'a', 'أ': 'a', 'إ': 'i', 'آ': 'a', 'ب': 'b', 'ت': 't', 'ث': 'th',
  'ج': 'j', 'ح': 'h', 'خ': 'kh', 'د': 'd', 'ذ': 'dh', 'ر': 'r', 'ز': 'z',
  'س': 's', 'ش': 'sh', 'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': 'a',
  'غ': 'gh', 'ف': 'f', 'ق': 'q', 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n',
  'ه': 'h', 'و': 'w', 'ي': 'y', 'ى': 'a', 'ة': 'a', 'ء': '', 'ئ': 'i',
  'ؤ': 'u', 'ـ': '', 'پ': 'p', 'چ': 'ch', 'ژ': 'zh', 'گ': 'g',
}

/**
 * Produces a lowercase ASCII slug from any title. Returns an empty string when
 * nothing can be mapped; the server then uses a stable opaque fallback.
 */
export function slugifyBlogTitle(title: string): string {
  const normalized = title.normalize('NFKD').replace(/\p{M}/gu, '')
  let ascii = ''
  for (const character of normalized) {
    ascii += ARABIC_TO_LATIN[character] ?? character.toLowerCase()
  }
  return ascii
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100)
    .replace(/-+$/g, '')
}
