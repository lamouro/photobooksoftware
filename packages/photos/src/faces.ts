import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Box } from '@photobook/core'
import sharp from 'sharp'
import type { Memory } from './wasm.d.ts'

type Grid = { width: number; height: number; depth: number; at: number }
type Layer = { spread: number; mix: number; bias: number; from: number; to: number; slope: number }
type Mixer = {
  memory: Memory
  mix: (
    from: number,
    weights: number,
    bias: number,
    to: number,
    cells: number,
    depth: number,
    size: number,
    slope: number,
  ) => void
  add: (from: number, weights: number, to: number, cells: number, depth: number) => void
  strongest: (
    from: number,
    to: number,
    cells: number,
    depth: number,
    across: number,
    down: number,
    step: number,
  ) => void
  gather: (from: number, line: number, to: number, cells: number) => void
}
export type Finder = Mixer & {
  numbers: Float32Array
  first: Layer
  layers: Layer[]
  last: Layer
  free: number
}
type Scored = Box & { score: number }

const longestSide = 576
const stride = 32
const leastScore = 0.5
const mostOverlap = 0.4
const averageColor = [117.001, 114.697, 97.404]
const boxShapes = [
  [1.603231, 2.094468],
  [6.041143, 7.080126],
  [2.882459, 3.518061],
  [4.266906, 5.178857],
  [9.041765, 10.66308],
] as const
const boxValues = 5
const slope = 0.1
const depths = [16, 32, 64, 128, 256, 512]
const patch = 27
const lanes = 16
const pages = 1100
const scales = [
  [0.009007044399485869, -1.2069439495311063],
  [0.005263455241334205, -0.9211046672334858],
  [0.004001977630690033, -0.5042491814669441],
  [0.013836609615999109, -1.411334180831909],
  [0.0015159862590771096, -0.30926119685173037],
  [0.002666276225856706, -0.317286870876948],
  [0.015265831292844286, -1.6792414422128714],
  [0.0020280554598453, -0.37113414915168985],
  [0.006100742489683862, -0.8907084034938438],
  [0.016276211832083907, -2.0508026908425725],
  [0.003394414279975143, -0.7637432129944072],
  [0.006716050119961009, -0.8059260143953211],
  [0.021875603993733724, -2.8875797271728514],
  [0.0041141652009066415, -0.8187188749804216],
  [0.008423839597141042, -0.9013508368940915],
  [0.030007277283014035, -3.8709387695088107],
  [0.008402082966823203, -1.4871686851277068],
  [0.028336129469030042, -4.675461362389957],
  [0.002268134028303857, -0.41053225912299807],
] as const

const parts = join(import.meta.dirname, '../assets')

export function loadFinder(folder = parts): Finder {
  const bytes = readFileSync(join(folder, 'face-finder.bin'))
  const module = new WebAssembly.Module(readFileSync(join(folder, 'mixer.wasm')))
  const mixer = new WebAssembly.Instance(module).exports as Mixer
  mixer.memory.grow(pages)
  const numbers = new Float32Array(mixer.memory.buffer)
  const steps = scales.values()
  let [read, free] = [0, 0]
  const take = (rows: number, columns: number): number => {
    const [scale, least] = steps.next().value ?? [0, 0]
    const at = free
    const wide = Math.ceil(columns / lanes) * lanes
    for (let row = 0; row < rows; row++, read += columns, free += wide) {
      const values = bytes.subarray(read, read + columns)
      if (values.length < columns) throw new Error('The face finder is incomplete')
      numbers.set(
        Float32Array.from(values, (value) => value * scale + least),
        free,
      )
    }
    return at
  }
  const layer = (from: number, to: number, spreads: boolean, steepness: number): Layer => ({
    spread: spreads ? take(9, from) : 0,
    mix: take(from, to),
    bias: take(1, to),
    from,
    to: Math.ceil(to / lanes) * lanes,
    slope: steepness,
  })
  const [edges = 0, ...others] = depths
  const first = layer(patch, edges, false, slope)
  const layers = others.map((to, index) => layer(depths[index] ?? 0, to, true, slope))
  const last = layer(others.at(-1) ?? 0, boxShapes.length * boxValues, false, 1)
  return { ...mixer, numbers, first, layers, last, free }
}

class Run {
  readonly #finder: Finder
  #free: number

  constructor(finder: Finder) {
    this.#finder = finder
    this.#free = finder.free
  }

  #grid(width: number, height: number, depth: number): Grid {
    const at = this.#free
    this.#free += width * height * depth
    return { width, height, depth, at }
  }

  #mix(
    from: number,
    to: number,
    cells: number,
    { mix, bias, from: depth, to: size, ...layer }: Layer,
  ) {
    this.#finder.mix(from * 4, mix * 4, bias * 4, to * 4, cells, depth, size, layer.slope)
  }

  edges(picture: Buffer, width: number, height: number): Grid {
    const { numbers, first } = this.#finder
    const colors = this.#grid(width, height, 3)
    for (let index = 0; index < picture.length; index++) {
      numbers[colors.at + index] = ((picture[index] ?? 0) - (averageColor[index % 3] ?? 0)) / 255
    }
    const line = this.#grid(width - 2, 1, patch)
    const out = this.#grid(width - 2, height - 2, first.to)
    for (let y = 0; y < out.height; y++) {
      const from = colors.at + y * width * 3
      this.#finder.gather(from * 4, width * 12, line.at * 4, out.width)
      this.#mix(line.at, out.at + y * out.width * out.depth, out.width, first)
    }
    return out
  }

  shrink({ width, height, depth, at }: Grid, step: 1 | 2): Grid {
    const out = this.#grid(Math.ceil(width / step), Math.ceil(height / step), depth)
    const cell = depth * 4
    const paired = Math.floor((width + step - 2) / step)
    for (let y = 0; y < out.height; y++) {
      const from = at * 4 + y * step * width * cell
      const to = out.at * 4 + y * out.width * cell
      const down = y * step + 1 < height ? width * cell : 0
      const pool = (first: number, cells: number, across: number) =>
        this.#finder.strongest(
          from + first * step * cell,
          to + first * cell,
          cells,
          cell,
          across,
          down,
          step * cell,
        )
      pool(0, paired, cell)
      if (paired < out.width) pool(paired, 1, 0)
    }
    return out
  }

  spread({ width, height, depth, at }: Grid, { spread }: Layer): Grid {
    const out = this.#grid(width, height, depth)
    this.#finder.numbers.fill(0, out.at, this.#free)
    for (let weight = 0; weight < 9; weight++) {
      const [across, down] = [(weight % 3) - 1, Math.floor(weight / 3) - 1]
      const left = Math.max(0, -across)
      const cells = width - Math.abs(across)
      for (let y = Math.max(0, -down); y < Math.min(height, height - down); y++) {
        const to = out.at + (y * width + left) * depth
        const from = at + ((y + down) * width + left + across) * depth
        this.#finder.add(from * 4, (spread + weight * depth) * 4, to * 4, cells, depth)
      }
    }
    return out
  }

  mix({ width, height, at }: Grid, layer: Layer): Grid {
    const out = this.#grid(width, height, layer.to)
    this.#mix(at, out.at, width * height, layer)
    return out
  }

  boxes(picture: Buffer, width: number, height: number): Scored[] {
    const { layers, last, numbers } = this.#finder
    let grid = this.edges(picture, width, height)
    for (const layer of layers) grid = this.mix(this.spread(this.shrink(grid, 2), layer), layer)
    return readBoxes(this.mix(this.shrink(grid, 1), last), numbers)
  }
}

const squash = (value: number) => 1 / (1 + Math.exp(-value))

function readBoxes({ width, height, depth, at: start }: Grid, data: Float32Array): Scored[] {
  const found: Scored[] = []
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      for (const [index, [across, down]] of boxShapes.entries()) {
        const at = start + (row * width + column) * depth + index * boxValues
        const [x = 0, y = 0, wide = 0, tall = 0, sure = 0] = data.subarray(at, at + boxValues)
        const score = squash(sure)
        if (score <= leastScore) continue
        const box = { width: Math.exp(wide) * across, height: Math.exp(tall) * down }
        const left = column + squash(x) - box.width / 2
        found.push({ ...box, x: left, y: row + squash(y) - box.height / 2, score })
      }
    }
  }
  return found
}

function shared(a: Box, b: Box): number {
  const across = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const down = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  const both = Math.max(0, across) * Math.max(0, down)
  return both / (a.width * a.height + b.width * b.height - both)
}

function withoutRepeats(found: Scored[]): Scored[] {
  const kept: Scored[] = []
  for (const box of found.toSorted((a, b) => b.score - a.score)) {
    if (kept.every((other) => shared(box, other) <= mostOverlap)) kept.push(box)
  }
  return kept
}

export async function findFaces(preview: Uint8Array, finder: Finder): Promise<Box[]> {
  const { data, info } = await sharp(preview)
    .flatten({ background: '#fff' })
    .toColourspace('srgb')
    .resize(longestSide, longestSide, { fit: 'inside' })
    .raw()
    .toBuffer({ resolveWithObject: true })
  const { width, height } = info
  if (Math.min(width, height) < stride) return []
  const boxes = withoutRepeats(new Run(finder).boxes(data, width, height))
  const inside = (value: number, size: number) => Math.min(1, Math.max(0, (value * stride) / size))
  return boxes.map((box) => {
    const [left, top] = [inside(box.x, width), inside(box.y, height)]
    return {
      x: left,
      y: top,
      width: inside(box.x + box.width, width) - left,
      height: inside(box.y + box.height, height) - top,
    }
  })
}
