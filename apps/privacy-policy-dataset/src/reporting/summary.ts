import { dirname, join } from 'node:path'
import { mkdir } from 'node:fs/promises'
import { atomic, optional } from '../store.ts'
import { Dataset } from '../storage/legal.ts'
import {
  currentObservations,
  chartKey,
  snapshotDevice,
  standardEula,
  type AppRecord,
  type DocType,
  type Task
} from '../validators/legal.ts'

const ratio = (n: number, d: number) => ({
  numerator: n,
  denominator: d,
  percent: d ? Number(((100 * n) / d).toFixed(2)) : null
})
const terms: DocType[] = ['terms_of_use', 'terms_of_service', 'user_agreement']
function countBy(values: (string | null)[]) {
  const out: Record<string, number> = Object.create(null)
  for (const v of values) out[v ?? 'unknown'] = (out[v ?? 'unknown'] ?? 0) + 1
  return out
}
export function statistics(db: Dataset, t?: Task) {
  const snap = t?.snapshot_id ? db.snapshots.get(t.snapshot_id) : undefined
  const ranks = snap?.entries ?? [],
    ids = [...new Set(ranks.map((e) => e.app_id))],
    apps = t ? ids.flatMap((id) => db.apps.get(`ios:${id}:${t.storefront}`) ?? []) : [...db.apps.values()]
  // Coverage denominator includes every distinct ranked identity, including unprocessed rows.
  const denominator = t ? ids.length : apps.length
  const count = (test: (a: AppRecord) => boolean) => apps.filter(test).length
  const current = apps.flatMap(currentObservations)
  const hashes = new Set(apps.flatMap((a) => a.observations.map((o) => o.content_hash)))
  const identities = [...new Set(apps.map((a) => a.app_id))],
    devIds = [...new Set(apps.flatMap((a) => (a.developer_id ? [a.developer_id] : [])))]
  const hasPrivacy = (a: AppRecord) => !!a.privacy_policy_url,
    hasTerms = (a: AppRecord) =>
      !!(
        a.terms_of_service_url ||
        a.terms_of_use_url ||
        a.user_agreement_url ||
        currentObservations(a).some(
          (o) =>
            o.document_type === 'combined_legal_document' &&
            o.included_types.some((type) => terms.includes(type))
        )
      )
  const body = (a: AppRecord, types: DocType[]) =>
    currentObservations(a).some((o) => o.included_types.some((type) => types.includes(type)))
  const tracked = apps.flatMap((a) => a.problems),
    allTasks = t ? [t] : [...db.tasks.values()]
  const base = t?.baseline ?? { apps: [], documents: [], developers: [] },
    starts = t ? [t.started_at] : [...apps.map((a) => a.created_at), ...allTasks.map((t) => t.started_at)],
    ends = t ? [t.ended_at] : [...apps.map((a) => a.finished_at), ...allTasks.map((t) => t.ended_at)]
  return {
    scope: t ? 'chart' : 'dataset',
    chart_name: t ? chartKey(t) : null,
    storefront: t?.storefront ?? null,
    chart: t?.chart ?? null,
    requested_device: t?.device ?? null,
    source_device_scope: snap ? snapshotDevice(snap) : null,
    device_evidence: snap?.device_evidence ?? null,
    category: t?.category ?? null,
    snapshot_id: snap?.id ?? null,
    chart_status: t?.status ?? null,
    reason: t?.reason ?? null,
    original_rank_count: t
      ? ranks.length
      : [...db.snapshots.values()].reduce((n, s) => n + s.entries.length, 0),
    unique_ranked_apps: t ? ids.length : null,
    apps: identities.length,
    app_storefronts: apps.length,
    metadata_success: count((a) => a.metadata_status === 'success'),
    new_apps: identities.filter((id) => !base.apps.includes(id)).length,
    duplicate_apps: t
      ? ranks.length - new Set(ranks.filter((e) => !base.apps.includes(e.app_id)).map((e) => e.app_id)).size
      : apps.length - identities.length,
    new_developers: devIds.filter((id) => !base.developers.includes(id)).length,
    developer_website_coverage: ratio(
      count((a) => !!a.developer_website_url),
      denominator
    ),
    app_website_coverage: ratio(
      count((a) => !!a.app_website_url),
      denominator
    ),
    privacy_url_coverage: ratio(count(hasPrivacy), denominator),
    privacy_body_success: ratio(
      count((a) => hasPrivacy(a) && body(a, ['privacy_policy'])),
      count(hasPrivacy)
    ),
    terms_url_coverage: ratio(count(hasTerms), denominator),
    terms_body_success: ratio(
      count((a) => hasTerms(a) && body(a, terms)),
      count(hasTerms)
    ),
    custom_eula_documents: new Set(
      current.filter((o) => o.included_types.includes('custom_eula')).map((o) => o.content_hash)
    ).size,
    apple_standard_eula_references: count((a) =>
      a.links.some((l) => l.field === 'eula_url' && (l.resolved_url ?? l.original_url) === standardEula)
    ),
    markdown_files: hashes.size,
    new_markdown: [...hashes].filter((h) => !base.documents.includes(h)).length,
    duplicate_documents:
      current.length -
      new Set(current.filter((o) => !base.documents.includes(o.content_hash)).map((o) => o.content_hash))
        .size,
    document_versions: apps.reduce((n, a) => n + a.observations.length, 0),
    distinct_document_urls: new Set(current.map((o) => o.source_url)).size,
    languages: countBy([...hashes].map((h) => db.docs.get(h)?.language ?? null)),
    categories: countBy(apps.map((a) => a.primary_category)),
    failed:
      tracked.filter((p) => p.status === 'failed').length +
      allTasks.filter((x) => x.status === 'failed' && !x.snapshot_id).length,
    unsupported: tracked.filter((p) => p.status === 'unsupported').length,
    needs_review: tracked.filter((p) => p.status === 'needs_review').length,
    blocked:
      tracked.filter((p) => p.status === 'blocked').length +
      allTasks.filter((x) => x.status === 'blocked').length,
    chart_states: countBy(allTasks.map((x) => x.status)),
    started_at: starts.filter((s): s is string => !!s).sort()[0] ?? null,
    ended_at:
      ends
        .filter((s): s is string => !!s)
        .sort()
        .at(-1) ?? null
  }
}
export async function writeReports(root: string, db: Dataset, task?: Task) {
  const data = statistics(db, task),
    stem = task
      ? join(root, 'charts', `${chartKey(task)}-${task.snapshot_id ?? 'blocked'}`)
      : join(root, 'collection-summary')
  await mkdir(dirname(stem), { recursive: true })
  const fmt = (v: unknown): string =>
    v === null
      ? '—'
      : typeof v !== 'object'
        ? String(v)
        : 'numerator' in v
          ? `${v.numerator}/${(v as ReturnType<typeof ratio>).denominator} (${(v as ReturnType<typeof ratio>).percent ?? '—'}%)`
          : JSON.stringify(v)
  const md =
    `# ${task ? '榜单 ' + chartKey(task) : '采集汇总'}\n\n覆盖率按不同 App 地区记录计算。榜单分母包含尚未处理的排名身份。正文成功率以发现对应 URL 的 App 地区数为分母。语言按去重文件计数，分类按地区记录计数。失败、受限和待审核分别按问题计数。重复正文按当前来源与地区关联计数，版本包含历史。\n\n| 指标 | 结果 |\n| --- | --- |\n` +
    Object.entries(data)
      .map(([k, v]) => `| ${k} | ${fmt(v)} |\n`)
      .join('')
  for (const [ext, body] of [
    ['json', JSON.stringify(data, null, 2) + '\n'],
    ['md', md]
  ]) {
    const path = stem + '.' + ext
    if ((await optional(path)) !== body) await atomic(path, body)
  }
  return data
}
