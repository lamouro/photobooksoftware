import type { Id } from '@photobook/core'

export function pageAt({ clientX, clientY }: { clientX: number; clientY: number }): Id | null {
  const thumbnail = document
    .elementFromPoint(clientX, clientY)
    ?.closest<HTMLElement>('[data-page-ids]')
  if (!thumbnail) return null
  const [first = null, second] = thumbnail.dataset.pageIds?.split(' ') ?? []
  const { left, width } = thumbnail.getBoundingClientRect()
  return second && clientX > left + width / 2 ? second : first
}
