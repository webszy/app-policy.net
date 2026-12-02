import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { compareBlocks } from '../quality.ts'
import { decode } from '../extract.ts'
import { hash, Issue } from '../model.ts'
import { withStorefront } from '../network.ts'
import { executePlans, faithful } from '../agent/execution.ts'
import { makeSnapshot } from '../agent/snapshot.ts'
import { fetchLegal, readLegalPage, renderLegalPage } from '../fetcher/legal.ts'
import type { RunOptions } from '../discovery/process.ts'
import { readLegalFront, type Dataset } from '../storage/legal.ts'
import { currentObservations, type AppRecord } from '../validators/legal.ts'

export async function compareLegal(db: Dataset, apps: AppRecord[], o: RunOptions) {
  const results = []
  for (const app of apps) {
    const observations = currentObservations(app)
    const task = await db.readAgentTask(app)
    for (const url of new Set(observations.map((row) => row.source_url))) {
      const identity = { app_id: app.app_id, storefront: app.storefront, source_url: url }
      try {
        const grant = o.grants.find((g) => g.url === url)
        if (!grant) throw new Issue('document_permission_unverified')
        const work = task?.pages.find((p) => p.source_url === url)
        const saved = observations.filter((row) => row.source_url === url)
        const batch = work?.attempts.findLast(
          (a) =>
            a.files.length === saved.length &&
            saved.every((row) => a.results.some((r) => r.content_hash === row.content_hash)) &&
            a.passed
        )
        if (batch) {
          const run = await withStorefront(app.storefront, async () => {
            let page = await readLegalPage(grant, o)
            const mode = batch.mode ?? work?.snapshot?.mode ?? 'static'
            if (mode === 'rendered') {
              if (!o.browser) throw new Issue('browser_not_approved')
              makeSnapshot(page, app, url, 'static', grant.document_base_url)
              page = await renderLegalPage(page, grant, o)
            }
            return executePlans(makeSnapshot(page, app, url, mode, grant.document_base_url), batch.plans)
          })
          const hashesMatch = run.every((x, i) => x.result.content_hash === batch.results[i].content_hash)
          const metadataMatches = run.every((x) => {
            const file = db.docs.get(x.result.content_hash)
            return (
              file &&
              saved.some(
                (row) =>
                  row.content_hash === x.result.content_hash &&
                  row.slot === x.doc.slot &&
                  row.document_type === x.doc.document_type &&
                  JSON.stringify(row.included_types) === JSON.stringify(x.doc.included_types)
              ) &&
              (file.source_url !== url ||
                (file.title === x.doc.title &&
                  file.language === x.doc.language &&
                  file.effective_date === x.doc.effective_date &&
                  file.last_updated_date === x.doc.last_updated_date))
            )
          })
          results.push({
            ...identity,
            method: 'agent_plan',
            hashes_match: hashesMatch,
            metadata_matches: metadataMatches,
            status:
              hashesMatch && metadataMatches && run.every((x) => faithful(x.result))
                ? 'matched'
                : 'needs_review',
            source_blocks: run.reduce((n, x) => n + x.result.source_blocks, 0),
            unmatched_blocks: run.reduce((n, x) => n + x.result.unmatched_blocks, 0)
          })
          continue
        }
        const { docs, page } = await withStorefront(app.storefront, () =>
          fetchLegal(grant, app.document_language, o)
        )
        const texts = []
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
