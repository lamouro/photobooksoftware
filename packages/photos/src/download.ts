import { readFile, stat } from 'node:fs/promises'
import { basename, dirname, extname, join, parse, relative, sep } from 'node:path'

type SideFile = {
  title?: unknown
  description?: unknown
  photoTakenTime?: { timestamp?: unknown }
}

const largestSideFile = 1024 * 1024
const longestName = 200
const cutNamesFrom = 40
const takeout = /^(.*?)(?:-\d{3})?(?: \(\d+\))?([\\/]Takeout[\\/].*)$/s
const zipEnding = /(?:-\d{8}T\d{6}Z)?(?:-\d{1,2})?-\d{3}$/
const yearFolder = /^(?:photos?|fotos?|foto['’]s) (?:from|de|del|du|von|uit|från|fra) \d{4}$/iu
const edited =
  /^(.+)-(?:edited|bearbeitet|modifié|editado|editada|modificato|bewerkt)(\(\d+\))?(\.[^.]+)$/iu

export async function readSideFile(path: string): Promise<SideFile | null> {
  const { size } = await stat(path)
  if (size > largestSideFile) return null
  const side: unknown = JSON.parse(await readFile(path, 'utf8'))
  return typeof side === 'object' ? side : null
}

export function placeOf(path: string): string {
  const [, start = '', rest] = takeout.exec(path) ?? []
  return rest ? start + rest : path
}

export const isInTakeout = (path: string): boolean => takeout.test(path)

export function photoOf(photos: ReadonlyMap<string, unknown>, json: string): string | undefined {
  const folder = dirname(json)
  const stem = basename(json, extname(json))
  const [, name = stem, copy = ''] = /^(.*)(\(\d+\))$/.exec(stem) ?? []
  for (let end = name.length; end > 0; end = name.lastIndexOf('.', end - 1)) {
    const { name: start, ext } = parse(name.slice(0, end))
    const photo = join(folder, `${start}${copy}${ext}`)
    if (photos.has(photo)) return photo
  }
  if (stem.length < cutNamesFrom) return undefined
  return [...photos.keys()].find((photo) => photo !== json && photo.startsWith(join(folder, stem)))
}

export function uneditedOf(photo: string): string | undefined {
  const [, name, copy = '', ending] = edited.exec(basename(photo)) ?? []
  return name && join(dirname(photo), `${name}${copy}${ending}`)
}

export function albumOf(
  path: string,
  titles: ReadonlyMap<string, string>,
  unpackedIn: string | undefined,
): string {
  const place = placeOf(path)
  const inTakeout = isInTakeout(path)
  const parts = inTakeout
    ? place.slice(place.indexOf(`${sep}Takeout${sep}`) + 1).split(sep)
    : unpackedIn && path.startsWith(unpackedIn + sep)
      ? relative(unpackedIn, path).split(sep)
      : []
  const isInFolder = parts.length > (inTakeout ? 3 : 2)
  const zip = parts[0]?.replace(/ \(\d+\)$/, '').replace(zipEnding, '') ?? ''
  const fallback = inTakeout || zip === 'Photos' ? '' : zip
  const name = titles.get(dirname(place)) ?? (isInFolder ? (parts.at(-2) ?? '') : fallback)
  return yearFolder.test(name) ? '' : name.trim().slice(0, longestName)
}
