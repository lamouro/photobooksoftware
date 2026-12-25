import { writeFileSync } from 'node:fs'
import { expect } from '@playwright/test'
import { at, drag, frameOn, objects, test } from './editor/desk.ts'
import { choose } from './reach.ts'

const black = { space: 'rgb' as const, r: 0, g: 0, b: 0 }

test('guides stay within half a pixel of the page from 10 to 800%', async ({ desk }) => {
  test.setTimeout(120_000)
  const { page } = await desk.open(({ book }) =>
    book.pages.slice(1, 3).map((target) => ({
      type: 'addObjects' as const,
      pageId: target.id,
      objects: [
        {
          id: `safe-${target.id}`,
          kind: 'shape' as const,
          shape: 'rectangle' as const,
          x: 18,
          y: 18,
          width: 540,
          height: 684,
          angle: 0,
          groupId: null,
          locked: true,
          hidden: false,
          name: null,
          fill: black,
          border: null,
        },
      ],
    })),
  )
  await choose(page, 'View', /^Guides/)
  const canvas = page.getByRole('application')
  const box = (await canvas.boundingBox())!
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  const worst: { zoom: number; farthest: number }[] = []
  for (const corner of [
    { x: -558, y: 18 },
    { x: 558, y: 702 },
  ]) {
    await page.keyboard.press('Control+0')
    for (const zoom of [0.1, 0.17, 0.33, 0.5, 0.77, 1, 1.37, 2, 3.1, 4.7, 6.3, 8]) {
      const { scale } = await page.evaluate(() => harness.view())
      const point = await at(page, corner.x, corner.y)
      await page.mouse.move(point.x, point.y)
      await page.keyboard.down('Control')
      await page.mouse.wheel(0, -500 * Math.log((zoom * 96) / 72 / scale))
      await page.keyboard.up('Control')
      const moved = await at(page, corner.x, corner.y)
      await page.mouse.wheel(moved.x - middle.x, moved.y - middle.y)
      await page.waitForTimeout(60)
      const found = await page.evaluate(({ x, y }) => {
        const [pages] = document.querySelectorAll('canvas')
        const { x: left, y: top, scale: now } = harness.view()
        const context = pages!.getContext('2d')!
        const ink = (px: number, py: number) => {
          const [, green = 0, , cover = 0] = context.getImageData(px, py, 1, 1).data
          return (1 - green / 255) * (cover / 255)
        }
        const exact = { x: x * now + left, y: y * now + top }
        const step = x < 0 ? 1 : -1
        const inside = { x: Math.round(exact.x + step * 9), y: Math.round(exact.y + step * 9) }
        const edgeAt = (near: number, inkAt: (pixel: number) => number) => {
          const from = Math.floor(near) - 4
          const sum = Array.from({ length: 8 }, (_, index) => inkAt(from + index)).reduce(
            (total, each) => total + each,
          )
          return step > 0 ? from + 8 - sum : from + sum
        }
        const edge = {
          x: edgeAt(exact.x, (across) => ink(across, inside.y)),
          y: edgeAt(exact.y, (down) => ink(inside.x, down)),
        }
        const lines = harness.lines('safe')
        const safe = lines[x < 0 ? 0 : 1]!.box as [number, number, number, number]
        const guide = {
          x: x < 0 ? safe[0] : safe[0] + safe[2],
          y: x < 0 ? safe[1] : safe[1] + safe[3],
        }
        const shown = document.querySelectorAll('canvas')[1]!.getContext('2d')!
        const isDrawn = shown.getImageData(Math.floor(guide.x), inside.y, 1, 1).data[3]! > 200
        return {
          isDrawn,
          zoom: (now * 72) / 96,
          content: Math.max(Math.abs(edge.x - guide.x), Math.abs(edge.y - guide.y)),
          exact: Math.max(Math.abs(exact.x - guide.x), Math.abs(exact.y - guide.y)),
        }
      }, corner)
      expect(found.zoom).toBeCloseTo(zoom, 1)
      expect(found.isDrawn).toBe(true)
      expect(found.exact).toBeLessThanOrEqual(0.5 + 1e-6)
      expect(found.content).toBeLessThanOrEqual(0.51)
      worst.push({ zoom, farthest: found.content })
    }
  }
  const farthest = Math.max(...worst.map((each) => each.farthest))
  test.info().annotations.push({ type: 'farthest guide', description: `${farthest.toFixed(3)} px` })
})

test('dragging on a page with 16 photos', async ({ desk }) => {
  test.setTimeout(120_000)
  const { page } = await desk.open(
    ({ book, photoIds }) =>
      Array.from({ length: 16 }, (_, index) =>
        frameOn(book, photoIds[index]!, {
          x: 30 + (index % 4) * 130,
          y: 30 + Math.floor(index / 4) * 165,
          width: 120,
          height: 155,
        }),
      ).flat(),
    { photos: 16 },
  )
  await page.keyboard.press('Control+0')
  await page.waitForTimeout(1500)
  await page.evaluate(() => {
    const frames: number[] = []
    const next = (time: number) => {
      frames.push(time)
      requestAnimationFrame(next)
    }
    requestAnimationFrame(next)
    Object.assign(window, { frames })
  })
  await drag(page, [-540, 60], [-500, 90], { drop: false })
  const center = await at(page, -300, 300)
  const rounds: { average: number; late: number; frames: number; words: string }[] = []
  while (rounds.length < 3 && !rounds.some(({ late }) => late === 0)) {
    await page.evaluate(() => {
      ;(window as unknown as { frames: number[] }).frames.length = 0
    })
    for (let step = 0; step < 240; step += 1) {
      const angle = step / 20
      await page.mouse.move(center.x + 80 * Math.cos(angle), center.y + 90 * Math.sin(angle))
    }
    const gaps = await page.evaluate(() => {
      const { frames } = window as unknown as { frames: number[] }
      return frames.slice(1).map((time, index) => time - frames[index]!)
    })
    const average = 1000 / (gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length)
    const slowest = 1000 / Math.max(...gaps)
    const late = gaps.filter((gap) => gap > 1000 / 30 + 1).length
    const words = `${average.toFixed(1)} frames a second, slowest ${slowest.toFixed(1)}, ${late} of ${gaps.length} under 30`
    rounds.push({ average, late, frames: gaps.length, words })
  }
  await page.mouse.up()
  const words = rounds.map((round) => round.words).join('; ')
  const { late, average, frames } = rounds.at(-1)!
  test.info().annotations.push({ type: 'drag speed', description: words })
  writeFileSync('dist/drag-speed.txt', `${words}\n`)
  expect(late / frames).toBeLessThan(0.02)
  expect(average).toBeGreaterThan(50)
  expect((await objects(page)).length).toBe(16)
})
