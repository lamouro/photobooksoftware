import type { Axis, Box, Command, Id, Point, SnapMark } from '@photobook/core'
import { useState } from 'react'

export type Preview = {
  commands: Command[]
  selection?: Id[]
  marks?: SnapMark[]
  marquee?: Box
  guide?: { axis: Axis; at: number }
  target?: Id | null
  carried?: Point
}

export type Live<T> = {
  get: () => T
  set: (value: T) => void
  subscribe: (work: () => void) => () => void
}

function createLive<T>(start: T): Live<T> {
  let value = start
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

export const useLive = <T>(start: T): Live<T> => useState(() => createLive(start))[0]
