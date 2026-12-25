import { type Book, bookProblem, isBook } from '@photobook/core'

export type Upgrade = (book: unknown) => unknown

export const upgrades: Upgrade[] = []

export function readBook({ format, book }: { format: number; book: unknown }, steps: Upgrade[]) {
  const upgraded = steps.slice(format - 1).reduce((older, step) => step(older), book)
  if (!isBook(upgraded)) throw new Error('A value is missing or out of range')
  const problem = bookProblem(upgraded)
  if (problem) throw new Error(problem)
  return upgraded satisfies Book
}
