import { lstat, readdir, stat } from 'node:fs/promises'
import { basename, dirname, extname, join, parse, resolve } from 'node:path'

export type Gathered = {
  files: string[]
  unreadable: string[]
  linked: string[]
  sidecars: Map<string, string>
}

const byName = new Intl.Collator('en', { numeric: true }).compare

async function walk(folder: string, found: Gathered): Promise<void> {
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

function sidecarOf(photos: Set<string>, json: string): string | undefined {
  const stem = basename(json, extname(json))
  const [, name = stem, copy = ''] = /^(.*)(\(\d+\))$/.exec(stem) ?? []
  for (let end = name.length; end > 0; end = name.lastIndexOf('.', end - 1)) {
    const { name: start, ext } = parse(name.slice(0, end))
    const photo = join(dirname(json), `${start}${copy}${ext}`)
    if (photos.has(photo)) return photo
  }
  return undefined
}

export async function gather(paths: string[]): Promise<Gathered> {
  const found: Gathered = { files: [], unreadable: [], linked: [], sidecars: new Map() }
  for (const path of new Set(paths.map((each) => resolve(each)))) {
    const about = await stat(path).catch(() => undefined)
    if (about?.isDirectory()) await walk(path, found)
    else found.files.push(path)
  }
  const files = new Set(found.files)
  const folders = new Set(paths.map((path) => dirname(resolve(path))))
  const beside = await Promise.all(
    [...folders].map(async (folder) =>
      (await readdir(folder).catch(() => [])).map((name) => join(folder, name)),
    ),
  )
  for (const json of new Set([...files, ...beside.flat()])) {
    const photo = json.toLowerCase().endsWith('.json') && sidecarOf(files, json)
    if (!photo) continue
    found.sidecars.set(photo, json)
    files.delete(json)
  }
  return { ...found, files: [...files] }
}
