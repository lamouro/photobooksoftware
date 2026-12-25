import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { join } from 'node:path'
import { parentPort, workerData } from 'node:worker_threads'
import { Fonts } from '@photobook/text'
import sharp from 'sharp'
import { writeIllustratorPackage } from './illustrator.ts'
import { Inks } from './inks.ts'
import { inspectPdf } from './inspect.ts'
import { coverLeaves, type Leaves, pageLeaves } from './leaves.ts'
import type { Failure, Job, Message, PhotoKind, Written } from './messages.ts'
import type { Original } from './pictures.ts'
import { writePrintPdf } from './print.ts'

class Failed extends Error {
  readonly failure: Failure

  constructor(failure: Failure) {
    super(failure.reason)
    this.failure = failure
  }
}

const keptPhotos = 4
const port = parentPort
const send = (message: Message) => port?.postMessage(message)

function photoReader({ book }: Job) {
  const kept = new Map<string, Original>()
  return async (photoId: string, want: PhotoKind): Promise<Original | null> => {
    const key = `${want} ${photoId}`
    const known = kept.get(key)
    if (known) return known
    const photo = book.photos[photoId]
    if (!photo || !port) return null
    const answer = once(port, 'message')
    send({ kind: 'photo', photoId, want })
    const [bytes]: (Uint8Array | null)[] = await answer
    if (!bytes) return null
    const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length)
    const { width, height } = want === 'original' ? photo : await sharp(buffer).metadata()
    const picture = { bytes: buffer, width, height }
    const [oldest] = kept.keys()
    if (kept.size >= keptPhotos && oldest) kept.delete(oldest)
    kept.set(key, picture)
    return picture
  }
}

async function run(job: Job): Promise<Written[]> {
  const { book, folder, profiles } = job
  const { profile } = book.spec
  const fonts = new Fonts(job.faces)
  await fonts.load(book.styles, Object.values(book.stories), async (file) => {
    const bytes = job.fonts[file]
    if (!bytes) throw new Error(`${file} was not sent`)
    return bytes
  })
  const read = photoReader(job)
  const original = async (photoId: string) => {
    const found = await read(photoId, 'original')
    if (!found) throw new Failed({ reason: 'missingPhoto', photoId })
    return found
  }
  const asOnScreen = async (photoId: string) =>
    (await read(photoId, 'preview')) ?? original(photoId)

  const working = join(folder, '.profiles')
  mkdirSync(working)
  const paths = { cmyk: join(working, 'cmyk.icc'), rgb: join(working, 'rgb.icc') }
  writeFileSync(paths.cmyk, profiles.cmyk.bytes)
  writeFileSync(paths.rgb, profiles.rgb)
  const inks = await Inks.open(profile.color, paths[profile.color]).catch(() => {
    throw new Failed({ reason: 'profile', detail: profiles.cmyk.name })
  })

  const pages = pageLeaves(book, fonts)
  const cover = coverLeaves(book, fonts)
  const prints: { file: string; leaves: Leaves; limit: number }[] = [
    {
      file: job.kind === 'print' ? 'pages.pdf' : 'book.pdf',
      leaves: pages,
      limit: profile.pageFileLimit,
    },
    ...(cover ? [{ file: 'cover.pdf', leaves: cover, limit: profile.coverFileLimit }] : []),
  ]
  const sheets = pages.count + (cover?.count ?? 0)
  const extra = job.kind === 'illustrator' ? book.pages.length + (cover?.count ?? 0) : 0
  const total = sheets * 2 + extra
  let done = 0
  const report = () => send({ kind: 'progress', done: Math.min(done, total), total })
  const step = () => {
    done++
    report()
  }
  report()

  const written: Written[] = []
  for (const { file, leaves, limit } of prints) {
    const path = join(folder, file)
    const before = done
    const quality = await writePrintPdf({
      path,
      leaves,
      title: book.title,
      author: book.author,
      limit,
      profiles: { cmyk: { ...profiles.cmyk, path: paths.cmyk }, rgb: paths.rgb },
      output: { inks, fonts, original },
      onLeaf: step,
      onRetry: () => {
        done = before
      },
    })
    if (quality === null) throw new Failed({ reason: 'tooLarge', file })
    const { problems, lowestDensity } = await inspectPdf(
      path,
      leaves,
      { inks, fonts, original: asOnScreen },
      step,
    )
    if (problems.length) throw new Failed({ reason: 'inspection', file, problems })
    written.push({ file, quality, lowestDensity })
  }
  if (job.kind === 'illustrator') {
    const { name, script, embedPhotos } = job
    const output = { inks, fonts, original }
    await writeIllustratorPackage({
      folder,
      book,
      name,
      script,
      embedPhotos,
      output,
      onPage: step,
    })
  }
  rmSync(working, { recursive: true })
  return written
}

function failureOf(error: unknown): Failure {
  if (error instanceof Failed) return error.failure
  const { code = '', message } = error as NodeJS.ErrnoException
  if (code === 'ENOSPC') return { reason: 'full', detail: message }
  if (/^E[A-Z]+$/.test(code)) return { reason: 'cannotWrite', detail: message }
  return { reason: 'broken', detail: message }
}

sharp.cache(false)
if (port) {
  try {
    send({ kind: 'done', files: await run(workerData) })
  } catch (error) {
    send({ kind: 'failed', ...failureOf(error) })
  }
  port.close()
}
