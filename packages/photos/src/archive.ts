import { openPromise } from 'yauzl'

const mostEntries = 10_000
const largestPart = 128 * 1024 ** 2
const largestWhole = 512 * 1024 ** 2

export async function readArchive(
  path: string,
  isWanted: (name: string) => boolean,
): Promise<Record<string, Uint8Array<ArrayBuffer>>> {
  const zip = await openPromise(path, { autoClose: false })
  try {
    const parts: [string, Uint8Array<ArrayBuffer>][] = []
    let seen = 0
    let whole = 0
    for await (const entry of zip.eachEntry()) {
      seen += 1
      if (seen > mostEntries) throw new Error('Too many parts')
      if (!isWanted(entry.fileName)) continue
      whole += entry.uncompressedSize
      if (entry.uncompressedSize > largestPart || whole > largestWhole)
        throw new Error('A part is too large')
      const bytes = new Uint8Array(entry.uncompressedSize)
      let at = 0
      for await (const chunk of await zip.openReadStreamPromise(entry)) {
        bytes.set(chunk as Uint8Array, at)
        at += (chunk as Uint8Array).length
      }
      parts.push([entry.fileName, bytes])
    }
    return Object.fromEntries(parts)
  } finally {
    zip.close()
  }
}
