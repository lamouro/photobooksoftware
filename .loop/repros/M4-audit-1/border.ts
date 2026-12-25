import type { Shape } from '../../../packages/core/src/index.ts'
import { describePage, printedItems } from '../../../packages/render/src/index.ts'
import { book, fonts } from './setup.ts'
const shape: Shape = { id: 'bar', kind: 'shape', shape: 'rectangle', x: 0, y: 0, width: 200, height: 20, angle: 0, groupId: null, locked: false, hidden: false, name: null, fill: null, border: { width: 36, position: 'inside', color: { space: 'rgb', r: 0, g: 0, b: 0 } } }
const drawing = describePage(book, { ...book.pages[0]!, background: null, numberHidden: true, objects: [shape] }, fonts)
let outside = 0
for (const item of printedItems(drawing)) {
  if (item.kind !== 'shape' || !item.stroke) continue
  for (const step of item.path) {
    if (step[0] !== 'M' && step[0] !== 'L') continue
    outside = Math.max(outside, step[2] + item.stroke.width / 2 - shape.height, item.stroke.width / 2 - step[2])
  }
}
console.log(`the inside border reaches ${outside} pt outside the shape`)
process.exit(outside > 0.01 ? 1 : 0)
