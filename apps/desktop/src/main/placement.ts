import { type Box, isFlag, isNumber, isShape } from '@photobook/core'

export type Placement = Box & { maximized: boolean }
export const background = { light: '#ffffff', dark: '#1f1f1f' }
export const smallest = { width: 1100, height: 700 }
const usual = { width: 1280, height: 800 }
const graspable = 100
const titleBar = 32

const side = isNumber(-1e6, 1e6)
export const isPlacement = isShape({
  x: side,
  y: side,
  width: side,
  height: side,
  maximized: isFlag,
})

const centered = (size: { width: number; height: number }, area: Box): Box => {
  const width = Math.max(smallest.width, Math.min(size.width, area.width))
  const height = Math.max(smallest.height, Math.min(size.height, area.height))
  return {
    x: Math.max(area.x, Math.round(area.x + (area.width - width) / 2)),
    y: Math.max(area.y, Math.round(area.y + (area.height - height) / 2)),
    width,
    height,
  }
}

const canBeGrasped = ({ x, y, width }: Box, area: Box) =>
  Math.min(x + width, area.x + area.width) - Math.max(x, area.x) >= graspable &&
  y >= area.y &&
  y + titleBar <= area.y + area.height

export function placeWindow(saved: Placement | undefined, main: Box, areas: Box[]): Placement {
  if (!saved) return { ...centered(usual, main), maximized: false }
  return areas.some((area) => canBeGrasped(saved, area))
    ? {
        ...saved,
        width: Math.max(smallest.width, saved.width),
        height: Math.max(smallest.height, saved.height),
      }
    : { ...centered(saved, main), maximized: saved.maximized }
}
