import sharp from 'sharp'

type Random = () => number

export function randomFrom(seed: number): Random {
  let state = seed * 7919 + 17
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32
  }
}

const size = { width: 800, height: 600 }

const tone = (random: Random) =>
  `rgb(${[0, 0, 0].map(() => Math.round(30 + random() * 200)).join(',')})`

function subject(random: Random, x: number, y: number, reach: number): string {
  const strands = Array.from({ length: 90 }, () => {
    const angle = random() * 7
    const [from, to] = [random() * reach * 0.4, reach * (0.5 + random() * 0.5)]
    const at = (radius: number) => `${x + Math.cos(angle) * radius} ${y + Math.sin(angle) * radius}`
    return `<path d="M${at(from)}L${at(to)}" stroke="${tone(random)}" stroke-width="${0.5 + random() * 2.5}"/>`
  })
  return `<circle cx="${x}" cy="${y}" r="${reach}" fill="${tone(random)}"/>${strands.join('')}`
}

function background(random: Random): string {
  const shapes = Array.from({ length: 5 + Math.floor(random() * 25) }, () => {
    const [x, y] = [random() * size.width, random() * size.height]
    const [w, h] = [30 + random() * 200, 30 + random() * 200]
    return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${tone(random)}" transform="rotate(${random() * 90} ${x} ${y})"/>`
  })
  return `<rect width="100%" height="100%" fill="${tone(random)}"/>${shapes.join('')}`
}

const draw = (body: string) =>
  sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}">${body}</svg>`,
    ),
  )

export async function sharpScene(seed: number): Promise<Buffer> {
  const random = randomFrom(seed)
  const behind = draw(background(random))
  const isPortrait = seed % 3 === 0
  const back = await (isPortrait ? behind.blur(4 + random() * 7) : behind)
    .png({ compressionLevel: 1 })
    .toBuffer()
  const count = isPortrait ? 1 : 2 + Math.floor(random() * 4)
  const front = Array.from({ length: count }, () =>
    subject(
      random,
      size.width * (0.2 + random() * 0.6),
      size.height * (0.2 + random() * 0.6),
      65 + random() * 110,
    ),
  )
  const grain = await sharp({
    create: {
      ...size,
      channels: 3,
      background: '#808080',
      noise: { type: 'gaussian', mean: 128, sigma: 3 + random() * 9 },
    },
  })
    .png({ compressionLevel: 1 })
    .toBuffer()
  return sharp(back)
    .composite([
      { input: await draw(front.join('')).png({ compressionLevel: 1 }).toBuffer() },
      { input: grain, blend: 'soft-light' },
    ])
    .removeAlpha()
    .linear(0.5 + random() * 0.5, random() * 40)
    .png({ compressionLevel: 1 })
    .toBuffer()
}

function streak(length: number, angle: number) {
  const kernel = Array.from({ length: length * length }, () => 0)
  const middle = (length - 1) / 2
  for (let step = -middle; step <= middle; step += 0.25) {
    const x = Math.round(middle + Math.cos(angle) * step)
    const y = Math.round(middle + Math.sin(angle) * step)
    kernel[y * length + x] = 1
  }
  return { width: length, height: length, kernel }
}

export function blurredCopy(scene: Buffer, seed: number): Promise<Buffer> {
  const random = randomFrom(seed + 5000)
  const moved = seed % 3 === 1
  const picture = sharp(scene)
  const blurred = moved
    ? picture.convolve(streak(15 + 2 * Math.floor(random() * 12), random() * Math.PI))
    : picture.blur(3.5 + random() * 5)
  return blurred.jpeg({ quality: 85 }).toBuffer()
}

export const asPreview = (scene: Buffer) => sharp(scene).jpeg({ quality: 85 }).toBuffer()
