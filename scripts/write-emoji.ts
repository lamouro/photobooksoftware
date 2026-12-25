import { writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import chars from '@iconify-json/fluent-emoji-flat/chars.json' with { type: 'json' }
import set from '@iconify-json/fluent-emoji-flat/icons.json' with { type: 'json' }
import svgpath from 'svgpath'

type Attributes = Record<string, string>
type Part = { color: string; stroke: string; path: string }
type Icon = { body: string; hFlip?: boolean }

const icons: Record<string, { body: string }> = set.icons
const aliases: Record<string, { parent: string; hFlip?: boolean }> = set.aliases
const digits = 2

function attributesOf(tag: string): Attributes {
  return Object.fromEntries(
    Array.from(tag.matchAll(/([\w:-]+)="([^"]*)"/g), ([, name = '', value = '']) => [name, value]),
  )
}

function pathOf(name: string, values: Attributes): string {
  if (name === 'path') return values.d ?? ''
  const number = (key: string, or = 0) => Number(values[key] ?? or)
  if (name === 'rect') {
    const [x, y, width, height] = [number('x'), number('y'), number('width'), number('height')]
    const rx = Math.min(number('rx'), width / 2)
    const ry = Math.min(number('ry', rx), height / 2)
    const corner = (dx: number, dy: number) => `a${rx} ${ry} 0 0 1 ${dx} ${dy}`
    return `M${x + rx} ${y}h${width - 2 * rx}${corner(rx, ry)}v${height - 2 * ry}${corner(-rx, ry)}h${2 * rx - width}${corner(-rx, -ry)}v${2 * ry - height}${corner(rx, -ry)}z`
  }
  const [rx, ry] = [number('rx', number('r')), number('ry', number('r'))]
  return `M${number('cx') - rx} ${number('cy')}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0z`
}

const channels = (color: string) =>
  [0, 1, 2].map((index) =>
    color.length === 4
      ? parseInt(color.slice(index + 1, index + 2).repeat(2), 16)
      : parseInt(color.slice(index * 2 + 1, index * 2 + 3), 16),
  )
const hex = (values: number[]) =>
  `#${values.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`
const mix = (over: string, under: string, share: number) => {
  const below = channels(under)
  return hex(
    channels(over).map((value, index) => value * share + (below[index] ?? 0) * (1 - share)),
  )
}

const near = (end: number, bend: number) => end + ((bend - end) * 2) / 3

function absolute(path: string, transforms: string[], isEvenOdd: boolean): string {
  let shape = svgpath(path)
  for (const transform of transforms.toReversed()) shape = shape.transform(transform)
  const parts: string[] = []
  const put = (command: string, ...values: number[]) =>
    parts.push(command + values.map((value) => Number(value.toFixed(digits))).join(' '))
  shape
    .abs()
    .unarc()
    .unshort()
    .iterate((segment, _index, x, y) => {
      const [command, ...values] = segment as [string, ...number[]]
      const [a = 0, b = 0, c = 0, d = 0] = values
      if (command === 'H') put('L', a, y)
      else if (command === 'V') put('L', x, a)
      else if (command === 'Q') {
        put('C', near(x, a), near(y, b), near(c, a), near(d, b), c, d)
      } else put(command.toUpperCase(), ...values)
    })
  return isEvenOdd ? unwound(parts) : parts.join('')
}

const area = (outline: number[][]) =>
  outline.reduce((sum, [x = 0, y = 0], index) => {
    const [nextX = 0, nextY = 0] = outline[(index + 1) % outline.length] ?? []
    return sum + x * nextY - nextX * y
  }, 0)

const holds = (outline: number[][], [x = 0, y = 0]: number[]) =>
  outline.reduce((isInside, [ax = 0, ay = 0], index) => {
    const [bx = 0, by = 0] = outline[(index + 1) % outline.length] ?? []
    const isCrossed = ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax
    return isCrossed ? !isInside : isInside
  }, false)

function unwound(parts: string[]): string {
  const outlines = parts.join('').split(/(?=M)/)
  const points = outlines.map((outline) =>
    Array.from(outline.matchAll(/([MLC])([^MLCZ]+)/g), ([, , values = '']) =>
      values.split(' ').map(Number).slice(-2),
    ),
  )
  return outlines
    .map((outline, index) => {
      const own = points[index] ?? []
      const depth = points.filter(
        (other, place) => place !== index && holds(other, own[0] ?? []),
      ).length
      return area(own) > 0 === (depth % 2 === 0) ? outline : turnedAround(outline)
    })
    .join('')
}

function turnedAround(outline: string): string {
  const steps = Array.from(
    outline.matchAll(/([MLC])([^MLCZ]+)/g),
    ([, command = '', values = '']) => ({
      command,
      values: values.split(' ').map(Number),
    }),
  )
  const ends = steps.map(({ values }) => values.slice(-2))
  const back = steps.toReversed().flatMap(({ command, values }, index) => {
    const end = ends[steps.length - 2 - index]
    if (!end) return []
    const [a = 0, b = 0, c = 0, d = 0] = values
    return [command === 'C' ? `C${[c, d, a, b, ...end].join(' ')}` : `L${end.join(' ')}`]
  })
  return `M${ends.at(-1)?.join(' ')}${back.join('')}Z`
}

function partsOf({ body, hFlip = false }: Icon): Part[] {
  const definitions = new Map<string, string>()
  const gradients = new Map<string, string>()
  for (const [, id = '', inner = ''] of body.matchAll(
    /<(?:linear|radial)Gradient id="([^"]+)"[^>]*>(.*?)<\/(?:linear|radial)Gradient>/g,
  )) {
    const stops = Array.from(inner.matchAll(/stop-color="([^"]+)"/g), ([, color = '']) => color)
    gradients.set(
      id,
      stops.reduce((mixed, color) => mix(color, mixed, 0.5)),
    )
  }
  for (const [tag, , id = ''] of body.matchAll(
    /<(path|ellipse|circle|rect) id="([^"]+)"[^>]*\/>/g,
  )) {
    definitions.set(id, tag)
  }
  const drawn = body
    .replaceAll(/<(clipPath|filter|linearGradient|radialGradient)\b.*?<\/\1>/g, '')
    .replaceAll(/<defs>.*?<\/defs>/g, '')
  const parts: Part[] = []
  const outer: Attributes[] = [hFlip ? { transform: 'translate(32 0) scale(-1 1)' } : {}]
  const isSeen = new Set<string>()
  for (const [found] of drawn.matchAll(/<\/?[a-z][^>]*>/gi)) {
    const id = /<use href="#([^"]+)"/.exec(found)?.[1] ?? ''
    if (id && isSeen.has(id)) continue
    isSeen.add(id)
    const tag = definitions.get(id) ?? found
    const name = /^<\/?(\w+)/.exec(tag)?.[1] ?? ''
    if (tag.startsWith('</')) {
      outer.pop()
      continue
    }
    const own = attributesOf(tag)
    if (name === 'g') {
      outer.push(own)
      continue
    }
    const inherited = Object.assign({}, ...outer, own) as Attributes
    const opacity = [...outer, own].reduce((all, { opacity: each = '1' }) => all * Number(each), 1)
    const transforms = [...outer, own].flatMap(({ transform }) => transform ?? [])
    const paint = (color: string) => {
      const known = gradients.get(/^url\(#(.+)\)$/.exec(color)?.[1] ?? '') ?? color
      if (!known.startsWith('#')) return ''
      const under = parts.findLast((part) => part.color)?.color ?? '#ffffff'
      return hex(channels(opacity < 1 ? mix(known, under, opacity) : known))
    }
    const path = absolute(pathOf(name, own), transforms, own['fill-rule'] === 'evenodd')
    const color = paint(inherited.fill ?? '#000')
    const stroke = paint(inherited.stroke ?? 'none')
    if (color) parts.push({ color, stroke: '', path })
    if (stroke) parts.push({ color: stroke, stroke: inherited['stroke-width'] ?? '1', path })
  }
  return parts
}

function iconOf(name: string): Icon | undefined {
  const alias = aliases[name]
  const icon = icons[alias?.parent ?? name]
  return icon && { ...icon, hFlip: alias?.hFlip ?? false }
}

const lines = Object.entries(chars)
  .flatMap(([codes, name]) => {
    const icon = iconOf(name)
    if (!icon) return []
    const parts = partsOf(icon).map(({ color, stroke, path }) => `${color} ${stroke} ${path}`)
    return [`${codes.replaceAll('-fe0f', '')}|${parts.join('|')}`]
  })
  .toSorted()

writeFileSync('packages/text/fonts/emoji/emoji.txt.gz', gzipSync(lines.join('\n'), { level: 9 }))
