import type { Box, Color } from '@photobook/core'
import type { Fonts, GlyphRun } from '@photobook/text'
import { toRgb } from './color.ts'
import {
  bleedBox,
  type DrawingItem,
  type PageDrawing,
  type PhotoItem,
  printedItems,
  type ShadowItem,
  type TextItem,
} from './drawing.ts'
import { type Path, rectangle } from './geometry.ts'

export type Canvas<Picture> = {
  fillStyle: unknown
  strokeStyle: unknown
  lineWidth: number
  globalAlpha: number
  shadowColor: string
  shadowBlur: number
  shadowOffsetX: number
  shadowOffsetY: number
  save(): void
  restore(): void
  transform(a: number, b: number, c: number, d: number, e: number, f: number): void
  beginPath(): void
  closePath(): void
  moveTo(x: number, y: number): void
  lineTo(x: number, y: number): void
  quadraticCurveTo(x1: number, y1: number, x: number, y: number): void
  bezierCurveTo(x1: number, y1: number, x2: number, y2: number, x: number, y: number): void
  fill(): void
  stroke(): void
  clip(): void
  drawImage(picture: Picture, x: number, y: number, width: number, height: number): void
}

export type CanvasOptions<Picture> = {
  fonts: Fonts
  picture: (item: PhotoItem) => Picture | null
  pixelsPerPoint: number
  editor: boolean
}

const farAway = 100_000
const waiting: Color = { space: 'rgb', r: 226, g: 228, b: 231 }
const marker: Color = { space: 'rgb', r: 201, g: 42, b: 42 }
const paper: Color = { space: 'rgb', r: 255, g: 255, b: 255 }

const css = (color: Color) => `rgb(${toRgb(color).join(' ')})`

function trace<Picture>(context: Canvas<Picture>, path: Path): void {
  context.beginPath()
  for (const step of path) {
    if (step[0] === 'Z') context.closePath()
    else if (step[0] === 'C') {
      context.bezierCurveTo(step[1], step[2], step[3], step[4], step[5], step[6])
    } else if (step[0] === 'M') context.moveTo(step[1], step[2])
    else context.lineTo(step[1], step[2])
  }
}

function fillBox<Picture>(context: Canvas<Picture>, box: Box, color: Color): void {
  trace(context, rectangle(box))
  context.fillStyle = css(color)
  context.fill()
}

function drawRun<Picture>(context: Canvas<Picture>, run: GlyphRun, fonts: Fonts): void {
  const font = fonts.font(run.face)
  const scale = run.size / font.unitsPerEm
  context.beginPath()
  for (const glyph of run.glyphs) {
    for (const { command, args } of font.getGlyph(glyph.id).path.commands) {
      const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = args.map((value, index) =>
        index % 2 ? glyph.y - value * scale : glyph.x + value * scale,
      )
      if (command === 'moveTo') context.moveTo(a, b)
      else if (command === 'lineTo') context.lineTo(a, b)
      else if (command === 'quadraticCurveTo') context.quadraticCurveTo(a, b, c, d)
      else if (command === 'bezierCurveTo') context.bezierCurveTo(a, b, c, d, e, f)
      else context.closePath()
    }
  }
  context.fillStyle = css(run.color)
  context.fill()
}

function drawText<Picture>(context: Canvas<Picture>, item: TextItem, fonts: Fonts): void {
  for (const line of item.lines.filter(({ fits }) => fits)) {
    for (const { x, y, width, thickness, color } of line.underlines) {
      fillBox(context, { x, y: y - thickness / 2, width, height: thickness }, color)
    }
    for (const run of line.runs) drawRun(context, run, fonts)
  }
}

function drawShadow<Picture>(
  context: Canvas<Picture>,
  item: ShadowItem,
  pixelsPerPoint: number,
): void {
  context.shadowColor = `rgb(0 0 0 / ${item.opacity})`
  context.shadowBlur = item.spread * 2 * pixelsPerPoint
  context.shadowOffsetX = (item.dx + farAway) * pixelsPerPoint
  context.shadowOffsetY = item.dy * pixelsPerPoint
  context.transform(1, 0, 0, 1, -farAway, 0)
  context.transform(...item.matrix)
  trace(context, item.path)
  context.fillStyle = 'rgb(0 0 0)'
  context.fill()
}

function drawItem<Picture>(
  context: Canvas<Picture>,
  item: DrawingItem,
  { fonts, picture, pixelsPerPoint }: CanvasOptions<Picture>,
): void {
  if (item.kind === 'shadow') {
    drawShadow(context, item, pixelsPerPoint)
    return
  }
  context.transform(...item.matrix)
  switch (item.kind) {
    case 'shape':
      trace(context, item.path)
      if (item.fill) {
        context.fillStyle = css(item.fill)
        context.fill()
      }
      if (item.stroke) {
        context.strokeStyle = css(item.stroke.color)
        context.lineWidth = item.stroke.width
        context.stroke()
      }
      break
    case 'photo': {
      const image = picture(item)
      trace(context, item.clip)
      context.globalAlpha *= item.opacity
      if (image === null) {
        context.fillStyle = css(waiting)
        context.fill()
        break
      }
      context.clip()
      context.transform(...item.picture)
      context.drawImage(image, 0, 0, 1, 1)
      break
    }
    case 'text':
      drawText(context, item, fonts)
      break
    case 'emptyFrame':
      trace(context, item.path)
      context.fillStyle = css(waiting)
      context.fill()
      context.strokeStyle = css(item.missingPhoto ? marker : paper)
      context.lineWidth = 1
      context.stroke()
      break
    case 'overflow': {
      const { width, height } = item.box
      fillBox(context, { x: width - 9, y: height - 9, width: 9, height: 9 }, marker)
      fillBox(context, { x: width - 7, y: height - 5, width: 5, height: 1 }, paper)
      fillBox(context, { x: width - 5, y: height - 7, width: 1, height: 5 }, paper)
      break
    }
  }
}

export function drawPage<Picture>(
  context: Canvas<Picture>,
  drawing: PageDrawing,
  options: CanvasOptions<Picture>,
): void {
  context.save()
  const area = bleedBox(drawing)
  fillBox(context, area, paper)
  context.clip()
  for (const item of options.editor ? drawing.items : printedItems(drawing)) {
    context.save()
    drawItem(context, item, options)
    context.restore()
  }
  context.restore()
}
