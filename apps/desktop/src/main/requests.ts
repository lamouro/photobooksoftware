import { ipcMain, type IpcMainInvokeEvent, type WebContents } from 'electron'
import type { Guard } from '@photobook/core'
import { isLocal } from './files.ts'

type Guards<A extends unknown[]> = { [K in keyof A]: Guard<A[K]> }

export function handle<A extends unknown[]>(
  channel: string,
  guards: Guards<A>,
  work: (sender: WebContents, ...values: A) => unknown,
): void {
  ipcMain.handle(channel, (event: IpcMainInvokeEvent, ...values: unknown[]) => {
    if (!isLocal(event.senderFrame?.url ?? '')) throw new Error('Unknown sender')
    const fits =
      values.length === guards.length && guards.every((guard, index) => guard(values[index]))
    if (!fits) throw new Error(`${channel} was asked with the wrong values`)
    return work(event.sender, ...(values as A))
  })
}
