import type { ModelId, Usage } from './models.ts'

export type Picture = { bytes: Uint8Array; width: number; height: number }
export type Part = { text: string } | { picture: Picture }
export type Question = {
  system: string
  parts: Part[]
  schema: Record<string, unknown>
  effort: 'low' | 'medium'
  mostTokens: number
}
export type Reply = { usage: Usage[] | null } & (
  { ending: 'answered'; value: unknown } | { ending: 'declined' | 'unclear' }
)

export type Problem =
  | 'noKey'
  | 'wrongKey'
  | 'notAllowed'
  | 'noCredit'
  | 'tooMany'
  | 'busy'
  | 'noConnection'
  | 'offline'
  | 'noModel'
  | 'refused'

export class ProviderError extends Error {
  readonly problem: Problem
  readonly wait: number | null
  readonly mayRetry: boolean

  constructor(problem: Problem, { wait = null, mayRetry = false }: Partial<ProviderError> = {}) {
    super(`AI service: ${problem}`)
    this.name = 'ProviderError'
    this.problem = problem
    this.wait = wait
    this.mayRetry = mayRetry
  }
}

export type Provider = {
  ask: (model: ModelId, question: Question) => Promise<Reply>
  test: (model: ModelId) => Promise<Usage[]>
  models: () => Promise<ModelId[]>
}

export function readJson(text: string | undefined): { value: unknown } | null {
  try {
    return { value: JSON.parse(text ?? '') }
  } catch {
    return null
  }
}
