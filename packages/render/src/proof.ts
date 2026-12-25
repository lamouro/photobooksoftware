export type ProofTable = Uint8Array
type Rgb = [red: number, green: number, blue: number]

export const proofSteps = 17

const last = proofSteps - 1

function weights(value: number): [index: number, share: number][] {
  const place = (Math.min(255, Math.max(0, value)) / 255) * last
  const low = Math.min(last - 1, Math.floor(place))
  return [
    [low, 1 - (place - low)],
    [low + 1, place - low],
  ]
}

export function printedColor(table: ProofTable, [red, green, blue]: Rgb): Rgb {
  const printed: Rgb = [0, 0, 0]
  for (const [r, partR] of weights(red)) {
    for (const [g, partG] of weights(green)) {
      for (const [b, partB] of weights(blue)) {
        const at = ((r * proofSteps + g) * proofSteps + b) * 3
        const share = partR * partG * partB
        printed[0] += (table[at] ?? 0) * share
        printed[1] += (table[at + 1] ?? 0) * share
        printed[2] += (table[at + 2] ?? 0) * share
      }
    }
  }
  return printed
}

export function applyProof(pixels: Uint8Array | Uint8ClampedArray, table: ProofTable): void {
  const known = new Map<number, Rgb>()
  for (let at = 0; at < pixels.length; at += 4) {
    const [r = 0, g = 0, b = 0] = [pixels[at], pixels[at + 1], pixels[at + 2]]
    const key = (r >> 1) * 16384 + (g >> 1) * 128 + (b >> 1)
    let printed = known.get(key)
    if (!printed) {
      printed = printedColor(table, [r, g, b])
      known.set(key, printed)
    }
    pixels[at] = printed[0]
    pixels[at + 1] = printed[1]
    pixels[at + 2] = printed[2]
  }
}
