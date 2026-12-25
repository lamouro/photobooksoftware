const wall = /^(\d{4})[-:](\d\d)[-:](\d\d)[T ](\d\d):(\d\d)(?::(\d\d))?/
const zoneOf = /(?:Z|[+-]\d\d:\d\d)$/
const inName =
  /(?<!\d)((?:19|20)\d\d)([-_.]?)(\d\d)\2(\d\d)(?!\d(?!\d{5}(?:\d{3})?(?!\d)))(?:(?:[-_ .T]|at)*(\d\d|\d(?=[.:]))[-_.:h]?(\d\d)[-_.:m]?(\d\d)(?:\s*([ap])m(?![a-z]))?)?/i

function moment(parts: (string | undefined)[], zone = ''): string | null {
  const [year, month, day, hour = '00', minute = '00', second = '00'] = parts
  const text = `${year}-${month}-${day}T${hour}:${minute}:${second}`
  const time = Date.parse(`${text}Z`)
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(text) ? text + zone : null
}

export function dateInPhoto(value: unknown, offset: unknown): string | null {
  if (typeof value !== 'string') return null
  const parts = wall.exec(value)
  const zone = zoneOf.exec(value) ?? zoneOf.exec(typeof offset === 'string' ? offset : '')
  return parts && moment(parts.slice(1), zone?.[0])
}

function hourOf(hour: string | undefined, half: string | undefined): string | undefined {
  if (!hour) return undefined
  const twelve = half && Number(hour) <= 12
  const value = twelve ? (Number(hour) % 12) + (/p/i.test(half) ? 12 : 0) : hour
  return `${value}`.padStart(2, '0')
}

export function dateInName(name: string, now = Date.now()): string | null {
  const parts = inName.exec(name)
  if (!parts) return null
  const [, year, , month, day, hour, minute, second, half] = parts
  const found =
    moment([year, month, day, hourOf(hour, half), minute, second]) ?? moment([year, month, day])
  return found && Date.parse(`${found}Z`) <= now + 24 * 60 * 60 * 1000 ? found : null
}

export function shiftDate(takenAt: string, milliseconds: number): string {
  const zone = zoneOf.exec(takenAt)?.[0] ?? ''
  const time = Date.parse(`${takenAt.slice(0, takenAt.length - zone.length)}Z`)
  return new Date(time + milliseconds).toISOString().slice(0, 19) + zone
}
