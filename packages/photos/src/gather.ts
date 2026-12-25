import { lstat, readdir, stat } from 'node:fs/promises'
import { basename, dirname, join, resolve, sep } from 'node:path'
import { albumOf, isInTakeout, photoOf, placeOf, readSideFile, uneditedOf } from './download.ts'

export type Gathered = {
  files: string[]
  unreadable: string[]
  linked: string[]
  sidecars: Map<string, string>
  albums: Map<string, string>
}

const byName = new Intl.Collator('en', { numeric: true }).compare

async function walk(folder: string, found: Omit<Gathered, 'albums'>): Promise<void> {
  const entries = await readdir(folder, { withFileTypes: true }).catch(() => undefined)
  if (!entries) {
    found.unreadable.push(folder)
    return
  }
  for (const entry of entries.toSorted((a, b) => byName(a.name, b.name))) {
    const path = join(folder, entry.name)
    const about = entry.isSymbolicLink() ? await lstat(path).catch(() => undefined) : entry
    if (!about) found.unreadable.push(path)
    else if (about.isSymbolicLink()) found.linked.push(path)
    else if (about.isDirectory()) await walk(path, found)
    else if (about.isFile()) found.files.push(path)
  }
}

export async function gather(paths: string[], unpackedIn?: string): Promise<Gathered> {
  const found = {
    files: [] as string[],
    unreadable: [],
    linked: [],
    sidecars: new Map<string, string>(),
  }
  for (const path of new Set(paths.map((each) => resolve(each)))) {
    const about = await stat(path).catch(() => undefined)
    if (about?.isDirectory()) await walk(path, found)
    else found.files.push(path)
  }
  const files = new Set(found.files)
  const places = Map.groupBy(files, placeOf)
  const folders = new Set(paths.map((path) => dirname(resolve(path))))
  const beside = await Promise.all(
    [...folders].map(async (folder) =>
      (await readdir(folder).catch(() => [])).map((name) => join(folder, name)),
    ),
  )
  const titles = new Map<string, string>()
  const isDownload = (path: string) =>
    isInTakeout(path) || Boolean(unpackedIn && path.startsWith(unpackedIn + sep))
  for (const path of new Set([...files, ...beside.flat()])) {
    const place = placeOf(path)
    if (!path.toLowerCase().endsWith('.json')) {
      if (isInTakeout(path) && path.toLowerCase().endsWith('.html')) files.delete(path)
      continue
    }
    const photo = photoOf(places, place)
    for (const each of places.get(photo ?? '') ?? []) {
      if (!found.sidecars.has(each) || dirname(each) === dirname(path))
        found.sidecars.set(each, path)
    }
    if (photo || !files.has(path)) {
      files.delete(path)
      continue
    }
    const side = await readSideFile(path).catch(() => null)
    if (typeof side?.title === 'string' && !side.photoTakenTime)
      titles.set(dirname(place), side.title)
    if (side?.title !== undefined || isDownload(path)) files.delete(path)
  }
  const albums = new Map<string, string>()
  const twins = Map.groupBy(found.sidecars.keys(), (path) => basename(path))
  const sideOfTwin = async (path: string) => {
    for (const twin of twins.get(basename(path)) ?? []) {
      const sizes = await Promise.all([path, twin].map(async (each) => (await stat(each)).size))
      if (sizes[0] === sizes[1]) return found.sidecars.get(twin)
    }
    return undefined
  }
  for (const path of files) {
    const [unedited = ''] = places.get(uneditedOf(placeOf(path)) ?? '') ?? []
    const side =
      found.sidecars.get(path) ??
      found.sidecars.get(unedited) ??
      (isInTakeout(path) ? await sideOfTwin(path) : undefined)
    if (side) found.sidecars.set(path, side)
    const album = albumOf(path, titles, unpackedIn)
    if (album) albums.set(path, album)
  }
  return { ...found, files: [...files], albums }
}
