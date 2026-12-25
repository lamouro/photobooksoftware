import type { Book } from '@photobook/core'
import { areFontsReady, loadFonts } from '../fonts.ts'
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

export function useFonts(book: Book): Book | null {
  const [, setLoaded] = useState(0)
  const [last, setLast] = useState<Book | null>(null)
  const { styles, stories } = book
  const isReady = areFontsReady(book)
  useEffect(() => {
    if (!isReady) void loadFonts({ styles, stories }).then(() => setLoaded((count) => count + 1))
  }, [isReady, styles, stories])
  if (isReady && last !== book) setLast(book)
  return isReady ? book : last
}
