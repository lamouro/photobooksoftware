import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'

const palettes = [
  ['#a9d2e8', '#2f6f8f', '#e8c98a'],
  ['#f2b28a', '#7a3f55', '#f7e3b0'],
  ['#cfe3c2', '#3f6b45', '#f5f0d8'],
  ['#d8d4ea', '#4b4a7a', '#f0d6c8'],
  ['#f0e2c8', '#8c5a3c', '#d9573f'],
] as const
const sizes = [
  [2400, 1600],
  [1600, 2400],
  [2400, 1600],
  [2000, 2000],
] as const

function grain(seed: number, width: number, height: number, land: string): string {
  return Array.from({ length: 60 }, (_, index) => {
    const at = seed * 97 + index * 61
    const x = (at * 37) % width
    const y = height * 0.55 + ((at * 53) % (height * 0.45))
    const tall = 40 + (at % 160)
    return `<rect x="${x}" y="${y - tall}" width="${8 + (at % 30)}" height="${tall}" fill="${land}"/>`
  }).join('')
}

export async function shootHoliday(folder: string, count: number): Promise<string[]> {
  mkdirSync(folder, { recursive: true })
  return Promise.all(
    Array.from({ length: count }, async (_, index) => {
      const [sky, land, sun] = palettes[(index * 3 + Math.floor(index / 5)) % palettes.length]!
      const [width, height] = sizes[index % sizes.length]!
      const across = width * (0.15 + ((index * 0.37) % 0.7))
      const picture = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
        <rect width="100%" height="100%" fill="${sky}"/>
        <circle cx="${across}" cy="${height * 0.25}" r="${height / 9}" fill="${sun}"/>
        <path d="M0 ${height * 0.6} Q${width * 0.3} ${height * (0.3 + (index % 5) / 20)}
          ${width * 0.6} ${height * 0.6} T${width * 1.2} ${height * 0.5} V${height} H0Z"
          fill="${land}" opacity="0.8"/>
        ${grain(index, width, height, land)}</svg>`
      const day = 10 + Math.floor(index / 14) * 5
      const minute = String((index * 4) % 60).padStart(2, '0')
      const hour = String(9 + Math.floor((index % 14) / 3)).padStart(2, '0')
      const path = join(folder, `IMG_202406${day}_${hour}${minute}00.jpg`)
      writeFileSync(path, await sharp(Buffer.from(picture)).jpeg({ quality: 82 }).toBuffer())
      return path
    }),
  )
}
