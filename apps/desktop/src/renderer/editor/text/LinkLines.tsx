import {
  type Book,
  handlePoint,
  type Id,
  type LinkedBox,
  linkedBoxes,
  type Spread,
  toScreen,
} from '@photobook/core'
import { Fragment } from 'react'
import { Circle, Line } from 'react-konva'
import { objectsOn } from '../gestures.ts'
import { Chip, type Look } from '../Overlay.tsx'
import { words } from './words.ts'

type Props = {
  book: Book
  spread: Spread
  selection: Id[]
  look: Look
  ofAll: boolean
}

const nameOf = ({ page }: LinkedBox) =>
  page.kind === 'cover' ? words.cover : words.onPage(page.order + 1)

export function LinkLines({ book, spread, selection, look, ofAll }: Props) {
  const { colors, view } = look
  const texts = objectsOn({ book, spread }).filter((object) => object.kind === 'text')
  const chosen = new Set(
    texts.filter(({ id }) => selection.includes(id)).map(({ storyId }) => storyId),
  )
  return [...new Set(texts.map(({ storyId }) => storyId))].flatMap((storyId) => {
    const isChosen = chosen.has(storyId)
    const links = linkedBoxes(book, storyId)
    if (links.length < 2 || (!ofAll && !isChosen)) return []
    const color = colors[isChosen ? 'accent' : 'guide-fold']
    return links.map(({ box: { id } }, index) => {
      const box = texts.find((text) => text.id === id)
      if (!box) return null
      const start = toScreen(view, handlePoint(box, { x: -1, y: -1 }))
      const end = toScreen(view, handlePoint(box, { x: 1, y: 1 }))
      const [before, after] = [links[index - 1], links[index + 1]]
      const next = texts.find((text) => text.id === after?.box.id)
      const to = next && toScreen(view, handlePoint(next, { x: -1, y: -1 }))
      const isFirstHere = before && !texts.some((text) => text.id === before.box.id)
      return (
        <Fragment key={id}>
          {to && <Line name="link" points={[end.x, end.y, to.x, to.y]} stroke={color} />}
          {before && <Circle {...start} radius={4} fill={color} />}
          {after && <Circle {...end} radius={4} fill={color} />}
          {isChosen && isFirstHere && (
            <Chip
              x={start.x + 8}
              y={start.y - 20}
              words={words.comesFrom(nameOf(before))}
              fill={color}
              colors={colors}
            />
          )}
          {isChosen && after && !next && (
            <Chip
              x={end.x - 124}
              y={end.y + 6}
              words={words.goesOn(nameOf(after))}
              fill={color}
              colors={colors}
            />
          )}
        </Fragment>
      )
    })
  })
}
