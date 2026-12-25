import type { Id } from '@photobook/core'
import type { ImportSummary } from './photos.ts'

export type PhoneProblem = 'noNetwork' | 'blocked' | 'idle' | 'notSaved'
export type PhoneNetwork = { name: string; address: string }
export type PhoneState = {
  link: string | null
  problem: PhoneProblem | null
  networks: PhoneNetwork[]
  address: string | null
  isConnected: boolean
  copied: number
  refused: number
}

export const phoneChannels = {
  receive: 'phone:receive',
  renew: 'phone:renew',
  close: 'phone:close',
  changed: 'phone:changed',
} as const

export type PhoneBridge = {
  receive: (sessionId: Id) => Promise<ImportSummary | null>
  renew: (address: string | null) => Promise<void>
  close: () => Promise<void>
  onChange: (work: (state: PhoneState) => void) => () => void
}
