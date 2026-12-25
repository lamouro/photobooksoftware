import { type Book, type Id, photosOn } from '@photobook/core'
import type { Warning } from '@photobook/render/check'
import { useEffect, useMemo, useRef, useState } from 'react'
import { fonts, listFonts } from '../fonts.ts'
import type { CheckRequest } from './worker.ts'

export type CheckState = { warnings: Warning[] | null; failed: boolean; busy: boolean }
type Checked = { request: CheckRequest | null; warnings: Warning[] | null }

const pause = 400

export function useCheck(book: Book, sessionId: Id, isFull: boolean): CheckState {
  const [checked, setChecked] = useState<Checked>({ request: null, warnings: null })
  const [missing, setMissing] = useState<Id[] | null>(null)
  const [colors, setColors] = useState<Uint8Array | null>(null)
  const send = useRef<(request: CheckRequest) => void>(() => {})
  const isPrint = book.spec.profile.color === 'cmyk'
  const placed = useMemo(
    () =>
      [...photosOn(book)]
        .map((id) => `${id} ${book.photos[id]?.sourcePath}`)
        .toSorted()
        .join(' '),
    [book],
  )
  const request = useMemo<CheckRequest | null>(
    () =>
      isFull && !missing
        ? null
        : { book, sessionId, missingOriginals: missing ?? [], colors: isPrint ? colors : null },
    [book, sessionId, missing, colors, isPrint, isFull],
  )

  useEffect(() => {
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    let running: CheckRequest | null = null
    let next: CheckRequest | null = null
    let isListed = false
    const start = () => {
      if (running || !next || !isListed) return
      running = next
      next = null
      worker.postMessage({ ...running, faces: fonts.faces })
    }
    void listFonts().then(() => {
      isListed = true
      start()
    })
    worker.addEventListener('message', ({ data }: MessageEvent<Warning[] | null>) => {
      setChecked({ request: running, warnings: data })
      running = null
      start()
    })
    send.current = (wanted) => {
      next = wanted
      start()
    }
    return () => worker.terminate()
  }, [])

  useEffect(() => {
    if (!isPrint) return undefined
    let isGone = false
    void window.exporting.printColors().then(
      (table) => {
        if (!isGone) setColors(table)
      },
      () => {},
    )
    return () => {
      isGone = true
    }
  }, [isPrint])

  useEffect(() => {
    if (!isFull) return undefined
    let isGone = false
    void window.exporting.missingOriginals(sessionId).then((ids) => {
      if (!isGone) setMissing(ids.filter((id) => placed.includes(id)))
    })
    return () => {
      isGone = true
    }
  }, [isFull, sessionId, placed])

  useEffect(() => {
    if (!request) return undefined
    const wait = setTimeout(() => send.current(request), pause)
    return () => clearTimeout(wait)
  }, [request])

  const { warnings } = checked
  return {
    warnings,
    failed: Boolean(checked.request) && !warnings,
    busy: checked.request !== request || !request,
  }
}
