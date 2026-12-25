import { encode } from 'uqr'

const quiet = 4

export function drawCode(link: string): { size: number; path: string } {
  const { size, data } = encode(link, { ecc: 'M', border: quiet })
  const path = data
    .flatMap((row, y) => row.flatMap((isDark, x) => (isDark ? [`M${x} ${y}h1v1h-1z`] : [])))
    .join('')
  return { size, path }
}
