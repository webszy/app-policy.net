import { z } from 'zod'
import { Issue } from '../model.ts'

const percent = z.int().min(0).max(100)
export const budgetConfig = z.strictObject({
  minimumRemainingPercent: percent.default(30),
  safetyBufferPercent: percent.default(5),
  maxConcurrentAgents: z.literal(1).default(1),
  unknownBudgetPolicy: z.literal('pause').default('pause')
})
export function dispatchPolicy(
  config = budgetConfig.parse({}),
  minimum: string | number = config.minimumRemainingPercent
) {
  const minimumRemainingPercent = percent.parse(
    typeof minimum === 'string'
      ? Number(
          z
            .string()
            .regex(/^\d{1,3}$/)
            .parse(minimum)
        )
      : minimum
  )
  const stopDispatchPercent = minimumRemainingPercent + config.safetyBufferPercent
  if (stopDispatchPercent > 100) throw new Issue('budget_threshold_out_of_range')
  return { ...config, minimumRemainingPercent, stopDispatchPercent }
}
export type DispatchPolicy = ReturnType<typeof dispatchPolicy>
const windowSchema = z.object({
  usedPercent: percent,
  windowDurationMins: z.int().positive().nullish(),
  resetsAt: z.int().nonnegative().nullish()
})
const bucket = z.object({
  limitId: z.string().min(1).nullish(),
  normalModelSlug: z.string().min(1).nullish(),
  primary: windowSchema.nullish(),
  secondary: windowSchema.nullish(),
  individualLimit: z.object({ remainingPercent: percent, resetsAt: z.int().nonnegative() }).nullish(),
  rateLimitReachedType: z.string().min(1).nullish(),
  spendControlReached: z.boolean().nullish()
})
const full = z.object({
  accountId: z.string().min(1).nullish(),
  ordinaryUsageAllowed: z.boolean().nullish(),
  rateLimits: z.unknown(),
  rateLimitsByLimitId: z.record(z.string(), z.unknown()).nullish()
})
type Window = {
  limitId: string
  window: 'primary' | 'secondary' | 'individualLimit'
  usedPercent: number
  remainingPercent: number
  windowDurationMins: number | null
  resetsAt: number | null
}
const at = () => new Date().toISOString()
export type Reading = {
  at: string
  source: 'read' | 'updated'
  windows: Window[]
  remainingPercent: number | null
  reason: 'budget_threshold' | 'account_usage_blocked' | 'budget_unknown' | null
  detail: string | null
}
export function requiresBudgetPublication(reading: Reading | null | undefined) {
  return (
    !!reading &&
    (reading.reason === 'budget_unknown' ||
      (reading.remainingPercent === null
        ? reading.reason === 'account_usage_blocked'
        : reading.remainingPercent <= 30))
  )
}
function unknown(detail: string, source: Reading['source'] = 'read'): Reading {
  return { at: at(), source, windows: [], remainingPercent: null, reason: 'budget_unknown', detail }
}
// The server labels some quota aliases with their normal model. The default/account view
// always applies. Keep unlabelled buckets conservatively when relevance cannot be excluded.
function relevant(alias: string | undefined, key: string, model: string | null) {
  const slug = (s: string) => s.replace(/^(?:codex|openai)\//, '')
  return !model || !alias || key === 'codex' || slug(alias) === slug(model) || slug(key) === slug(model)
}
type MeterIdentity = { defaultId: string; aliases: Map<string, string> }
function measure(
  response: z.output<typeof full>,
  model: string | null,
  threshold: number,
  meters: MeterIdentity,
  sparse = false
): Reading {
  const base = bucket.parse(response.rateLimits)
  if (!sparse) {
    meters.defaultId = base.limitId ?? 'codex'
    meters.aliases.clear()
  }
  const buckets: [string, z.infer<typeof bucket>][] = []
  function add(key: string, value: unknown, isDefault: boolean) {
    const b = bucket.parse(value)
    if (b.limitId && b.limitId !== key) throw new Issue('budget_bucket_identity')
    if (b.normalModelSlug) meters.aliases.set(key, b.normalModelSlug)
    if (isDefault || relevant(meters.aliases.get(key), key, model)) buckets.push([key, b])
    else if (b.individualLimit || b.spendControlReached || b.rateLimitReachedType?.startsWith('workspace_'))
      buckets.push([
        key,
        {
          individualLimit: b.individualLimit,
          spendControlReached: b.spendControlReached,
          rateLimitReachedType: b.rateLimitReachedType?.startsWith('workspace_')
            ? b.rateLimitReachedType
            : null
        }
      ])
  }
  const baseId = base.limitId ?? meters.defaultId
  add(baseId, base, baseId === meters.defaultId)
  for (const [key, value] of Object.entries(response.rateLimitsByLimitId ?? {})) {
    add(key, value, false)
  }
  const windows = new Map<string, Window>()
  let blocked = response.ordinaryUsageAllowed === false
  let missing = !sparse && response.ordinaryUsageAllowed === null
  for (const [limitId, b] of buckets) {
    blocked ||= !!b.rateLimitReachedType || b.spendControlReached === true
    if (!b.primary && !b.secondary && !b.individualLimit && !sparse) missing = true
    for (const window of ['primary', 'secondary', 'individualLimit'] as const) {
      const w = b[window]
      if (!w) continue
      const usedPercent = 'usedPercent' in w ? w.usedPercent : 100 - w.remainingPercent
      const row: Window = {
        limitId,
        window,
        usedPercent,
        remainingPercent: 100 - usedPercent,
        windowDurationMins: 'windowDurationMins' in w ? (w.windowDurationMins ?? null) : null,
        resetsAt: w.resetsAt ?? null
      }
      // A read carrying an already expired window is not evidence of a replenished allowance.
      if (row.resetsAt !== null && row.resetsAt <= Math.floor(Date.now() / 1000)) missing = true
      const key = JSON.stringify([limitId, window, row.windowDurationMins, row.resetsAt])
      const previous = windows.get(key)
      if (!previous || previous.usedPercent < usedPercent) windows.set(key, row)
    }
  }
  const list = [...windows.values()]
  const remaining = list.length ? Math.min(...list.map((w) => w.remainingPercent)) : null
  const reason = blocked
    ? 'account_usage_blocked'
    : remaining !== null && remaining <= threshold
      ? 'budget_threshold'
      : missing || (!sparse && !list.length)
        ? 'budget_unknown'
        : null
  return {
    at: at(),
    source: sparse ? 'updated' : 'read',
    windows: list,
    remainingPercent: reason === 'budget_unknown' ? null : remaining,
    reason,
    detail:
      reason === 'budget_unknown'
        ? response.ordinaryUsageAllowed === null
          ? 'ordinary_usage_unknown'
          : 'missing_or_expired_windows'
        : null
  }
}

export type BudgetEvent = (method: string, params: unknown) => void
export interface BudgetSource {
  readonly model?: string | null
  read(): Promise<unknown>
  listen(listener: BudgetEvent): () => void
}
export class BudgetGuard {
  readonly policy: DispatchPolicy
  private source: BudgetSource
  private model: string | null
  private owner: string | null = null
  private meters: MeterIdentity = { defaultId: 'codex', aliases: new Map() }
  private revision = 0
  private cleanRevision = -1
  private off: () => void
  latest: Reading | null = null
  stopped: Reading | null = null
  publicationStop: Reading | null = null
  updates = 0
  constructor(source: BudgetSource, policy: DispatchPolicy, model: string | null = null) {
    this.source = source
    this.policy = policy
    this.model = model
    this.off = source.listen((method, params) => {
      if (method === 'account/rateLimits/updated') {
        this.revision++
        this.updates++
        try {
          const update = measure(
            full.parse(params),
            this.source.model ?? this.model,
            policy.stopDispatchPercent,
            this.meters,
            true
          )
          this.observe(update)
        } catch {
          this.observe(unknown('invalid_budget_notification', 'updated'))
        }
      } else if (method === 'account/updated' || method === 'connection/closed') {
        this.revision++
        if (method === 'connection/closed') this.observe(unknown('app_server_disconnected'))
        else if (this.latest && !this.owner) this.observe(unknown('account_identity_unavailable'))
      }
    })
  }
  close() {
    this.off()
  }
  private observe(reading: Reading) {
    if (reading.reason) this.stopped ??= reading
    if (requiresBudgetPublication(reading)) this.publicationStop ??= reading
  }
  // Call synchronously immediately before publishing a claim or sending turn/start.
  assertDispatch() {
    if (this.stopped || !this.latest || this.cleanRevision !== this.revision)
      throw new Issue(this.stopped?.reason ?? 'budget_refresh_required')
  }
  async check(): Promise<Reading> {
    try {
      for (let i = 0; i < 3; i++) {
        const rev = this.revision
        const raw = full.parse(await this.source.read())
        if (this.owner && raw.accountId !== this.owner) throw new Issue('budget_account_changed')
        this.owner ??= raw.accountId ?? null
        this.latest = measure(
          raw,
          this.source.model ?? this.model,
          this.policy.stopDispatchPercent,
          this.meters
        )
        this.observe(this.latest)
        if (rev === this.revision) {
          this.cleanRevision = rev
          return this.latest
        }
        if (this.stopped) return this.latest
      }
      throw new Issue('budget_updates_during_reads')
    } catch (e) {
      this.latest = unknown(e instanceof Issue ? e.code : 'invalid_budget_response')
      this.observe(this.latest)
      return this.latest
    }
  }
}
