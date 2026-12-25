import type { Id } from '@photobook/core'
import type { ModelId, Problem, RunProgress, RunResult, Suggestion, Task } from '@photobook/ai'

export type AiChoices = { model: ModelId; limit: number | null; hasAgreed: boolean }
export type AiState = AiChoices & {
  keyEnd: string | null
  spentThisMonth: number
  spentOnBook: number
}
export type AiEstimate = { photos: number; saved: number; cost: number }
export type AiProgress = RunProgress & { suggestions: Suggestion[] }
export type AiResult = RunResult & { suggestions: Suggestion[] }
export type AiRequest = { task: Task; startOver: boolean }
export type PastedKey = 'stored' | 'notAKey' | 'notProtected'
export type AiPage = 'keys' | 'billing'

export const aiChannels = {
  state: 'ai:state',
  change: 'ai:change',
  pasteKey: 'ai:paste-key',
  removeKey: 'ai:remove-key',
  test: 'ai:test',
  models: 'ai:models',
  openPage: 'ai:open-page',
  estimate: 'ai:estimate',
  run: 'ai:run',
  cancel: 'ai:cancel',
  progress: 'ai:progress',
  changed: 'ai:changed',
} as const

export type AiBridge = {
  state: (sessionId: Id | null) => Promise<AiState>
  change: (values: Partial<AiChoices>) => Promise<void>
  pasteKey: () => Promise<PastedKey>
  removeKey: () => Promise<void>
  test: () => Promise<Problem | null>
  models: () => Promise<ModelId[]>
  openPage: (page: AiPage) => Promise<void>
  estimate: (sessionId: Id, request: AiRequest) => Promise<AiEstimate>
  run: (sessionId: Id, request: AiRequest) => Promise<AiResult>
  cancel: (sessionId: Id) => Promise<void>
  onProgress: (work: (progress: AiProgress) => void) => () => void
  onChange: (work: () => void) => () => void
}
