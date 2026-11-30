import { defineEventHandler } from 'h3'

export default defineEventHandler((event) => {
  const config = useRuntimeConfig()
  const base = String(config.public.appUrl || 'http://localhost:3000').replace(/\/$/, '')
  event.node.res.setHeader('Content-Type', 'text/plain; charset=utf-8')
  event.node.res.setHeader('Cache-Control', 'public, max-age=600')
  return [
    'User-agent: *',
    'Allow: /',
    // Private areas. "$" anchors /doctor so the public /doctors directory stays crawlable.
    'Disallow: /admin',
    'Disallow: /api/',
    'Disallow: /dashboard',
    'Disallow: /doctor$',
    'Disallow: /meeting',
    // Explicit allow wins over a prefix match in crawlers that ignore "$".
    'Allow: /doctors',
    'Allow: /blog',
    '',
    `Sitemap: ${base}/sitemap.xml`,
    '',
  ].join('\n')
})
