import type { TextLayout } from '@photobook/text'
import { words } from './words.ts'

export function noticesFor(layout: TextLayout | null): { isBad: boolean; message: string }[] {
  const problems = layout?.problems ?? []
  const has = (kind: string) => problems.some((problem) => problem.kind === kind)
  const missing = problems.flatMap((problem) =>
    problem.kind === 'missing' ? [problem.character] : [],
  )
  return [
    ...(has('unsupported') ? [{ isBad: true, message: words.unsupported }] : []),
    ...(missing.length
      ? [{ isBad: true, message: words.missing(missing.slice(0, 5).join(' ')) }]
      : []),
    ...(has('emoji') ? [{ isBad: false, message: words.emoji }] : []),
  ]
}
