import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { compareBlocks } from '../quality.ts'
import { decode } from '../extract.ts'
import { hash, Issue } from '../model.ts'
import { withStorefront } from '../network.ts'
import { fetchLegal } from '../fetcher/legal.ts'
import type { RunOptions } from '../discovery/process.ts'
import { readLegalFront, type Dataset } from '../storage/legal.ts'
import { currentObservations, type AppRecord } from '../validators/legal.ts'

export async function compareLegal(db: Dataset, apps: AppRecord[], o: RunOptions) {
  const results = []
  for (const app of apps) {
    const observations = currentObservations(app)
    for (const url of new Set(observations.map((row) => row.source_url))) {
      const identity = { app_id: app.app_id, storefront: app.storefront, source_url: url }
      try {
        const grant = o.grants.find((g) => g.url === url)
        if (!grant) throw new Issue('document_permission_unverified')
        const { docs, page } = await withStorefront(app.storefront, () =>
          fetchLegal(grant, app.document_language, o)
        )
        const saved = observations.filter((row) => row.source_url === url),
          texts = []
        let metadataMatches = true
        for (const row of saved) {
          const file = readLegalFront(
              await readFile(join(db.root, 'documents', row.content_hash + '.md'), 'utf8')
            ),
            live = docs.find((d) => d.slot === row.slot)
          texts.push(file.body)
          metadataMatches &&=
            !!live &&
            live.document_type === row.document_type &&
            live.title === file.front.title &&
            live.effective_date === file.front.effective_date &&
            live.last_updated_date === file.front.last_updated_date
        }
        const raw = decode(page),
          html = /html/i.test(page.headers['content-type'] ?? '') || /^\s*(?:<!doctype html|<html)/i.test(raw)
        const blocks = compareBlocks(raw, html, texts.join('\n'))
        const hashesMatch =
          docs.length === saved.length &&
          docs.every((d) => saved.some((r) => r.slot === d.slot && r.content_hash === hash(d.body)))
        results.push({
          ...identity,
          status:
            hashesMatch && metadataMatches && blocks.source_blocks > 0 && !blocks.unmatched_blocks
              ? 'matched'
              : 'needs_review',
          hashes_match: hashesMatch,
          metadata_matches: metadataMatches,
          ...blocks
        })
      } catch (e) {
        results.push({
          ...identity,
          status: 'needs_review',
          reason: e instanceof Issue ? e.code : 'comparison_failed'
        })
      }
    }
  }
  return { checked: results.length, matched: results.filter((r) => r.status === 'matched').length, results }
}
