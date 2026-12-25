import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import type { MainModule } from 'libheif-js/libheif-wasm/libheif.js'
import { flatPicture } from './flat.ts'
import { type ColorCode, needsConversion, toStandardRange } from './standard-range.ts'

type Decoder = MainModule & { HEAPU8: Uint8Array; HEAPU32: Uint32Array }

const require = createRequire(import.meta.url)
const rgb = 1
const eightBit = 10
const sixteenBit = 14
const interleaved = 10
const keepBelow = 128 * 1024 * 1024

let current: Decoder | undefined

function load(): Decoder {
  const start = require('libheif-js/libheif-wasm/libheif.js')
  const wasmBinary = readFileSync(require.resolve('libheif-js/libheif-wasm/libheif.wasm'))
  return start({ wasmBinary })
}

function withPrimary<T>(
  bytes: Buffer,
  use: (heif: Decoder, handle: number, scratch: number) => T,
): T {
  const heif = (current ??= load())
  current = undefined
  const scratch = heif._malloc(64)
  const data = heif._malloc(bytes.length)
  heif.HEAPU8.set(bytes, data)
  const context = heif._heif_context_alloc()
  heif._heif_context_read_from_memory(scratch, context, data, bytes.length, 0)
  check(heif, scratch)
  heif._heif_context_get_primary_image_handle(scratch, context, scratch + 16)
  check(heif, scratch)
  const handle = word(heif, scratch + 16)
  const result = use(heif, handle, scratch)
  heif._heif_image_handle_release(handle)
  heif._heif_context_free(context)
  heif._free(data)
  heif._free(scratch)
  current = heif
  return result
}

const word = (heif: Decoder, at: number) => heif.HEAPU32[at >> 2] ?? 0

function check(heif: Decoder, error: number): void {
  if (word(heif, error) !== 0) throw new Error(`HEIC error ${word(heif, error)}`)
}

export function heicSize(bytes: Buffer): { width: number; height: number } {
  return withPrimary(bytes, (heif, handle) => ({
    width: heif._heif_image_handle_get_width(handle),
    height: heif._heif_image_handle_get_height(handle),
  }))
}

function colorProfile(heif: Decoder, handle: number, scratch: number): Buffer | undefined {
  const size = heif._heif_image_handle_get_raw_color_profile_size(handle)
  if (!size) return undefined
  const at = heif._malloc(size)
  heif._heif_image_handle_get_raw_color_profile(scratch, handle, at)
  check(heif, scratch)
  const profile = Buffer.from(heif.HEAPU8.slice(at, at + size))
  heif._free(at)
  return profile
}

function colorCode(heif: Decoder, handle: number, scratch: number) {
  heif._heif_image_handle_get_nclx_color_profile(scratch, handle, scratch + 16)
  if (word(heif, scratch) !== 0) return undefined
  const at = word(heif, scratch + 16)
  const code = { primaries: word(heif, at + 4), transfer: word(heif, at + 8) }
  heif._heif_nclx_color_profile_free(at)
  return code
}

function colorsOf(heif: Decoder, handle: number, scratch: number) {
  const profile = colorProfile(heif, handle, scratch)
  const code = colorCode(heif, handle, scratch)
  const convert = code && needsConversion(code) && !(profile && code.transfer < 16)
  return { profile, convert: convert ? code : undefined }
}

export const conversionFor = (bytes: Buffer): ColorCode | undefined =>
  withPrimary(bytes, (heif, handle, scratch) => colorsOf(heif, handle, scratch).convert)

export function decodeHeic(bytes: Buffer): Buffer {
  const picture = withPrimary(bytes, (heif, handle, scratch) => {
    const { profile, convert } = colorsOf(heif, handle, scratch)
    heif._heif_decode_image(scratch, handle, scratch + 16, rgb, convert ? sixteenBit : eightBit, 0)
    check(heif, scratch)
    const image = word(heif, scratch + 16)
    const width = heif._heif_image_get_width(image, interleaved)
    const height = heif._heif_image_get_height(image, interleaved)
    const start = heif._heif_image_get_plane_readonly2(image, interleaved, scratch + 24)
    const stride = word(heif, scratch + 24)
    const depth = heif._heif_image_get_bits_per_pixel_range(image, interleaved)
    const { file, pixels } = flatPicture(width, height, convert ? undefined : profile)
    for (let y = 0; y < height; y++) {
      const row = start + y * stride
      if (convert) {
        const source = new Uint16Array(heif.HEAPU8.buffer, row, width * 3)
        toStandardRange(source, pixels.subarray(y * width * 3), depth, convert)
      } else {
        pixels.set(heif.HEAPU8.subarray(row, row + width * 3), y * width * 3)
      }
    }
    heif._heif_image_release(image)
    return file
  })
  if (current && current.HEAPU8.length >= keepBelow) current = undefined
  return picture
}
