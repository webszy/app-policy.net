import { readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { parse } from 'csv-parse/sync'
import { z } from 'zod'
import { Issue } from '../model.ts'
import { chart, deviceScope, discovery, entry, metadataSchema, timestamp, text, url } from '../validators/legal.ts'
import { feedUrl, freezeSnapshot } from './apple/charts.ts'

export const appInput = z
  .strictObject({
    metadata: metadataSchema,
    rights_evidence: url,
    links: z.array(discovery).default([]),
    document_language: text.nullish(),
    metadata_evidence: z.array(url).default([])
  })
  .refine((r) => Boolean(r.metadata.source_url && r.metadata.app_name), 'import requires a source and name')
const chartInput = chart.extend({
  device: z.literal('iphone').default('iphone'),
  source: text,
  source_url: url,
  device_evidence: url.nullable(),
  source_device_scope: deviceScope.optional(),
  rights_evidence: url,
  captured_at: timestamp,
  limit: z.int().min(1).max(100),
  entries: z.array(entry)
})
export type ImportedApp = z.infer<typeof appInput>
export async function readImportRows(path: string): Promise<unknown[]> {
  const fmt = extname(path).toLowerCase(),
    body = (await readFile(path, 'utf8')).replace(/^\uFEFF/, '')
  let rows: unknown[]
  if (fmt === '.json') {
    const parsed = JSON.parse(body)
    rows = Array.isArray(parsed) ? parsed : [parsed]
  } else if (fmt === '.jsonl')
    rows = body
      .split(/\r?\n/)
      .filter((l) => l.trim())
      .map((l) => JSON.parse(l))
  else if (fmt === '.csv') {
    const records: Record<string, string>[] = parse(body, {
      columns: true,
      bom: true,
      skip_empty_lines: true
    })
    rows = records.map((r) => {
      const fields: Record<string, unknown> = {}
      for (const [k, v] of Object.entries(r))
        if (v !== '') {
          if (
            [
              'metadata',
              'entries',
              'links',
              'metadata_evidence',
              'categories',
              'category_ids',
              'supported_languages',
              'supported_devices',
              'price',
              'rating',
              'rating_count',
              'is_free',
              'has_in_app_purchases',
              'limit',
              'rank'
            ].includes(k)
          )
            fields[k] = JSON.parse(v)
          else fields[k] = v
        }
      return fields
    })
  } else throw new Issue('unsupported_import_format')
  return rows
}
export function parseAppInput(row: unknown) {
  if (!row || typeof row !== 'object') throw new Issue('invalid_import')
  if ('metadata' in row) return appInput.parse(row)
  const { rights_evidence, links, document_language, metadata_evidence, ...metadata } = row as Record<string, unknown>
  return appInput.parse({ metadata, rights_evidence, links, document_language, metadata_evidence })
}
export async function readImport(path: string, kind: 'apps' | 'chart') {
  let rows = await readImportRows(path)
  if (kind === 'chart') {
    // CSV/JSONL may represent one snapshot as one row per ranked entry.
    if (rows.length && rows.every((r) => r && typeof r === 'object' && 'rank' in r)) {
      const header = (r: Record<string, unknown>) =>
        Object.fromEntries(Object.entries(r).filter(([k]) => !['rank', 'app_id', 'metadata'].includes(k)))
      const data = rows as Record<string, unknown>[],
        first = header(data[0])
      if (
        data.some(
          (r) =>
            JSON.stringify(chartInput.omit({ entries: true }).parse(header(r))) !==
            JSON.stringify(chartInput.omit({ entries: true }).parse(first))
        )
      )
        throw new Issue('mixed_chart_import')
      rows = [
        { ...first, entries: data.map((r) => ({ rank: r.rank, app_id: r.app_id, metadata: r.metadata })) }
      ]
    }
    return { apps: [], charts: rows.map(raw => {
      const c = chartInput.parse(raw)
      const endpoint = new URL(c.source_url)
      if (['apple-search', 'apple-lookup'].includes(c.source) ||
        (endpoint.hostname === 'itunes.apple.com' && /^\/(search|lookup)\/?$/.test(endpoint.pathname)))
        throw new Issue('unranked_source')
      if (c.source === 'apple-rss' || endpoint.hostname === 'rss.marketingtools.apple.com') {
        if (c.category !== 'all-apps' || c.source_url !== feedUrl(c, c.limit))
          throw new Issue('wrong_chart_identity')
        if (c.source_device_scope !== 'unspecified') throw new Issue('rss_device_scope_unspecified')
      }
      return freezeSnapshot(c)
    }) }
  }
  return {
    charts: [],
    apps: rows.map(parseAppInput)
  }
}
