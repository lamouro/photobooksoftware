import { ipcMain, type WebContents } from 'electron'
import type { Guard } from '@photobook/core'
import { isLocal } from './files.ts'

type Guards<A extends unknown[]> = { [K in keyof A]: Guard<A[K]> }

let failed: (channel: string, error: unknown) => void = () => {}

export function onFailedRequest(work: typeof failed): void {
  failed = work
}

export function handle<A extends unknown[]>(
  channel: string,
  guards: Guards<A>,
  work: (sender: WebContents, ...values: A) => unknown,
): void {
  ipcMain.handle(channel, async (event, ...values: unknown[]) => {
    if (!isLocal(event.senderFrame?.url ?? '')) throw new Error('Unknown sender')
    const fits =
      values.length === guards.length && guards.every((guard, index) => guard(values[index]))
    if (!fits) throw new Error(`${channel} was asked with the wrong values`)
    try {
      return await work(event.sender, ...(values as A))
    } catch (error) {
      failed(channel, error)
      throw error
    }
  })
}
