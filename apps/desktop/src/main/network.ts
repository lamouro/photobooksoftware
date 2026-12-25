import { session } from 'electron'
import { isLocal } from './files.ts'
import { mayLeave } from './addresses.ts'

export function guardNetwork(isOffline: () => boolean): void {
  const { defaultSession } = session
  defaultSession.setSpellCheckerLanguages([])
  defaultSession.setPermissionRequestHandler((_contents, _permission, answer) => answer(false))
  defaultSession.setPermissionCheckHandler(() => false)
  defaultSession.webRequest.onBeforeRequest(({ url }, answer) =>
    answer({
      cancel: !isLocal(url) && !url.startsWith('file:') && (isOffline() || !mayLeave(url)),
    }),
  )
  globalThis.fetch = (input, init) =>
    defaultSession.fetch(input instanceof URL ? input.href : input, init)
}
