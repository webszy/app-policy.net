import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'
import { EventEmitter } from 'node:events'
import { z } from 'zod'
import { Issue } from '../model.ts'
import type { BudgetEvent, BudgetSource } from './budget.ts'

type Method =
  | 'initialize'
  | 'config/read'
  | 'account/rateLimits/read'
  | 'thread/start'
  | 'turn/start'
  | 'thread/unsubscribe'
type Pending = { resolve: (r: unknown) => void; reject: (e: Issue) => void }
const startupOverrides = [
  'web_search="disabled"',
  'features.apps=false',
  'features.plugins=false',
  'features.hooks=false',
  'features.shell_tool=false',
  'features.unified_exec=false',
  'features.browser_use=false',
  'features.multi_agent=false',
  'features.multi_agent_v2=false',
  'features.image_generation=false',
  'project_doc_max_bytes=0'
]
const envelope = z.object({
  type: z.literal('agentMessage'),
  text: z.string(),
  phase: z.string().nullish()
})
const answerSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['request'],
  properties: { request: { type: 'string', description: 'One serialized collector JSON tool request.' } }
}

// One stdio connection owns the authenticated reads, notifications and ephemeral model turns.
// Only the methods in Method can be initiated. Server requests (including approvals) are rejected.
export class AppServer implements BudgetSource {
  private process?: ChildProcessWithoutNullStreams
  private ready?: Promise<void>
  private closed = false
  private events = new EventEmitter()
  private pending = new Map<number, Pending>()
  private sequence = 0
  private mcpServers: string[] = []
  private provider: string | null = null
  model: string | null = null
  private cwd: string
  constructor(cwd: string) {
    this.cwd = cwd
  }
  listen(fn: BudgetEvent) {
    this.events.on('message', fn)
    return () => {
      this.events.off('message', fn)
    }
  }
  private disconnect() {
    if (this.closed) return
    this.closed = true
    for (const p of this.pending.values()) p.reject(new Issue('app_server_disconnected'))
    this.pending.clear()
    this.events.emit('message', 'connection/closed', null)
  }
  private write(message: unknown) {
    if (this.closed || !this.process) throw new Issue('app_server_disconnected')
    this.process.stdin.write(JSON.stringify(message) + '\n')
  }
  private rpc(method: Method, params: unknown) {
    const id = ++this.sequence
    return new Promise<unknown>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id)
        reject(new Issue('app_server_timeout'))
      }, 25_000)
      this.pending.set(id, {
        resolve: (value) => {
          clearTimeout(timer)
          resolve(value)
        },
        reject: (error) => {
          clearTimeout(timer)
          reject(error)
        }
      })
      try {
        this.write({ id, method, params })
      } catch {
        this.pending.get(id)?.reject(new Issue('app_server_disconnected'))
        this.pending.delete(id)
      }
    })
  }
  private async connect() {
    const child = (this.process = spawn(
      'codex',
      ['app-server', '--listen', 'stdio://', ...startupOverrides.flatMap((c) => ['-c', c])],
      { cwd: this.cwd, stdio: ['pipe', 'pipe', 'pipe'] }
    ))
    child.stderr.resume() // Never persist account configuration, tokens or page data from server diagnostics.
    child.on('error', () => this.disconnect())
    child.on('exit', () => this.disconnect())
    child.stdin.on('error', () => this.disconnect())
    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })
    lines.on('close', () => this.disconnect())
    lines.on('line', (line) => {
      if (this.closed) return
      try {
        const m = JSON.parse(line)
        if (m.method && m.id !== undefined) {
          this.write({ id: m.id, error: { code: -32601, message: 'Unsupported server request' } })
        } else if (m.method) this.events.emit('message', m.method, m.params)
        else {
          const p = this.pending.get(m.id)
          this.pending.delete(m.id)
          if (m.error) p?.reject(new Issue('app_server_rpc_error'))
          else p?.resolve(m.result)
        }
      } catch {
        this.close()
      }
    })
    await this.rpc('initialize', {
      clientInfo: { name: 'legal_collector', version: '1' },
      capabilities: { experimentalApi: true }
    })
    this.write({ method: 'initialized' })
    const { config } = z
      .object({
        config: z.object({
          model: z.string().nullish(),
          model_provider: z.string().nullish(),
          mcp_servers: z.record(z.string(), z.unknown()).nullish()
        })
      })
      .parse(await this.rpc('config/read', { cwd: this.cwd, includeLayers: false }))
    this.provider = config.model_provider ?? null
    this.model = config.model ?? null
    this.mcpServers = Object.keys(config.mcp_servers ?? {})
  }
  async read() {
    this.ready ??= this.connect()
    await this.ready
    return this.rpc('account/rateLimits/read', {
      excludeResetCreditDetails: true,
      supportsLunaReserve: false
    })
  }
  async start(instructions: string) {
    const result = z
      .object({
        thread: z.object({ id: z.string(), ephemeral: z.literal(true) }),
        model: z.string().min(1),
        modelProvider: z.string().min(1),
        sandbox: z.object({ type: z.literal('readOnly'), networkAccess: z.literal(false).optional() })
      })
      .parse(
        await this.rpc('thread/start', {
          cwd: this.cwd,
          ephemeral: true,
          environments: [],
          sandbox: 'read-only',
          approvalPolicy: 'never',
          allowProviderModelFallback: false,
          model: this.model,
          baseInstructions: instructions,
          config: {
            mcp_servers: Object.fromEntries(this.mcpServers.map((name) => [name, { enabled: false }]))
          }
        })
      )
    if (
      (this.model && result.model !== this.model) ||
      (this.provider && result.modelProvider !== this.provider)
    )
      throw new Issue('budget_model_changed')
    this.model = result.model
    return result.thread.id
  }
  async propose(threadId: string, input: string): Promise<unknown> {
    // Install the listener before sending: item/completed and turn/completed can precede the RPC reply.
    const turns = new Map<string, { text?: string; status?: string }>()
    let id: string | undefined
    const completion = Promise.withResolvers<string>()
    void completion.promise.catch(() => {})
    const complete = () => {
      const turn = id && turns.get(id)
      if (!turn || !turn.status) return
      if (turn.status === 'completed' && turn.text) completion.resolve(turn.text)
      else completion.reject(new Issue('agent_turn_incomplete'))
    }
    const off = this.listen((method, params) => {
      if (method === 'connection/closed') return completion.reject(new Issue('app_server_disconnected'))
      if (method !== 'item/completed' && method !== 'turn/completed') return
      const event = z
        .object({
          threadId: z.string(),
          turnId: z.string().optional(),
          item: z.unknown().optional(),
          turn: z
            .object({ id: z.string(), status: z.string(), items: z.array(z.unknown()).optional() })
            .optional()
        })
        .safeParse(params)
      if (!event.success || event.data.threadId !== threadId) return
      const key = event.data.turn?.id ?? event.data.turnId
      if (!key) return
      const state = turns.get(key) ?? {}
      for (const raw of event.data.turn?.items ?? [event.data.item]) {
        const item = envelope.safeParse(raw)
        if (item.success && (!item.data.phase || item.data.phase === 'final_answer'))
          state.text = item.data.text
      }
      if (event.data.turn) state.status = event.data.turn.status
      turns.set(key, state)
      complete()
    })
    const timer = setTimeout(() => completion.reject(new Issue('agent_turn_timeout')), 180_000)
    try {
      const reply = z.object({ turn: z.object({ id: z.string() }) }).parse(
        await this.rpc('turn/start', {
          threadId,
          input: [{ type: 'text', text: input }],
          outputSchema: answerSchema,
          environments: []
        })
      )
      id = reply.turn.id
      complete()
      const answer = z.object({ request: z.string() }).parse(JSON.parse(await completion.promise))
      return JSON.parse(answer.request)
    } finally {
      off()
      clearTimeout(timer)
    }
  }
  async release(threadId: string) {
    await this.rpc('thread/unsubscribe', { threadId })
  }
  close() {
    this.disconnect()
    const child = this.process
    if (!child || child.exitCode !== null || child.signalCode !== null) return
    child.stdin.end()
    child.kill()
    const fallback = setTimeout(() => child.kill('SIGKILL'), 1500).unref()
    child.once('exit', () => clearTimeout(fallback))
  }
}
