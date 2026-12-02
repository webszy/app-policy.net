import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { AppServer } from '../agent/app-server.ts'
import { BudgetGuard, dispatchPolicy } from '../agent/budget.ts'
import { Issue } from '../model.ts'
import { configuration } from '../sources/apple/charts.ts'

async function main() {
  const { values } = parseArgs({
    options: { config: { type: 'string' }, 'until-remaining': { type: 'string' } }
  })
  const cwd = process.env.INIT_CWD ?? process.cwd()
  const { options } = await configuration(
    values.config ? resolve(cwd, values.config) : fileURLToPath(new URL('../../config', import.meta.url))
  )
  const policy = dispatchPolicy(options.budget, values['until-remaining'])
  const server = new AppServer(cwd)
  const guard = new BudgetGuard(server, policy)
  try {
    const reading = await guard.check()
    console.log(
      JSON.stringify(
        { policy, reading, dispatchAllowed: !guard.stopped, stop: guard.stopped, updates: guard.updates },
        null,
        2
      )
    )
    if (guard.stopped) process.exitCode = 2
  } finally {
    guard.close()
    server.close()
  }
}
main().catch((e) => {
  console.error(JSON.stringify({ error: e instanceof Issue ? e.code : 'invalid_budget_options_or_config' }))
  process.exitCode = 1
})
