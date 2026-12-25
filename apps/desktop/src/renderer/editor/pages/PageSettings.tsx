import {
  applyCommands,
  type BookValues,
  type Command,
  canResize,
  newId,
  type PageNumbers,
  sizeOf,
  spreadIndexOf,
  spreadPages,
  type Story,
  writeMeasure,
} from '@photobook/core'
import { layOut, layouts } from '@photobook/layouts'
import { useId } from 'react'
import { Button } from '../../ui/Button.tsx'
import { Field } from '../../ui/Field.tsx'
import { Select } from '../../ui/Select.tsx'
import { Switch } from '../../ui/Switch.tsx'
import { type Desk, sliding } from '../design/desk.ts'
import { ResizeButton } from '../design/ResizeButton.tsx'
import { text as designText } from '../design/text.ts'
import { Section } from '../Section.tsx'
import { NotebookPages } from './NotebookPages.tsx'
import { text } from './text.ts'
import { WallPanel } from './WallPanel.tsx'

const pairs = <T extends string>(names: Record<T, string>) => Object.entries(names) as [T, string][]

function contentsPage({ book, page }: Desk): Command[] {
  const layout = layouts.find(({ id }) => id === 'contents')
  if (!layout) return []
  const commands = layOut(book, page.id, layout)
  const next = applyCommands(book, commands)
  const heading = next.pages[page.order]?.objects.find((object) => object.kind === 'text')
  const story = heading && next.stories[heading.storyId]
  if (!story) return commands
  const named: Story = {
    ...story,
    paragraphs: story.paragraphs.map((paragraph) => ({
      ...paragraph,
      runs: [{ text: text.contentsTitle }],
    })),
  }
  return [...commands, { type: 'putStories', stories: [named] }]
}

export function PageSettings({ desk }: { desk: Desk }) {
  const { book, page, spread, readOnly, units, commit, open } = desk
  const { chapters, notes, pageNumbers } = book
  const id = useId()
  const number = page.order + 1
  const numbered = spreadPages(spread).filter(({ kind }) => kind === 'page')
  const isPage = page.kind === 'page'
  const change = (values: Partial<BookValues>, name: string, slide?: string) =>
    commit([{ type: 'changeBook', values }], name, slide ? sliding(slide) : {})
  const setNumbers = (values: Partial<PageNumbers>) =>
    change({ pageNumbers: { ...pageNumbers, ...values } }, text.steps.numbers, 'page numbers')
  const setPage = (pageId: string, values: { locked?: boolean; numberHidden?: boolean }) =>
    commit(
      [{ type: 'changePage', pageId, values }],
      values.locked === undefined
        ? text.steps.numbers
        : values.locked
          ? text.steps.lock
          : text.steps.unlock,
    )
  const chapter = chapters.find(({ startPageId }) => startPageId === page.id)
  const orderOf = new Map(book.pages.map((item) => [item.id, item.order]))
  const inOrder = chapters.toSorted(
    (a, b) => (orderOf.get(a.startPageId) ?? 0) - (orderOf.get(b.startPageId) ?? 0),
  )
  const note = notes.find(({ pageId }) => pageId === page.id)
  const setNote = (words: string) => {
    const others = notes.filter((item) => item !== note)
    const own = words ? [{ id: note?.id ?? newId(), pageId: page.id, text: words }] : []
    change({ notes: [...others, ...own] }, text.steps.note, `note ${page.id}`)
  }

  return (
    <fieldset className="page-settings" disabled={readOnly}>
      {book.wall && <WallPanel desk={desk} wall={book.wall} />}
      {!book.wall && (
        <Section title={text.numbers}>
          <Switch
            label={text.showNumbers}
            checked={pageNumbers.shown}
            onChange={(shown) => setNumbers({ shown })}
          />
          {pageNumbers.shown && (
            <>
              <div className="pairs">
                <Select
                  label={text.position}
                  value={pageNumbers.position}
                  options={pairs(text.positions)}
                  onChange={(position) => setNumbers({ position })}
                />
                <Select
                  label={text.edge}
                  value={pageNumbers.edge}
                  options={pairs(text.edges)}
                  onChange={(edge) => setNumbers({ edge })}
                />
                <Field
                  type="number"
                  min={1}
                  max={9999}
                  label={text.startAt}
                  value={pageNumbers.start}
                  onChange={({ target: { valueAsNumber } }) => {
                    if (valueAsNumber >= 1 && valueAsNumber <= 9999)
                      setNumbers({ start: Math.round(valueAsNumber) })
                  }}
                />
                <Select
                  label={text.numberStyle}
                  value={pageNumbers.styleId}
                  options={Object.values(book.styles).map((style) => [style.id, style.name])}
                  onChange={(styleId) => setNumbers({ styleId })}
                />
              </div>
              {numbered.map((item) => (
                <Switch
                  key={item.id}
                  label={text.hideHere(item.order + 1)}
                  checked={item.numberHidden}
                  onChange={(numberHidden) => setPage(item.id, { numberHidden })}
                />
              ))}
            </>
          )}
        </Section>
      )}
      {book.notebook && <NotebookPages desk={desk} notebook={book.notebook} />}
      {!book.wall && (
        <Section title={text.header}>
          <div className="pairs">
            <Select
              label={text.headerShows}
              value={book.header?.field ?? 'off'}
              options={pairs(text.headerChoices)}
              onChange={(field) =>
                change(
                  { header: field === 'off' ? null : { edge: book.header?.edge ?? 'top', field } },
                  text.steps.header,
                )
              }
            />
            {book.header && (
              <Select
                label={text.edge}
                value={book.header.edge}
                options={pairs(text.edges)}
                onChange={(edge) =>
                  book.header && change({ header: { ...book.header, edge } }, text.steps.header)
                }
              />
            )}
          </div>
        </Section>
      )}
      {isPage && !book.wall && (
        <Section title={text.chapters}>
          {chapter ? (
            <>
              <Field
                label={text.chapterName}
                value={chapter.name}
                maxLength={200}
                onChange={({ target: { value } }) =>
                  change(
                    {
                      chapters: chapters.map((item) =>
                        item === chapter ? { ...item, name: value } : item,
                      ),
                    },
                    text.steps.chapter,
                    `chapter ${chapter.id}`,
                  )
                }
              />
              <Button
                onClick={() =>
                  change(
                    { chapters: chapters.filter((item) => item !== chapter) },
                    text.steps.chapter,
                  )
                }
              >
                {text.removeChapter}
              </Button>
            </>
          ) : (
            <Button
              onClick={() =>
                change(
                  {
                    chapters: [
                      ...chapters,
                      {
                        id: newId(),
                        name: text.newChapter(chapters.length + 1),
                        startPageId: page.id,
                      },
                    ],
                  },
                  text.steps.chapter,
                )
              }
            >
              {text.chapterHere(number)}
            </Button>
          )}
          {inOrder.length > 0 && (
            <>
              <ul className="chapter-list">
                {inOrder.map(({ id: key, name, startPageId }) => (
                  <li key={key}>
                    <Button kind="quiet" onClick={() => open(spreadIndexOf(book, startPageId))}>
                      {text.goTo(name, (orderOf.get(startPageId) ?? 0) + 1)}
                    </Button>
                  </li>
                ))}
              </ul>
              <Button
                disabled={page.locked}
                onClick={() => commit(contentsPage(desk), text.steps.contents)}
              >
                {text.contents(number)}
              </Button>
              <p className="hint">{text.contentsHelp}</p>
            </>
          )}
        </Section>
      )}
      {isPage && (
        <Section title={text.note(number)}>
          <textarea
            id={`${id}-note`}
            className="control note"
            aria-label={text.note(number)}
            aria-describedby={`${id}-help`}
            rows={3}
            maxLength={5000}
            value={note?.text ?? ''}
            onChange={({ target }) => setNote(target.value)}
          />
          <p id={`${id}-help`} className="hint">
            {text.noteHelp}
          </p>
          {numbered.map((item) => (
            <Switch
              key={item.id}
              label={text.lockPage(item.order + 1)}
              checked={item.locked}
              onChange={(locked) => setPage(item.id, { locked })}
            />
          ))}
          <p className="hint">{text.lockHelp}</p>
        </Section>
      )}
      <Section title={designText.sizeAndPaper}>
        <p>
          {sizeOf(book.spec.size).name},{' '}
          {book.wall
            ? `${writeMeasure(book.spec.trim.width, units)} × ${writeMeasure(book.spec.trim.height, units)}`
            : designText.papers[book.spec.paper]}
        </p>
        {canResize(book.spec) && <ResizeButton desk={desk} />}
      </Section>
    </fieldset>
  )
}
