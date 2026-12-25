import { type Editor, type Id, newId, type Paragraph } from '@photobook/core'
import { placeText } from '@photobook/layouts'
import { type ImportedText, type LeftOut, readText, TooMuchText } from '@photobook/text'
import { useState } from 'react'
import type { ChosenText } from '../../shared/texts.ts'
import { fonts, loadFonts } from '../fonts.ts'
import { text } from '../text.ts'
import { Banner } from '../ui/Banner.tsx'
import { Button } from '../ui/Button.tsx'
import { Dialog } from '../ui/Dialog.tsx'
import { useBook } from './BookContext.ts'

type Props = {
  choice: TextChoice
  editor: Editor
  pageId: Id | undefined
  onShowPage: (pageId: Id) => void
  onClose: () => void
}
export type TextChoice = {
  name?: string
  found?: ImportedText
  problem?: keyof typeof text.textProblems
}

export const isTextFile = ({ name }: File): boolean => /\.(?:docx?|rtf|txt)$/i.test(name)

export function readChoice(chosen: ChosenText): TextChoice {
  if ('problem' in chosen) return chosen
  try {
    return { name: chosen.name, found: readText(chosen.file) }
  } catch (error) {
    return { problem: error instanceof TooMuchText ? 'tooLarge' : 'unreadable' }
  }
}

async function printOf(bytes: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes)))
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function ImportText({ choice, editor, pageId, onShowPage, onClose }: Props) {
  const { sessionId, importer } = useBook()
  const [isWorking, setWorking] = useState(false)
  const [hasFailed, setFailed] = useState(false)
  const { name, found } = hasFailed ? {} : choice
  const problem = hasFailed ? 'failed' : choice.problem

  async function withPhotos({ paragraphs, pictures }: ImportedText): Promise<Paragraph[]> {
    if (!pictures.length) return paragraphs
    const prints = await Promise.all(pictures.map(printOf))
    await importer.run(() => window.texts.addPictures(sessionId, pictures))
    const photos = Object.values(editor.state().history.book.photos)
    const ids = prints.map((print) => photos.find(({ fingerprint }) => fingerprint === print)?.id)
    return paragraphs.map(({ photoId, ...paragraph }) => {
      const id = photoId === undefined ? undefined : ids[Number(photoId)]
      return id ? { ...paragraph, photoId: id } : paragraph
    })
  }

  async function add(from: ImportedText): Promise<void> {
    setWorking(true)
    try {
      const paragraphs = await withPhotos(from)
      const { book } = editor.state().history
      await loadFonts({ styles: book.styles, stories: [{ id: newId(), paragraphs }] })
      const placed = placeText(book, paragraphs, pageId ?? book.pages[0]!.id, fonts)
      editor.edit(placed.commands, { name: text.importText })
      onShowPage(placed.pageId)
      onClose()
    } catch {
      setFailed(true)
      setWorking(false)
    }
  }

  const chapters = found?.paragraphs.filter(({ styleId }) => styleId === 'chapter').length ?? 0
  const leftOut = Object.entries(found?.leftOut ?? {}) as [LeftOut, number][]
  return (
    <Dialog
      title={text.importText}
      {...(found && {
        message: text.textFound(name ?? '', {
          paragraphs: found.paragraphs.length,
          chapters,
          pictures: found.pictures.length,
        }),
      })}
      onClose={isWorking ? () => {} : onClose}
      actions={
        <>
          <Button kind={found ? 'plain' : 'primary'} disabled={isWorking} onClick={onClose}>
            {found ? text.cancel : text.close}
          </Button>
          {found && (
            <Button kind="primary" disabled={isWorking} onClick={() => void add(found)}>
              {isWorking ? text.addingText : text.addText}
            </Button>
          )}
        </>
      }
    >
      {problem && <Banner kind="bad" message={text.textProblems[problem]} />}
      {found && (
        <>
          <p>{text.textPlace}</p>
          {leftOut.length > 0 && (
            <div>
              <p>{text.staysBehind}</p>
              <ul>
                {leftOut.map(([what, count]) => (
                  <li key={what}>{text.leftOut[what](count)}</li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </Dialog>
  )
}
