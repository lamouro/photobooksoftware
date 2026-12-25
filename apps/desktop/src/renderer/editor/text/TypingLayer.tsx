import { allPages, type Book, multiply, pageLeft, placeBox, type View } from '@photobook/core'
import { captionFields, pageFields } from '@photobook/render'
import {
  caretAt,
  pastedPage,
  pastedText,
  plainText,
  selectionBoxes,
  textIn,
  withoutStyling,
  writeHtml,
} from '@photobook/text'
import { type ClipboardEvent, type FormEvent, type KeyboardEvent, useEffect, useRef } from 'react'
import { toHex } from '../hex.ts'
import { placed } from './elements.ts'
import { textSelection } from './selection.ts'
import type { Move, Typing } from './useTyping.ts'
import { words } from './words.ts'
import './text.css'

export type TextKeys = {
  onUndo: () => void
  onRedo: () => void
  onToggle: (what: 'bold' | 'italic' | 'underline') => void
}
type Props = { book: Book; typing: Typing; view: View; keys: TextKeys }

export const focusText = () =>
  document.querySelector<HTMLElement>('.typing-input')?.focus({ preventScroll: true })

function moveFor({ key, ctrlKey }: KeyboardEvent): Move | null {
  const kind = ctrlKey ? 'word' : 'character'
  if (key === 'ArrowLeft') return { kind, by: -1 }
  if (key === 'ArrowRight') return { kind, by: 1 }
  if (key === 'ArrowUp') return { kind: 'line', by: -1 }
  if (key === 'ArrowDown') return { kind: 'line', by: 1 }
  if (key === 'Home') return { kind: 'edge', by: -1, ofAll: ctrlKey }
  if (key === 'End') return { kind: 'edge', by: 1, ofAll: ctrlKey }
  return null
}

export function TypingLayer({ book, typing, view, keys }: Props) {
  const isPlain = useRef(false)
  const { box, story, layout, range, caret, takesFocus } = typing
  const page = allPages(book).find(({ objects }) => objects.some(({ id }) => id === box?.id))

  useEffect(() => {
    return () => {
      if (document.activeElement !== document.body) return
      document.querySelector<HTMLElement>('.editor-canvas')?.focus({ preventScroll: true })
    }
  }, [])
  useEffect(() => {
    if (!takesFocus) return undefined
    focusText()
    const wait = requestAnimationFrame(focusText)
    return () => cancelAnimationFrame(wait)
  }, [takesFocus])

  if (!box || !story || !range || !page) return null
  const place = layout && caret ? caretAt(layout, caret) : null
  const matrix = multiply(
    [view.scale, 0, 0, view.scale, view.x + pageLeft(book, page) * view.scale, view.y],
    placeBox(box),
  )
  const line = place && layout?.lines[place.line]
  const color = line?.runs.at(-1)?.color ?? book.styles.body?.text.color

  function pressKey(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing || event.altKey) return
    const { key, ctrlKey, shiftKey } = event
    const commands: Record<string, () => void> = {
      a: () => typing.chooseAll(),
      b: () => keys.onToggle('bold'),
      i: () => keys.onToggle('italic'),
      u: () => keys.onToggle('underline'),
      z: shiftKey ? keys.onRedo : keys.onUndo,
      y: keys.onRedo,
    }
    const unit = ctrlKey ? 'word' : 'character'
    const step = moveFor(event)
    const command = ctrlKey ? commands[key.toLowerCase()] : undefined
    if (ctrlKey && key.toLowerCase() === 'v') isPlain.current = shiftKey
    if (step) typing.move(step, shiftKey)
    else if (command) command()
    else if (key === 'Backspace') typing.remove(-1, unit)
    else if (key === 'Delete') typing.remove(1, unit)
    else if (key === 'Enter') typing.breakLine(!shiftKey)
    else if (key === 'Escape') typing.end()
    else return
    event.preventDefault()
    event.stopPropagation()
  }

  function input({ currentTarget, nativeEvent }: FormEvent<HTMLTextAreaElement>) {
    if ((nativeEvent as InputEvent).isComposing) {
      typing.compose(currentTarget.value)
      return
    }
    typing.type(currentTarget.value)
    currentTarget.value = ''
  }

  function copy(event: ClipboardEvent, isCut: boolean) {
    event.preventDefault()
    const selected = textSelection()
    const from = selected && book.stories[selected.storyId]
    if (!from || !page || !box) return
    const chosen = textIn(from, selected)
    const fields = { ...pageFields(book, page), ...captionFields(book, page, box) }
    const text = plainText(chosen, fields)
    if (!text) return
    event.clipboardData.setData('text/plain', text)
    event.clipboardData.setData(
      'text/html',
      writeHtml(chosen, book.styles, (run) =>
        'text' in run ? run.text : (fields[run.field] ?? ''),
      ),
    )
    if (isCut) typing.insert([[]], words.steps.cut)
  }

  function paste(event: ClipboardEvent) {
    event.preventDefault()
    const html = isPlain.current ? '' : event.clipboardData.getData('text/html')
    isPlain.current = false
    const added = html
      ? pastedPage(new DOMParser().parseFromString(withoutStyling(html), 'text/html').body)
      : pastedText(event.clipboardData.getData('text/plain'))
    if (added.some((runs) => runs.length)) typing.insert(added, words.steps.paste, html !== '')
  }

  return (
    <div className="typing" ref={placed({ transform: `matrix(${matrix.join(',')})` })}>
      {layout &&
        selectionBoxes(layout, range).map((part) => (
          <div
            key={`${part.x} ${part.y}`}
            className="typing-selection"
            ref={placed({ left: part.x, top: part.y, width: part.width, height: part.height })}
          />
        ))}
      {layout &&
        typing.composed &&
        selectionBoxes(layout, typing.composed).map((part) => (
          <div
            key={`${part.x} ${part.y}`}
            className="typing-composed"
            ref={placed({
              left: part.x,
              top: part.y + part.height,
              width: part.width,
              height: 1 / view.scale,
            })}
          />
        ))}
      {place && (
        <div
          key={`${caret?.paragraph} ${caret?.offset}`}
          className="typing-caret"
          ref={placed({
            left: place.x,
            top: place.top,
            height: place.height,
            width: 1.5 / view.scale,
            ...(color && { background: toHex(color) }),
          })}
        />
      )}
      <textarea
        className="typing-input"
        aria-label={words.input}
        spellCheck={false}
        autoComplete="off"
        ref={placed({ left: place?.x ?? 0, top: place?.top ?? 0, height: place?.height ?? 1 })}
        onKeyDown={pressKey}
        onInput={input}
        onCompositionEnd={({ currentTarget }) => {
          const { value } = currentTarget
          currentTarget.value = ''
          typing.compose('')
          typing.type(value)
        }}
        onCopy={(event) => copy(event, false)}
        onCut={(event) => copy(event, true)}
        onPaste={paste}
      />
    </div>
  )
}
