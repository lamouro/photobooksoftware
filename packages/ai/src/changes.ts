import type { Paragraph, Run } from '@photobook/core'
import { fieldMark } from './plan.ts'

export type TextChange = { from: number; to: number; text: string }

const mostCompared = 4_000_000

const wordsAndSpaces = (text: string): string[] =>
  text.match(/\s+|[\p{L}\p{M}\p{N}’']+|[^\s\p{L}\p{M}\p{N}’']/gu) ?? []

const lengthOf = (words: string[]): number => words.join('').length

function commonLengths(before: string[], after: string[]): Uint32Array[] {
  const rows = Array.from({ length: before.length + 1 }, () => new Uint32Array(after.length + 1))
  for (let a = before.length - 1; a >= 0; a -= 1) {
    for (let b = after.length - 1; b >= 0; b -= 1) {
      rows[a]![b] =
        before[a] === after[b]
          ? rows[a + 1]![b + 1]! + 1
          : Math.max(rows[a + 1]![b]!, rows[a]![b + 1]!)
    }
  }
  return rows
}

function segmentChanges(before: string, after: string, offset: number): TextChange[] {
  const old = wordsAndSpaces(before)
  const next = wordsAndSpaces(after)
  let start = 0
  while (start < old.length && start < next.length && old[start] === next[start]) start += 1
  let end = 0
  while (
    end < Math.min(old.length, next.length) - start &&
    old.at(-1 - end) === next.at(-1 - end)
  ) {
    end += 1
  }
  const from = old.slice(start, old.length - end)
  const to = next.slice(start, next.length - end)
  let at = offset + lengthOf(old.slice(0, start))
  if (from.length * to.length > mostCompared) {
    return [{ from: at, to: at + lengthOf(from), text: to.join('') }]
  }
  const rows = commonLengths(from, to)
  const changes: TextChange[] = []
  let a = 0
  let b = 0
  let open: TextChange | null = null
  while (a < from.length || b < to.length) {
    if (a < from.length && from[a] === to[b]) {
      at += from[a]!.length
      a += 1
      b += 1
      open = null
      continue
    }
    if (!open) {
      open = { from: at, to: at, text: '' }
      changes.push(open)
    }
    if (b >= to.length || (a < from.length && rows[a + 1]![b]! >= rows[a]![b + 1]!)) {
      at += from[a]!.length
      open.to = at
      a += 1
    } else {
      open.text += to[b]
      b += 1
    }
  }
  return changes
}

export function changesBetween(before: string, after: string): TextChange[] {
  const segments = after.split(fieldMark)
  let offset = 0
  return before.split(fieldMark).flatMap((segment, index) => {
    const changes = segmentChanges(segment, segments[index] ?? '', offset)
    offset += segment.length + fieldMark.length
    return changes
  })
}

export const paragraphText = ({ runs }: Paragraph): string =>
  runs.map((run) => ('text' in run ? run.text : fieldMark)).join('')

const lengthOfRun = (run: Run): number => ('text' in run ? run.text.length : 1)

function cut(runs: Run[], from: number, to: number): Run[] {
  let at = 0
  return runs.flatMap((run): Run[] => {
    const start = at
    at += lengthOfRun(run)
    if (at <= from || start >= to) return []
    if (!('text' in run)) return [run]
    return [{ ...run, text: run.text.slice(Math.max(0, from - start), to - start) }]
  })
}

function lookAt(runs: Run[], offset: number): Pick<Run, 'look'> {
  let at = 0
  const run = runs.find((each) => (at += lengthOfRun(each)) > offset) ?? runs.at(-1)
  return run?.look ? { look: run.look } : {}
}

export function changeParagraph(paragraph: Paragraph, changes: TextChange[]): Paragraph {
  const { runs } = paragraph
  const inserted = ({ from, text }: TextChange): Run[] =>
    text ? [{ text, ...lookAt(runs, from) }] : []
  const next: Run[] = []
  let at = 0
  for (const change of changes) {
    next.push(...cut(runs, at, change.from), ...inserted(change))
    at = change.to
  }
  next.push(...cut(runs, at, Infinity))
  return { ...paragraph, runs: next }
}
