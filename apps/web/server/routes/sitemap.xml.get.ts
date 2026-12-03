import { indexablePages, siteOrigin } from '~~/shared/public-site'

export default defineEventHandler(event => {
  setResponseHeader(event, 'Content-Type', 'application/xml; charset=utf-8')
  const urls = indexablePages.map(page => `  <url><loc>${siteOrigin}${page.path}</loc></url>`)
  return ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', ...urls, '</urlset>'].join('\n')
})
