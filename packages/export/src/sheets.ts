import type { HomeLayout } from './messages.ts'

export function homeSheets<T>(pages: T[], layout: HomeLayout): (T | null)[][] {
  if (layout === 'fit') return pages.map((page) => [page])
  const at = (index: number) => pages[index] ?? null
  if (layout === 'twoUp') {
    return Array.from({ length: Math.ceil(pages.length / 2) }, (_, sheet) => [
      at(sheet * 2),
      at(sheet * 2 + 1),
    ])
  }
  const count = Math.ceil(pages.length / 4) * 4
  return Array.from({ length: count / 2 }, (_, side) =>
    side % 2 ? [at(side), at(count - 1 - side)] : [at(count - 1 - side), at(side)],
  )
}
