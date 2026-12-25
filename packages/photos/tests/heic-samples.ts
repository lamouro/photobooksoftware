export type HeicSample = {
  file: string
  width: number
  height: number
  turn: number
  depth: 8 | 10 | 12
  color: 'srgb' | 'p3' | 'pq' | 'hlg'
}

const sample = (
  width: number,
  height: number,
  turn: number,
  depth: HeicSample['depth'] = 8,
  color: HeicSample['color'] = 'srgb',
): HeicSample => ({
  file: `${width}x${height}-turn${turn}-${depth}bit-${color}.heic`,
  width,
  height,
  turn,
  depth,
  color,
})

export const heicSamples = [
  sample(640, 480, 1),
  sample(480, 640, 1),
  sample(101, 67, 1),
  sample(1600, 1200, 6),
  sample(1200, 900, 3),
  sample(800, 600, 8),
  sample(320, 240, 2),
  sample(240, 320, 5),
  sample(640, 426, 1, 8, 'p3'),
  sample(640, 480, 1, 10),
  sample(300, 200, 1, 12),
  sample(512, 384, 1, 10, 'pq'),
]
