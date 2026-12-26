import type { Id } from '@photobook/core'
import { batchCost } from './costs.ts'
import { costOf, type ModelId } from './models.ts'
import { planOf, type Unit } from './plan.ts'
import { type Picture, type Problem, type Provider, ProviderError, type Reply } from './provider.ts'
import type { Suggestion, Task } from './task.ts'

export type SkipReason = 'declined' | 'unclear' | 'unreadable'
export type Skipped = { id: Id; reason: SkipReason }
export type Waiting = { reason: 'tooMany' | 'busy' | 'noConnection'; until: number }
export type RunProgress = { done: number; total: number; waiting: Waiting | null }
export type RunEnding = 'finished' | 'cancelled' | 'limit' | Problem
export type RunResult = { ending: RunEnding; skipped: Skipped[] }

type Options = {
  task: Task
  model: ModelId
  provider: Pick<Provider, 'ask'>
  picture: (id: Id) => Promise<Picture | undefined>
  budget: () => number
  onSpent: (cost: number) => void
  onSuggestions: (suggestions: Suggestion[]) => void
  onProgress: (progress: RunProgress) => void
  signal: AbortSignal
  sleep: (time: number, signal: AbortSignal) => Promise<void>
}
type Batch = { units: Unit[]; isRetry: boolean }

const mostTries = 3
const firstWait = 2000

function smaller(units: Unit[], reason: SkipReason): Unit[][] {
  const [unit] = units
  if (!unit) return []
  if (units.length > 1) {
    if (reason === 'declined') return units.map((each) => [each])
    const half = Math.ceil(units.length / 2)
    return [units.slice(0, half), units.slice(half)]
  }
  if (unit.photoIds.length > 1) {
    return [[{ ...unit, photoIds: unit.photoIds.slice(0, Math.ceil(unit.photoIds.length / 2)) }]]
  }
  return reason === 'declined' ? [] : [units]
}

const waitingFor = (problem: Problem): Waiting['reason'] =>
  problem === 'tooMany' || problem === 'noConnection' ? problem : 'busy'

export async function runTask(options: Options): Promise<RunResult> {
  const { task, model, provider, signal } = options
  const plan = planOf(task)
  const total = plan.batches.reduce((sum, units) => sum + units.length, 0)
  const queue: Batch[] = plan.batches.map((units) => ({ units, isRetry: false }))
  const skipped: Skipped[] = []
  let done = 0

  const report = (waiting: Waiting | null = null) => options.onProgress({ done, total, waiting })
  function skip(units: Unit[], reason: SkipReason): void {
    skipped.push(...units.map(({ id }) => ({ id, reason })))
    done += units.length
  }

  async function askPatiently(units: Unit[], pictures: Map<Id, Picture>): Promise<Reply> {
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await provider.ask(model, plan.question(units, pictures))
      } catch (error) {
        if (!(error instanceof ProviderError) || !error.mayRetry || attempt === mostTries) {
          throw error
        }
        const wait = error.wait ?? firstWait * 2 ** (attempt - 1)
        report({ reason: waitingFor(error.problem), until: Date.now() + wait })
        await options.sleep(wait, signal)
        report()
      }
    }
  }

  async function handle({ units: asked, isRetry }: Batch): Promise<RunEnding | null> {
    const pictures = new Map<Id, Picture>()
    for (const id of asked.flatMap(({ photoIds }) => photoIds)) {
      const picture = await options.picture(id)
      if (picture) pictures.set(id, picture)
    }
    const lost = asked.filter(({ id, photoIds }) => photoIds.includes(id) && !pictures.has(id))
    skip(lost, 'unreadable')
    const units = asked.filter((unit) => !lost.includes(unit))
    if (!units.length) return null
    const expected = batchCost(model, plan, units, pictures)
    if (expected > options.budget()) return 'limit'
    const reply = await askPatiently(units, pictures)
    options.onSpent(reply.usage?.reduce((sum, usage) => sum + costOf(usage), 0) ?? expected)
    const found =
      reply.ending === 'answered' ? plan.read(reply.value, units) : new Map<Id, Suggestion[]>()
    done += found.size
    if (found.size) options.onSuggestions([...found.values()].flat())
    const missing = units.filter(({ id }) => !found.has(id))
    const reason = reply.ending === 'declined' ? 'declined' : 'unclear'
    const again = isRetry ? [] : smaller(missing, reason)
    if (again.length) queue.unshift(...again.map((each) => ({ units: each, isRetry: true })))
    else skip(missing, reason)
    return null
  }

  report()
  for (let batch = queue.shift(); batch; batch = queue.shift()) {
    if (signal.aborted) return { ending: 'cancelled', skipped }
    try {
      const ending = await handle(batch)
      if (ending) return { ending, skipped }
    } catch (error) {
      if (signal.aborted) return { ending: 'cancelled', skipped }
      if (error instanceof ProviderError) return { ending: error.problem, skipped }
      throw error
    }
    report()
  }
  return { ending: 'finished', skipped }
}
