import type { Id, Photo } from '@photobook/core'
import { momentStarts } from './chapters.ts'

export type Opener = 'none' | 'words' | 'photo'
export type Section = { count: number; hasTitle: boolean }
export type Run = { size: number; length: number }
type Cut = {
  photos: Photo[]
  pages: number
  scores: Map<Id, number>
  random: () => number
  from: Run
  thenOne: boolean
  must: number[]
}
type Step = { cost: number; run: Run; met: number; size: number; before: Step | null }

const mostAlike = 3
const enoughRounds = 2
const forbidden = 50

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
const anyOf = (values: bigint[]) => values.reduce((all, value) => all | value, 0n)
const upTo = (most: number) => Array.from({ length: Math.max(0, most) }, (_, index) => index + 1)

function countsFor(numbers: number[]): (pages: number) => bigint {
  const ways: bigint[][][] = [[]]
  const counts: bigint[] = [1n]
  const before = (pages: number, size: number, longest: number) =>
    pages
      ? anyOf(
          (ways[pages] ?? []).flatMap((own, at) =>
            numbers[at] === size ? own.slice(0, longest) : own,
          ),
        )
      : 1n
  return (pages) => {
    while (ways.length <= pages) {
      const last = ways.length - 1
      const next = numbers.map((size, at) => {
        const [one = 0n, two = 0n] = ways[last]?.[at] ?? []
        return [before(last, size, 0), one, two].map((found) => found << BigInt(size))
      })
      ways.push(next)
    }
    return (counts[pages] ??= anyOf(
      upTo(Math.max(...numbers)).map(
        (size) => before(pages - 1, size, mostAlike - 1) << BigInt(size),
      ),
    ))
  }
}

const known = new Map<string, (pages: number) => bigint>()

function holds(numbers: number[], pages: number, count: number): boolean {
  if (pages < 1 || count < 1) return pages === 0 && count === 0
  const [only = 1, ...others] = numbers
  if (!others.length) return count > (pages - 1) * only && count <= pages * only + 1
  const key = numbers.join()
  const counts = known.get(key) ?? countsFor(numbers)
  known.set(key, counts)
  return ((counts(pages) >> BigInt(count)) & 1n) === 1n
}

export function openerFor(
  { count, hasTitle }: Section,
  size: number,
  numbers: number[],
  must: number[],
): Opener | null {
  const fits = (pages: number, photos: number) =>
    holds(numbers, pages, photos) && holds(numbers, pages - must.length, photos - sum(must))
  if (!hasTitle) return fits(size, count) ? 'none' : null
  if (fits(size - 2, count - 1)) return 'photo'
  return fits(size - 1, count) ? 'words' : null
}

const isEnough = (count: number, numbers: number[]): boolean => count >= enoughRounds * sum(numbers)

const sizesFor = (section: Section, numbers: number[], must: number[], room = Infinity) =>
  upTo(Math.min(section.count + 2, room)).filter(
    (size) => openerFor(section, size, numbers, must) !== null,
  )

export function spreadNumbers(sections: Section[], numbers: number[]): number[][] {
  const musts = sections.map((): number[] => [])
  if (numbers.length < 2 || !isEnough(sum(sections.map(({ count }) => count)), numbers)) {
    return musts
  }
  const fullestFirst = [...sections.entries()].toSorted(([, a], [, b]) => b.count - a.count)
  for (const size of numbers.toReversed()) {
    const holder = fullestFirst.find(
      ([at, section]) => sizesFor(section, numbers, [...(musts[at] ?? []), size]).length,
    )
    if (holder) musts[holder[0]]?.push(size)
  }
  return musts
}

export function allot(
  sections: Section[],
  isLeft: (at: number) => boolean,
  numbers: number[],
  musts: number[][],
  room: number | null,
): number[] | null {
  const choices = sections.map((section, at) =>
    sizesFor(section, numbers, musts[at] ?? [], room ?? Infinity),
  )
  if (choices.some((sizes) => !sizes.length)) return null
  const average = sum(numbers) / numbers.length
  const last = sections.length - 1
  let start = 0
  const sizes = sections.map(({ count, hasTitle }, at) => {
    const wanted = count / average + (hasTitle ? 1.5 : 0)
    const near = (choices[at] ?? []).toSorted((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted))
    const size = near.find((each) => at === last || isLeft(start + each)) ?? near[0] ?? 1
    start += size
    return size
  })
  if (room === null) return sizes
  const change = (isNext: (size: number, other: number) => boolean, direction: 1 | -1) => {
    const [next] = sizes
      .flatMap((size, at) => {
        const other = (choices[at] ?? [])
          .filter((each) => isNext(size, each) && (at === last || (each - size) % 2 === 0))
          .toSorted((a, b) => direction * (a - b))[0]
        return other ? [{ at, other, crowd: (sections[at]?.count ?? 0) / size }] : []
      })
      .toSorted((a, b) => direction * (b.crowd - a.crowd))
    if (next) sizes[next.at] = next.other
    return next !== undefined
  }
  while (sum(sizes) > room) if (!change((size, other) => other < size, -1)) return null
  let isGrowing = true
  while (isGrowing) {
    const free = room - sum(sizes)
    isGrowing = change((size, other) => other > size && other - size <= free, 1)
  }
  return sizes
}

function shares(numbers: number[], average: number): Map<number, number> {
  let [low, high] = [-8, 8]
  let weights: number[] = []
  for (let turn = 0; turn < 40; turn++) {
    const middle = (low + high) / 2
    weights = numbers.map((size) => Math.exp(middle * size))
    const mean = sum(weights.map((weight, at) => weight * (numbers[at] ?? 0))) / sum(weights)
    if (mean < average) low = middle
    else high = middle
  }
  return new Map(numbers.map((size, at) => [size, (weights[at] ?? 0) / sum(weights)]))
}

export function cutPages(numbers: number[], cut: Cut): { sizes: number[]; run: Run } {
  const { photos, pages, scores, random, from, thenOne, must } = cut
  const [only = 1] = numbers
  const isMix = numbers.length > 1
  if (!isMix) {
    const full = upTo(pages - 1).map(() => only)
    return { sizes: [...full, photos.length - sum(full)], run: from }
  }
  const largest = Math.max(...numbers)
  const starts = momentStarts(photos)
  const wanted = shares(numbers, photos.length / pages)
  const ranked = photos.toSorted((a, b) => (scores.get(a.id) ?? 0) - (scores.get(b.id) ?? 0))
  const rank = new Map(ranked.map(({ id }, at) => [id, at / photos.length]))
  const all = 2 ** must.length - 1
  for (let width = 24; ; width *= 4) {
    let steps = new Map<string, Step>([
      ['0', { cost: 0, run: from, met: 0, size: 0, before: null }],
    ])
    for (let page = 1; page <= pages; page++) {
      const isLast = page === pages
      const next = new Map<string, Step>()
      const middle = (photos.length * page) / pages
      const chance = new Map(upTo(largest).map((size) => [size, 0.4 * random()]))
      for (const [key, step] of steps) {
        const start = Number(key.split(' ')[0])
        for (const size of isLast ? upTo(largest) : numbers) {
          const at = start + size
          if (at > photos.length || (isLast && at < photos.length)) continue
          if (Math.abs(at - middle) > width) continue
          const share = wanted.get(size)
          const length = step.run.size === size ? step.run.length + 1 : 1
          const place = must.indexOf(size)
          const met = place < 0 ? step.met : step.met | (2 ** place)
          const best = rank.get(photos[start]?.id ?? '') ?? 0
          const cost =
            step.cost +
            (at === photos.length || starts.has(at) ? 0 : 0.35) +
            (share === undefined ? 2 : -0.5 * Math.log(Math.max(share, 1e-6))) +
            0.3 * (length - 1) +
            (length > mostAlike ? forbidden : 0) +
            (size === 1 ? 0.8 * (1 - best) : 0) +
            (isLast && thenOne && size === 1 && length === mostAlike ? forbidden : 0) +
            (isLast && met !== all ? forbidden ** 2 : 0) +
            (chance.get(size) ?? 0)
          const own = `${at} ${size} ${Math.min(length, mostAlike)} ${met}`
          if (cost < (next.get(own)?.cost ?? Infinity)) {
            next.set(own, { cost, run: { size, length }, met, size, before: step })
          }
        }
      }
      steps = next
    }
    const [best] = [...steps.values()].toSorted((a, b) => a.cost - b.cost)
    if (!best) {
      if (width > photos.length * 2) throw new Error('These photos do not fit these pages')
      continue
    }
    const sizes: number[] = []
    for (let step: Step | null = best; step?.before; step = step.before) sizes.unshift(step.size)
    return { sizes, run: best.run }
  }
}
