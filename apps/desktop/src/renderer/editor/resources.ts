import type { Book } from '@photobook/core'
import { Fonts } from '@photobook/text'
import { useEffect, useState } from 'react'

const tokens = [
  'accent',
  'on-accent',
  'surface',
  'surface-2',
  'line',
  'text',
  'text-2',
  'guide-bleed',
  'guide-trim',
  'guide-safe',
  'guide-fold',
  'guide-own',
  'guide-grid',
  'guide-label',
  'snap',
  'binding',
] as const
export type Colors = Record<(typeof tokens)[number], string>

function readColors(): Colors {
  const probe = document.createElement('span')
  document.body.append(probe)
  const entries = tokens.map((name) => {
    probe.style.color = `var(--${name})`
    return [name, getComputedStyle(probe).color]
  })
  probe.remove()
  return Object.fromEntries(entries) as Colors
}

export function useColors(): Colors {
  const [colors, setColors] = useState(readColors)
  useEffect(() => {
    const update = () => setColors(readColors())
    const queries = ['(prefers-color-scheme: dark)', '(forced-colors: active)'].map((query) =>
      matchMedia(query),
    )
    for (const query of queries) query.addEventListener('change', update)
    const watcher = new MutationObserver(update)
    watcher.observe(document.documentElement, { attributes: true })
    return () => {
      for (const query of queries) query.removeEventListener('change', update)
      watcher.disconnect()
    }
  }, [])
  return colors
}

export function usePixelRatio(): number {
  const [ratio, setRatio] = useState(devicePixelRatio)
  useEffect(() => {
    const query = matchMedia(`(resolution: ${ratio}dppx)`)
    const update = () => setRatio(devicePixelRatio)
    query.addEventListener('change', update)
    return () => query.removeEventListener('change', update)
  }, [ratio])
  return ratio
}

async function readFont(file: string): Promise<Uint8Array> {
  const reply = await fetch(`/fonts/${file}`)
  if (!reply.ok) throw new Error(`${file} is not in the app`)
  return new Uint8Array(await reply.arrayBuffer())
}

type Text = Pick<Book, 'styles' | 'stories'>
const isSame = (a: Text | null, b: Text) => a?.styles === b.styles && a.stories === b.stories

export function useFonts(book: Book): { fonts: Fonts; drawable: Book | null } {
  const [fonts] = useState(() => new Fonts())
  const [ready, setReady] = useState<Text | null>(null)
  const [last, setLast] = useState<Book | null>(null)
  const { styles, stories } = book
  useEffect(() => {
    let isCurrent = true
    void fonts.load(styles, Object.values(stories), readFont).then(() => {
      if (isCurrent) setReady({ styles, stories })
    })
    return () => {
      isCurrent = false
    }
  }, [fonts, styles, stories])
  const isReady = isSame(ready, book)
  if (isReady && last !== book) setLast(book)
  return { fonts, drawable: isReady ? book : last }
}
