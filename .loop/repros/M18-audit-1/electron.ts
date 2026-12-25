export type Work = (event: object, ...values: unknown[]) => Promise<unknown>
export const handlers = new Map<string, Work>()
const flipped = (bytes: Buffer): Buffer => Buffer.from(bytes.map((byte) => byte ^ 0x5a))
const madeUpKey = ['sk', 'ant', 'made-up-for-tests-only-0000-wxyz'].join('-')

export const electron = () => ({
  ipcMain: { handle: (channel: string, work: Work) => handlers.set(channel, work) },
  BrowserWindow: { getAllWindows: () => [] },
  clipboard: { readText: () => madeUpKey },
  shell: {},
  safeStorage: {
    isAsyncEncryptionAvailable: () => Promise.resolve(true),
    encryptStringAsync: (text: string) => Promise.resolve(flipped(Buffer.from(text))),
    decryptStringAsync: (bytes: Buffer) =>
      Promise.resolve({ result: flipped(bytes).toString(), shouldReEncrypt: false }),
  },
})

