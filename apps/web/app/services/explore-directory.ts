import type { LocationQuery } from 'vue-router'
import type { ExploreAppSummary, ExploreFacetGroup, ExploreParams } from '~/types/explore'
import { documentNames } from '~/types/explore'
import { listExploreApps } from './explore'

const pageSize = 6
const names = new Intl.Collator('en', { sensitivity: 'base', numeric: true })
const regions = new Intl.DisplayNames(['en'], { type: 'region' })

function groupsFor(apps: ExploreAppSummary[]): ExploreFacetGroup[] {
  function options(values: string[], label = (value: string) => value) {
    const counts = new Map<string, number>()
    for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
    return [...counts].map(([value, count]) => ({ value, label: label(value), count })).sort((a, b) => names.compare(a.label, b.label))
  }
  return [
    { key: 'category', label: 'Categories', all: 'All apps', options: options(apps.flatMap(app => app.category ? [app.category] : [])) },
    { key: 'platform', label: 'Platform', all: 'All platforms', options: options(apps.flatMap(app => app.platforms)) },
    { key: 'region', label: 'Store region', all: 'All regions', options: options(apps.flatMap(app => app.storeRegions), code => /^[A-Z]{2}$/.test(code) ? regions.of(code) ?? code : code) },
    { key: 'document', label: 'Document type', all: 'All documents', options: options(apps.flatMap(app => app.documentTypes), kind => documentNames[kind as keyof typeof documentNames]) },
  ]
}

export async function getExploreApps(raw: LocationQuery, category?: string) {
  const all = await listExploreApps()
  const apps = category ? all.filter(app => app.category === category) : all
  const groups = groupsFor(apps).filter(group => !category || group.key !== 'category')
  const params: ExploreParams = {}
  const text = (key: string) => typeof raw[key] === 'string' ? raw[key].trim() : ''
  for (const group of groups) {
    const option = group.options.find(item => item.value.toLowerCase() === text(group.key).toLowerCase())
    if (option) params[group.key] = option.value
  }
  const keyword = text('q')
  if (keyword) params.q = keyword
  if (text('sort') === 'name-desc') params.sort = 'name-desc'
  const search = keyword.toLowerCase()
  const matches = apps.filter(app => (app.name.toLowerCase().includes(search) || app.developer.toLowerCase().includes(search))
    && (!params.category || params.category === app.category)
    && (!params.platform || app.platforms.includes(params.platform))
    && (!params.region || app.storeRegions.includes(params.region))
    && (!params.document || app.documentTypes.some(kind => kind === params.document)))
  matches.sort((a, b) => names.compare(a.name, b.name) * (params.sort ? -1 : 1) || a.slug.localeCompare(b.slug, 'en'))
  const total = matches.length
  const totalPages = Math.ceil(total / pageSize)
  const requested = /^\d+$/.test(text('page')) ? Number(text('page')) : 1
  const page = Math.max(1, Math.min(totalPages, requested))
  if (page > 1) params.page = String(page)
  const offset = (page - 1) * pageSize
  const otherCategoryNames = category ? [...new Set(all.map(app => app.category).filter(name => name && name !== category))] : []
  return { otherCategoryNames, items: matches.slice(offset, offset + pageSize), total, totalPages, page, pageSize, groups, params, datasetSize: apps.length, demo: apps.some(app => app.isExample) }
}
