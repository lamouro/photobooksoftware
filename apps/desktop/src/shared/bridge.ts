export const channels = { version: 'app:version' } as const

export type Bridge = {
  version: () => Promise<string>
}
