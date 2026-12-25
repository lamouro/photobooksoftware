import {
  type Axis,
  type Box,
  type Command,
  type Id,
  type Page,
  type Point,
  type SnapMark,
  type Spread,
  spreadPages,
} from '@photobook/core'
import { useState, useSyncExternalStore } from 'react'

export type Preview = {
  commands: Command[]
  selection?: Id[]
  marks?: SnapMark[]
  marquee?: Box
  guide?: { axis: Axis; at: number }
  target?: Id | null
  carried?: Point
}

type Shown = Preview & { madeOn: Page[] }

export type Live = {
  get: () => Shown | null
  set: (value: Shown | null) => void
  subscribe: (work: () => void) => () => void
}

function createLive(): Live {
  let value: Shown | null = null
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set: (next) => {
      if (next === value) return
      value = next
      for (const listener of listeners) listener()
    },
    subscribe: (work) => {
      listeners.add(work)
      return () => {
        listeners.delete(work)
      }
    },
  }
}

export const useLive = (): Live => useState(createLive)[0]

export function previewOn(live: Live, spread: Spread): Preview | null {
  const shown = live.get()
  const pages = spreadPages(spread)
  const isCurrent =
    shown?.madeOn.length === pages.length &&
    shown.madeOn.every((page, index) => page === pages[index])
  return isCurrent ? shown : null
}

export const usePreview = (live: Live, spread: Spread): Preview | null =>
  useSyncExternalStore(live.subscribe, () => previewOn(live, spread))
