import {
  allPages,
  type Book,
  type Command,
  type LinkedBox,
  linkedBoxes,
  type TextBox,
} from '@photobook/core'
import { addPagesUntilItFits, linkBoxes, unlinkBox } from '@photobook/layouts'
import { fonts } from '../../fonts.ts'
import { Button } from '../../ui/Button.tsx'
import { Switch } from '../../ui/Switch.tsx'
import { Section } from '../Section.tsx'
import type { Typing } from './useTyping.ts'
import { words } from './words.ts'

type Props = {
  book: Book
  boxes: TextBox[]
  typing: Typing
  onCommit: (commands: Command[], name: string) => void
}

export function LinkPanel({ book, boxes, typing, onCommit }: Props) {
  const [first, second] = boxes
  const story = first && book.stories[first.storyId]
  if (!first || !story) return null
  const homeOf = (box: TextBox): LinkedBox => ({
    page: allPages(book).find(({ objects }) => objects.some(({ id }) => id === box.id))!,
    box,
  })
  if (second) {
    if (boxes.length > 2 || second.storyId === story.id) return null
    return (
      <Section title={words.linked}>
        <p className="hint">{words.linkHelp}</p>
        <Button
          onClick={() => onCommit(linkBoxes(book, homeOf(first), homeOf(second)), words.steps.link)}
        >
          {words.link}
        </Button>
      </Section>
    )
  }
  const links = linkedBoxes(book, story.id)
  const at = links.findIndex(({ box }) => box.id === first.id)
  const isOnPage = links[at]?.page.kind === 'page'
  const canGrow = story.addsPages || links.length > 1 || Boolean(typing.layout?.overflow)
  if (!isOnPage || typing.isAutomatic || !canGrow) return null
  return (
    <Section title={words.linked}>
      {links.length > 1 && <p>{words.linkedAt(at + 1, links.length)}</p>}
      {at > 0 && (
        <Button onClick={() => onCommit(unlinkBox(book, first, fonts), words.steps.unlink)}>
          {words.unlink}
        </Button>
      )}
      <Switch
        label={words.addPages}
        help={words.addPagesHelp}
        checked={story.addsPages ?? false}
        onChange={(isOn) =>
          onCommit(
            isOn
              ? addPagesUntilItFits(book, story.id, fonts)
              : [{ type: 'putStories', stories: [{ id: story.id, paragraphs: story.paragraphs }] }],
            words.steps.addPages,
          )
        }
      />
    </Section>
  )
}
