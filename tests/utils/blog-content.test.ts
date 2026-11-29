import { describe, expect, it } from 'vitest'
import { parseBlogBody, readingMinutes, slugifyBlogTitle } from '~/lib/blog-content'

describe('blog content (safe plain-text representation)', () => {
  it('parses headings, paragraphs and lists without HTML', () => {
    const blocks = parseBlogBody('First paragraph.\n\n## heading\n- one\n- two\n\nLast paragraph.')
    expect(blocks).toEqual([
      { type: 'paragraph', text: 'First paragraph.' },
      { type: 'heading', text: 'heading' },
      { type: 'list', items: ['one', 'two'] },
      { type: 'paragraph', text: 'Last paragraph.' },
    ])
    expect(JSON.stringify(blocks)).not.toContain('<script')
  })

  it('calculates reading time and normalizes slugs', () => {
    expect(readingMinutes('one two three')).toBe(1)
    expect(slugifyBlogTitle('  Hello, World!  ')).toBe('hello-world')
  })

  it('transliterates Arabic and mixed titles deterministically', () => {
    expect(slugifyBlogTitle('مرحبا بالعالم')).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    expect(slugifyBlogTitle('مرحبا بالعالم')).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    expect(slugifyBlogTitle('مرحبا بالعالم')).not.toBe('')
    expect(slugifyBlogTitle('تجربة Test 123')).toBe('tjrba-test-123')
  })

  it('normalizes punctuation, diacritics, whitespace and repeated separators', () => {
    expect(slugifyBlogTitle('  Crème   brûlée—Test!!  ')).toBe('creme-brulee-test')
    expect(slugifyBlogTitle('A---B  ,,,  C')).toBe('a-b-c')
    expect(slugifyBlogTitle('!!! ??? ...')).toBe('')
    expect(slugifyBlogTitle('你好世界')).toBe('')
  })
})
