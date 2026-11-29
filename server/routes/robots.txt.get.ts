import { defineEventHandler } from 'h3'

export default defineEventHandler((event) => {
  const config = useRuntimeConfig()
  const base = String(config.public.appUrl || 'http://localhost:3000').replace(/\/$/, '')
  event.node.res.setHeader('Content-Type', 'text/plain; charset=utf-8')
  return [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin',
    'Disallow: /api/admin',
    'Disallow: /dashboard',
    'Disallow: /doctor',
    'Disallow: /meeting',
    `Sitemap: ${base}/sitemap.xml`,
    '',
  ].join('\n')
})
