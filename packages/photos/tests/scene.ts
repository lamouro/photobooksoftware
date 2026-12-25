export type Scene = { width: number; height: number; pixels: Uint16Array }

const corners = [
  [0.85, 0.2, 0.15],
  [0.2, 0.7, 0.25],
  [0.15, 0.3, 0.8],
  [0.9, 0.85, 0.3],
] as const

export function drawScene(width: number, height: number, top = 65535): Scene {
  const pixels = new Uint16Array(width * height * 3)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const across = x / (width - 1)
      const down = y / (height - 1)
      const weights = [
        (1 - across) * (1 - down),
        across * (1 - down),
        (1 - across) * down,
        across * down,
      ]
      for (let channel = 0; channel < 3; channel++) {
        const value = corners.reduce((sum, color, n) => sum + color[channel]! * weights[n]!, 0)
        pixels[(y * width + x) * 3 + channel] = Math.round(value * top)
      }
    }
  }
  return { width, height, pixels }
}
