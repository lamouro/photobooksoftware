import type { Id } from '@photobook/core'
import type { ImportSummary } from './photos.ts'

export type GoogleProblem =
  | 'offline'
  | 'noInternet'
  | 'noKey'
  | 'wrongKey'
  | 'apiOff'
  | 'noPhotosAccount'
  | 'declined'
  | 'closedEarly'
  | 'expired'
  | 'signInEnded'
  | 'revoked'
  | 'notProtected'
  | 'busy'
  | 'failed'
export type GoogleStage = 'signIn' | 'choose' | 'download'
export type GoogleState = { idEnd: string | null; hasSecret: boolean; isSignedIn: boolean }
export type GooglePasted = 'id' | 'secret' | 'both' | 'neither' | 'notProtected'
export type GooglePage = 'project' | 'api' | 'audience' | 'client' | 'access'
export type GoogleResult = { problem: GoogleProblem | null; summary: ImportSummary }

export const googleChannels = {
  state: 'google:state',
  paste: 'google:paste',
  removeKey: 'google:remove-key',
  test: 'google:test',
  signOut: 'google:sign-out',
  openPage: 'google:open-page',
  add: 'google:add',
  openAgain: 'google:open-again',
  cancel: 'google:cancel',
  stage: 'google:stage',
  changed: 'google:changed',
} as const

export type GoogleBridge = {
  state: () => Promise<GoogleState>
  paste: () => Promise<GooglePasted>
  removeKey: () => Promise<boolean>
  test: () => Promise<GoogleProblem | null>
  signOut: () => Promise<boolean>
  openPage: (page: GooglePage) => Promise<void>
  add: (sessionId: Id) => Promise<GoogleResult>
  openAgain: () => Promise<void>
  cancel: () => Promise<void>
  onStage: (work: (stage: GoogleStage) => void) => () => void
  onChange: (work: () => void) => () => void
}
