import { useEffect, useRef } from 'react'
import type { Book, Command, Id } from '@photobook/core'
import {
  acceptCaptions,
  acceptChapters,
  acceptTitle,
  changeSelection,
  placeIntro,
  type Suggestion,
} from '@photobook/ai'
import { photoAddress } from '../book/address.ts'
import { Button } from '../ui/Button.tsx'
import { CheckMark, Item, OptionList } from './OptionList.tsx'
import { dismissRun, type Run } from './run.ts'
import { toolOf } from './tasks.ts'
import { RunEnding, RunProgress } from './RunProgress.tsx'
import { TextResult } from './TextResult.tsx'
import type { words as Words } from './words.ts'

type Props = {
  run: Run
  words: typeof Words
  book: Book
  sessionId: Id
  pageId: Id | undefined
  readOnly: boolean
  onEdit: (commands: Command[], name: string) => void
  onShowPhotos: (photoIds: Id[]) => void
  onSetUp: () => void
}

const ofKind = <K extends Suggestion['kind']>(suggestions: Suggestion[], kind: K) =>
  suggestions.filter((each): each is Extract<Suggestion, { kind: K }> => each.kind === kind)

export function Results(props: Props) {
  const { run, words, book, sessionId, pageId, readOnly, onEdit, onShowPhotos } = props
  const { request, target, suggestions, ending, skipped } = run
  const { task } = request
  const section = useRef<HTMLElement>(null)
  const hasNews = suggestions.length > 0 || ending !== null
  useEffect(() => {
    section.current?.scrollIntoView({ block: hasNews ? 'start' : 'nearest' })
  }, [hasNews])
  const name = words.tools[toolOf(task.kind)]
  const thumbnail = (id: Id): string | null => {
    const photo = book.photos[id]
    return photo ? photoAddress(sessionId, photo, 'thumbnail') : null
  }
  const photoName = (id: Id) => book.photos[id]?.name ?? words.photo
  const chapterName = (id: Id) => {
    const index = book.chapters.findIndex((chapter) => chapter.id === id)
    return book.chapters[index]?.name || words.chapterNumber(index + 1)
  }
  function finish(commands: Command[]): void {
    onEdit(commands, name)
    dismissRun()
  }

  const captions = ofKind(suggestions, 'caption').filter(({ photoId }) => book.photos[photoId])
  const chapters = ofKind(suggestions, 'chapter').filter(({ chapterId }) =>
    book.chapters.some(({ id }) => id === chapterId),
  )
  const [text] = ofKind(suggestions, 'text')
  const story = target && book.stories[target.selection.storyId]
  const best =
    task.kind === 'choose' && ending
      ? ofKind(suggestions, 'choice')
          .filter(({ photoId }) => book.photos[photoId])
          .toSorted((a, b) => b.score - a.score)
          .slice(0, task.amount)
      : []

  return (
    <section ref={section} className="ai-group" aria-label={words.suggestions}>
      {!ending && <RunProgress run={run} words={words} sessionId={sessionId} />}
      <RunEnding ending={ending} suggestions={suggestions} words={words} onSetUp={props.onSetUp} />
      {captions.length > 0 && (
        <OptionList
          readOnly={readOnly}
          items={captions.map(({ photoId, options }) => ({
            id: photoId,
            name: photoName(photoId),
            picture: thumbnail(photoId),
            options,
          }))}
          onAccept={(chosen, typed) => onEdit(acceptCaptions(book, chosen, typed), name)}
        />
      )}
      {chapters.length > 0 && (
        <OptionList
          readOnly={readOnly}
          items={chapters.map(({ chapterId, options }) => ({
            id: chapterId,
            name: chapterName(chapterId),
            picture: null,
            options,
          }))}
          onAccept={(chosen) => onEdit(acceptChapters(book, chosen), name)}
        />
      )}
      {task.kind === 'titles' && (
        <ul className="ai-list">
          {ofKind(suggestions, 'title').map(({ title, subtitle, check }, index) => (
            <Item key={index} name={title} picture={null}>
              <p>{subtitle}</p>
              {check && <CheckMark />}
              <div className="ai-row">
                <Button
                  disabled={readOnly}
                  onClick={() => finish(acceptTitle({ title, subtitle }))}
                >
                  {words.accept}
                </Button>
              </div>
            </Item>
          ))}
        </ul>
      )}
      {ofKind(suggestions, 'intro').map(({ text: intro, check }) => (
        <div key={intro} className="ai-group">
          <p className="ai-text">{intro}</p>
          {check && <CheckMark />}
          <div className="ai-row">
            <Button
              kind="primary"
              disabled={readOnly || !pageId}
              onClick={() => pageId && finish(placeIntro(book, pageId, intro))}
            >
              {words.addToPage}
            </Button>
          </div>
        </div>
      ))}
      {text && target && story && (
        <TextResult
          book={book}
          target={target}
          versions={text.versions}
          mustFit={task.kind === 'fit'}
          readOnly={readOnly}
          onAccept={(changes) =>
            finish([
              { type: 'putStories', stories: [changeSelection(story, target.selection, changes)] },
            ])
          }
        />
      )}
      {best.length > 0 && (
        <>
          <Button kind="primary" onClick={() => onShowPhotos(best.map(({ photoId }) => photoId))}>
            {words.showInLibrary}
          </Button>
          <ul className="ai-list">
            {best.map(({ photoId, reason }) => (
              <Item key={photoId} name={photoName(photoId)} picture={thumbnail(photoId)}>
                <p>{reason}</p>
              </Item>
            ))}
          </ul>
        </>
      )}
      {skipped.length > 0 && (
        <>
          <h3>{words.skippedCount(skipped.length)}</h3>
          <ul className="ai-list">
            {skipped.map(({ id, reason }) => (
              <Item
                key={id}
                name={
                  book.photos[id]
                    ? photoName(id)
                    : task.kind === 'chapters'
                      ? chapterName(id)
                      : name
                }
                picture={thumbnail(id)}
              >
                <p>{words.skipped(reason)}</p>
              </Item>
            ))}
          </ul>
        </>
      )}
      {ending && (
        <div className="ai-row">
          <Button kind="quiet" onClick={dismissRun}>
            {words.dismiss}
          </Button>
        </div>
      )}
    </section>
  )
}
