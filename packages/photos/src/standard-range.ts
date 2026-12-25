export type ColorCode = { primaries: number; transfer: number }

const pq = 16
const hlg = 18
const paperWhite = 203
const knee = 0.6

const toSrgb: Record<number, number[]> = {
  9: [1.6605, -0.5876, -0.0728, -0.1246, 1.1329, -0.0083, -0.0182, -0.1006, 1.1187],
  12: [1.2249, -0.2247, 0, -0.042, 1.0419, 0, -0.0197, -0.0786, 1.0979],
}

export const needsConversion = ({ primaries, transfer }: ColorCode): boolean =>
  primaries in toSrgb || transfer === pq || transfer === hlg

function light(signal: number, transfer: number): number {
  if (transfer === pq) {
    const root = signal ** (32 / 2523)
    return (
      (10000 / paperWhite) *
      (Math.max(root - 0.8359375, 0) / (18.8515625 - 18.6875 * root)) ** (8192 / 1305)
    )
  }
  if (transfer === hlg) {
    return signal <= 0.5
      ? signal ** 2 / 3
      : (Math.exp((signal - 0.55991073) / 0.17883277) + 0.28466892) / 12
  }
  return signal <= 0.04045 ? signal / 12.92 : ((signal + 0.055) / 1.055) ** 2.4
}

const encoded = Uint8Array.from({ length: 65536 }, (_, index) => {
  const value = index / 65535
  return Math.round(255 * (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055))
})

export function toStandardRange(
  source: Uint16Array,
  target: Uint8Array,
  depth: number,
  { primaries, transfer }: ColorCode,
): void {
  const top = 2 ** depth - 1
  const linear = Float32Array.from({ length: top + 1 }, (_, code) => light(code / top, transfer))
  const [rr, rg, rb, gr, gg, gb, br, bg, bb] = (toSrgb[primaries] ?? [
    1, 0, 0, 0, 1, 0, 0, 0, 1,
  ]) as [number, number, number, number, number, number, number, number, number]
  const wide = transfer === pq || transfer === hlg
  for (let at = 0; at < source.length; at += 3) {
    let r = linear[source[at] ?? 0] ?? 0
    let g = linear[source[at + 1] ?? 0] ?? 0
    let b = linear[source[at + 2] ?? 0] ?? 0
    if (transfer === hlg) {
      const gain = (1000 / paperWhite) * (0.2627 * r + 0.678 * g + 0.0593 * b) ** 0.2
      r *= gain
      g *= gain
      b *= gain
    }
    const red = rr * r + rg * g + rb * b
    const green = gr * r + gg * g + gb * b
    const blue = br * r + bg * g + bb * b
    const peak = Math.max(red, green, blue)
    const fit =
      wide && peak > knee
        ? (knee + (1 - knee) * (1 - Math.exp((knee - peak) / (1 - knee)))) / peak
        : 1
    const scale = 65535 * fit
    target[at] = encoded[Math.min(65535, Math.max(0, Math.round(red * scale)))] ?? 0
    target[at + 1] = encoded[Math.min(65535, Math.max(0, Math.round(green * scale)))] ?? 0
    target[at + 2] = encoded[Math.min(65535, Math.max(0, Math.round(blue * scale)))] ?? 0
  }
}
