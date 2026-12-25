export type PhotoKind = 'jpeg' | 'png' | 'webp' | 'gif' | 'bmp' | 'tiff' | 'avif' | 'heic' | 'raw'
export type OtherKind = 'video' | 'document'

const videoStarts = ['1a45dfa3', '000001ba', '000001b3', '3026b275', '464c5601']
const heicBrands = new Set(['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1'])
const oldMovieBoxes = new Set(['moov', 'mdat', 'wide', 'free', 'skip'])

export const isRaw = (bytes: Buffer): boolean =>
  boxKind(bytes) === 'raw' || (isTiff(bytes) && holdsSensorData(bytes))

const startsWith = (bytes: Buffer, starts: string[]) =>
  starts.some((start) => bytes.toString('hex', 0, start.length / 2) === start)
const isTiff = (bytes: Buffer) => startsWith(bytes, ['49492a00', '4d4d002a'])
const isBigTiff = (bytes: Buffer) => startsWith(bytes, ['49492b00', '4d4d002b'])

function boxKind(bytes: Buffer): PhotoKind | OtherKind | undefined {
  const box = bytes.toString('latin1', 4, 8)
  if (oldMovieBoxes.has(box)) return 'video'
  if (box !== 'ftyp') return undefined
  const names = bytes.toString('latin1', 8, Math.min(bytes.readUInt32BE(0), bytes.length))
  const brands = names.match(/.{4}/gs) ?? []
  if (brands[0] === 'crx ') return 'raw'
  if (brands.some((brand) => brand === 'avif' || brand === 'avis')) return 'avif'
  return brands.some((brand) => heicBrands.has(brand)) ? 'heic' : 'video'
}

export function identify(head: Buffer): PhotoKind | OtherKind | undefined {
  const text = head.toString('latin1', 0, 12)
  if (startsWith(head, ['ffd8ff'])) return 'jpeg'
  if (startsWith(head, ['89504e470d0a1a0a'])) return 'png'
  if (/^GIF8[79]a/.test(text)) return 'gif'
  if (text.startsWith('BM') && head.length > 54 && head.readUInt32LE(6) === 0) return 'bmp'
  if (isTiff(head) || isBigTiff(head)) return 'tiff'
  if (/^RIFF.{4}WEBP/s.test(text)) return 'webp'
  if (/^RIFF.{4}AVI /s.test(text) || startsWith(head, videoStarts)) {
    return 'video'
  }
  if (head.length > 376 && [0, 188, 376].every((offset) => head[offset] === 0x47)) return 'video'
  if (head.length > 388 && [4, 196, 388].every((offset) => head[offset] === 0x47)) return 'video'
  if (text.startsWith('%PDF-')) return 'document'
  if (/^\uFEFF?\s*<[^]*?<?svg[\s>]/i.test(head.toString('utf8', 0, 4096))) return 'document'
  return head.length >= 12 ? boxKind(head) : undefined
}

function holdsSensorData(bytes: Buffer): boolean {
  if (bytes.toString('latin1', 8, 10) === 'CR') return true
  const little = bytes[0] === 0x49
  const short = (at: number) => (little ? bytes.readUInt16LE(at) : bytes.readUInt16BE(at))
  const long = (at: number) => (little ? bytes.readUInt32LE(at) : bytes.readUInt32BE(at))
  const folders = [long(4)]
  for (const start of folders) {
    if (start === 0 || start + 2 > bytes.length || folders.length > 32) continue
    const end = start + 2 + short(start) * 12
    if (end + 4 > bytes.length) continue
    for (let at = start + 2; at < end; at += 12) {
      const tag = short(at)
      const count = long(at + 4)
      if (tag === 50706) return true
      if (tag === 262 && [32803, 34892].includes(short(at + 8))) return true
      if (tag === 330 && count === 1) folders.push(long(at + 8))
      if (tag === 330 && count > 1 && count < 16 && long(at + 8) + count * 4 <= bytes.length) {
        for (let n = 0; n < count; n++) folders.push(long(long(at + 8) + n * 4))
      }
    }
    folders.push(long(end))
  }
  return false
}
