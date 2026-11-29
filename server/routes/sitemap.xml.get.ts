import { defineEventHandler } from 'h3'
import { prisma } from '~/server/utils/prisma'

function escapeXml(value: string): string {
  return value.replace(/[<>&"']/g, (char) => ({
    '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;',
  })[char]!)
}

export default defineEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const base = String(config.public.appUrl || 'http://localhost:3000').replace(/\/$/, '')
  const posts = await prisma.blogPost.findMany({
    where: { status: 'PUBLISHED' },
    select: { slug: true, updatedAt: true, publishedAt: true },
    orderBy: { publishedAt: 'desc' },
  })

  const urls = [
    { loc: `${base}/`, lastmod: null as string | null },
    { loc: `${base}/blog`, lastmod: null as string | null },
    { loc: `${base}/doctors`, lastmod: null as string | null },
    ...posts.map((post) => ({
      loc: `${base}/blog/${post.slug}`,
      lastmod: (post.updatedAt ?? post.publishedAt ?? new Date(0)).toISOString(),
    })),
  ]

  event.node.res.setHeader('Content-Type', 'application/xml; charset=utf-8')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${escapeXml(u.loc)}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`
})
