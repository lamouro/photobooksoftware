import type { Id } from '@photobook/core'
import { useEffect, useRef, useState } from 'react'
import { drawScene, looksSame, nearby, type Scene } from './draw.ts'
import './ScenePicture.css'

export function useStable(scene: Scene): Scene {
  const [kept, setKept] = useState(scene)
  const next = looksSame(kept, scene) ? kept : scene
  if (next !== kept) setKept(next)
  return next
}

type Props = {
  make: () => Scene | null
  sessionId: Id
  shape: number
  size?: keyof typeof heights
}

const heights = { strip: 80, page: 80, card: 120, large: 360 }

export function ScenePicture({ make, sessionId, shape, size = 'card' }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [isSeen, setSeen] = useState(false)
  const height = Math.round(heights[size] * Math.min(2, devicePixelRatio))

  useEffect(() => {
    const element = canvas.current
    if (!element) return undefined
    element.style.setProperty('aspect-ratio', String(shape))
    const watcher = new IntersectionObserver(([entry]) => setSeen(entry?.isIntersecting ?? false), {
      rootMargin: nearby,
    })
    watcher.observe(element)
    return () => watcher.disconnect()
  }, [shape])

  useEffect(() => {
    if (!isSeen) return undefined
    let isWanted = true
    void (async () => {
      const scene = make()
      const picture = scene && (await drawScene(scene, sessionId, height, () => isWanted))
      const element = canvas.current
      if (!picture || !element) return
      element.width = picture.width
      element.height = picture.height
      element.getContext('2d')?.drawImage(picture, 0, 0)
    })()
    return () => {
      isWanted = false
    }
  }, [isSeen, make, sessionId, height])

  return <canvas ref={canvas} aria-hidden className={`scene scene-${size}`} width={1} height={1} />
}
