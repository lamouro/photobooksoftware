import { between, changeOnSpread, type Point, type TextBox } from '@photobook/core'
import { type Gesture, objectsOn, type Scene } from '../gestures.ts'

const smallest = 24

export const drawnBox =
  ({ book, spread }: Scene, box: TextBox, from: Point): Gesture =>
  (at) => {
    const { x, y, width, height } = between(from, at)
    const place = { x, y, width: Math.max(smallest, width), height: Math.max(smallest, height) }
    return { commands: changeOnSpread(book, spread, { [box.id]: place }) }
  }

export const emptyBoxes = (scene: Pick<Scene, 'book' | 'spread'>): TextBox[] =>
  objectsOn(scene).filter(
    (object): object is TextBox =>
      object.kind === 'text' &&
      !object.hidden &&
      (scene.book.stories[object.storyId]?.paragraphs.every(({ runs }) => !runs.length) ?? false),
  )
