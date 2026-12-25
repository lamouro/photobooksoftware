import type { Id, SizeId } from '@photobook/core'
import type { NotOpened, OpenReply } from './books.ts'

export type RecentBook = {
  id: Id
  title: string
  size: SizeId
  pages: number
  openedAt: number
  missing: boolean
  cover: string | null
}
export type HomeState = { books: RecentBook[]; problem: NotOpened | null }
export type ChangedBook = 'done' | 'incomplete' | 'open' | 'missing' | 'full' | 'failed'

export const homeChannels = {
  state: 'home:state',
  open: 'home:open',
  rename: 'home:rename',
  duplicate: 'home:duplicate',
  showInFolder: 'home:show-in-folder',
  remove: 'home:remove',
  find: 'home:find',
  sample: 'home:sample',
  showHelp: 'home:show-help',
  changed: 'home:changed',
} as const

export type HomeBridge = {
  state: () => Promise<HomeState>
  open: (id: Id) => Promise<OpenReply>
  rename: (id: Id, title: string) => Promise<ChangedBook>
  duplicate: (id: Id) => Promise<ChangedBook>
  showInFolder: (id: Id) => Promise<void>
  remove: (id: Id) => Promise<void>
  find: (id: Id) => Promise<OpenReply | null>
  sample: () => Promise<OpenReply>
  showHelp: (page: string | null) => Promise<void>
  onChange: (work: () => void) => () => void
}
