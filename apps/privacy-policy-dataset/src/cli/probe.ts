// Diagnostics only. No app payload or chart ranks leave memory; all endpoints and sizes are fixed.
import { resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { z } from 'zod'
import { Network, safeTransport } from '../network.ts'
import { feedUrl, parseFeed, parseLookup } from '../sources/apple/charts.ts'
import { Issue } from '../model.ts'
import { report } from '../store.ts'
const { values } = parseArgs({ options: { dns: { type: 'string' }, output: { type: 'string' } } })
const net = new Network(
  safeTransport(z.enum(['system', 'public-doh']).parse(values.dns ?? 'system') === 'public-doh'),
  3200
)
const results: Record<string, unknown>[] = []
async function probe(url: string, inspect: (json: unknown) => Record<string, unknown>) {
  const at = new Date().toISOString()
  try {
    const p = await net.read(url, (u) => u === url)
    const raw = JSON.parse(p.bytes.toString('utf8'))
    results.push({ url, at, http_status: p.status, ...inspect(raw) })
  } catch (e) {
    results.push({ url, at, outcome: e instanceof Issue ? e.code : 'invalid_source_response' })
  }
}
for (const country of ['us', 'cn'] as const) {
  for (const chart of ['top-free', 'top-paid'] as const) {
    for (const category of ['all-apps', '6002']) {
      const task = { storefront: country, device: 'iphone' as const, chart, category },
        limit = category === 'all-apps' ? 10 : 2,
        u = feedUrl(task, limit)
      await probe(u, (raw) => {
        const entries = parseFeed(raw, task, u, limit)
        return {
          parsed: true,
          count: entries.length,
          storefront: country,
          chart,
          category,
          first_rank: entries[0]?.rank,
          last_rank: entries.at(-1)?.rank,
          device_field_present: false,
          fields:
            category === 'all-apps'
              ? Object.keys(
                  z
                    .object({ feed: z.object({ results: z.array(z.record(z.string(), z.unknown())) }) })
                    .parse(raw).feed.results[0]
                ).sort()
              : null
        }
      })
    }
  }
  const id = '6444915884',
    u = `https://itunes.apple.com/lookup?id=${id}&country=${country}`
  await probe(u, (raw) => {
    const m = parseLookup(raw, id, country, u)
    return {
      parsed: true,
      storefront: country,
      matched_app_id: true,
      matched_storefront: true,
      currency: m.currency,
      fields: Object.keys(
        z.object({ results: z.array(z.record(z.string(), z.unknown())) }).parse(raw).results[0]
      ).sort(),
      missing_metadata_fields: Object.entries(m)
        .filter(([, v]) => v === null)
        .map(([k]) => k)
    }
  })
}
await probe('https://itunes.apple.com/WebObjects/MZStoreServices.woa/ws/genres?id=36', (raw) => ({
  parsed: true,
  root_keys: Object.keys(z.record(z.string(), z.unknown()).parse(raw))
}))
const diagnostics = { purpose: 'interface verification only', results }
if (values.output) await report(resolve(process.env.INIT_CWD ?? process.cwd(), values.output), diagnostics)
console.log(JSON.stringify(diagnostics, null, 2))
