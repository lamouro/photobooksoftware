import type { Photo } from '@photobook/core'

const mark = 'stand-in'
const scenes = [
  ['#c9dbe3', '#6f8f98', '#e9dcc3'],
  ['#e7cdb9', '#8a6a62', '#f3e7cf'],
  ['#d5dfc9', '#6d8468', '#f1ecd9'],
  ['#d9d5e2', '#6a6785', '#eedfd6'],
] as const

export const isStandIn = ({ fingerprint }: Photo): boolean => fingerprint.startsWith(mark)

export const standIns: Photo[] = scenes.map((_, index) => ({
  id: `${mark}-${index}`,
  fingerprint: `${mark}-${index}`,
  name: '',
  sourceKind: 'file',
  sourcePath: null,
  width: index % 3 === 2 ? 3000 : 4000,
  height: index % 3 === 2 ? 4000 : 3000,
  takenAt: null,
  dateFrom: null,
  location: null,
  caption: '',
  rating: 0,
  favorite: false,
  hidden: false,
  analysis: null,
}))

export function drawStandIn({ fingerprint, width, height }: Photo): Promise<ImageBitmap> {
  const index = Number(fingerprint.slice(mark.length + 1))
  const [sky, land, sun] = scenes[index] ?? scenes[0]
  const canvas = new OffscreenCanvas(width / 10, height / 10)
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No canvas')
  const { width: across, height: down } = canvas
  const hill = (top: number, by: number) => {
    context.globalAlpha = by
    context.beginPath()
    context.moveTo(0, down * top)
    context.quadraticCurveTo(across * 0.35, down * (top - 0.22), across * 0.65, down * top)
    context.quadraticCurveTo(across * 0.85, down * (top + 0.08), across, down * (top - 0.06))
    context.lineTo(across, down)
    context.lineTo(0, down)
    context.fill()
  }
  context.fillStyle = sky
  context.fillRect(0, 0, across, down)
  context.fillStyle = sun
  context.beginPath()
  context.arc(across * (0.25 + index * 0.15), down * 0.3, down * 0.1, 0, 7)
  context.fill()
  context.fillStyle = land
  hill(0.62, 0.7)
  hill(0.8, 1)
  return createImageBitmap(canvas)
}
