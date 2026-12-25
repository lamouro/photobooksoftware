import type { Id } from '@photobook/core'
import { costOf, type ModelId } from './models.ts'
import { type Plan, planOf, type Unit } from './plan.ts'
import type { Picture, Question } from './provider.ts'
import type { Task } from './task.ts'

type Size = { width: number; height: number }

export const longestSide = 1024
const patch = 28
const charactersPerToken = 3
const formatTokens = 300

function smallSize({ width, height }: Size): Size {
  const scale = Math.min(1, longestSide / Math.max(width, height))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

const pictureTokens = (size: Size): number => {
  const { width, height } = smallSize(size)
  return Math.ceil(width / patch) * Math.ceil(height / patch)
}
const textTokens = (text: string): number => Math.ceil(text.length / charactersPerToken)

const promptTokens = ({ system, schema, parts }: Question): number =>
  parts.reduce(
    (sum, part) => sum + ('text' in part ? textTokens(part.text) : pictureTokens(part.picture)),
    formatTokens + textTokens(system) + textTokens(JSON.stringify(schema)),
  )

export function batchCost(
  model: ModelId,
  plan: Plan,
  units: Unit[],
  pictures: ReadonlyMap<Id, Picture>,
): number {
  const input = promptTokens(plan.question(units, pictures))
  return costOf({ model, input, output: plan.expectedTokens(units) })
}

export function estimateCost(
  model: ModelId,
  task: Task,
  sizeOf: (id: Id) => Size | undefined,
): number {
  const plan = planOf(task)
  return plan.batches.reduce((sum, units) => {
    const pictures = new Map(
      units.flatMap(({ photoIds }) =>
        photoIds.flatMap((id) => {
          const size = sizeOf(id)
          return size ? [[id, { ...size, bytes: new Uint8Array() }] as const] : []
        }),
      ),
    )
    return sum + batchCost(model, plan, units, pictures)
  }, 0)
}
