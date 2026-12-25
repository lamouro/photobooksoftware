import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { join } from 'node:path'
import { parentPort, workerData } from 'node:worker_threads'
import { Fonts } from '@photobook/text'
import sharp from 'sharp'
import { writeEbook } from './epub.ts'
import { writeIllustratorPackage } from './illustrator.ts'
import { checkPdf } from './check-pdf.ts'
import { Inks } from './inks.ts'
import { inspectPdf } from './inspect.ts'
import {
  coverLeaves,
  ebookLeaves,
  homeLeaves,
  type Leaves,
  pageLeaves,
  pagesIn,
  trimmedLeaves,
} from './leaves.ts'
import type {
  CheckJob,
  Failure,
  Job,
  Message,
  PhotoKind,
  ProofJob,
  Task,
  Written,
} from './messages.ts'
import type { Original } from './pictures.ts'
import { writePrintPdf } from './print.ts'
import { proofTable } from './proof.ts'
import { wallLeaves, writeWallPicture } from './wall.ts'
import { stylesFor, writePictures, writeSharedPdf } from './share.ts'

class Failed extends Error {
  readonly failure: Failure

  constructor(failure: Failure) {
    super(failure.reason)
    this.failure = failure
  }
}

const keptPhotos = 4
const homeDensity = 200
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

type Tools = {
  job: Job
  fonts: Fonts
  read: (photoId: string, want: PhotoKind) => Promise<Original | null>
  original: (photoId: string) => Promise<Original>
}

function countSteps(total: number) {
  let done = 0
  const report = () => send({ kind: 'progress', done: Math.min(done, total), total })
  report()
  return {
    step: () => {
      done++
      report()
    },
    done: () => done,
    goBack: (to: number) => {
      done = to
    },
  }
}

async function run(job: Job): Promise<Written[]> {
  const { book, task } = job
  const fonts = new Fonts(job.faces)
  await fonts.load(stylesFor(book, task), Object.values(book.stories), async (file) => {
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
  const working = join(job.folder, '.profiles')
  mkdirSync(working)
  const tools = { job, fonts, read, original }
  const written = await (isPrint(task)
    ? makePrint(tools, task, working)
    : makeCopies(tools, task, working))
  rmSync(working, { recursive: true })
  return written
}

type Paper = 'print' | 'illustrator' | 'wall'
type PrintTask = Extract<Task, { kind: Paper }>
type CopyTask = Exclude<Task, { kind: Paper }> | { kind: 'wall'; format: 'jpg' | 'tiff' }

const isPrint = (task: Task): task is Exclude<Task, CopyTask> =>
  task.kind === 'print' ||
  task.kind === 'illustrator' ||
  (task.kind === 'wall' && task.format === 'pdf')

const kept = (file: string): Written => ({ file, quality: 100, lowestDensity: null })

async function makeCopies(
  { job, fonts, read, original }: Tools,
  task: CopyTask,
  working: string,
): Promise<Written[]> {
  const { book, folder, profiles, name } = job
  const profile = join(working, 'rgb.icc')
  writeFileSync(profile, profiles.rgb)
  const inks = await Inks.open('rgb', profile)
  const small = async (photoId: string) => (await read(photoId, 'preview')) ?? original(photoId)
  if (task.kind === 'share') {
    const leaves = trimmedLeaves(book, fonts, task)
    const { step } = countSteps(leaves.count)
    const file = `${name}.pdf`
    await writeSharedPdf({
      path: join(folder, file),
      leaves,
      title: book.title,
      author: book.author,
      watermark: task.watermark,
      output: { inks, fonts, original: small },
      onLeaf: step,
    })
    return [kept(file)]
  }
  const output = { inks, fonts, original }
  if (task.kind === 'ebook') {
    const leaves = ebookLeaves(book, fonts, task.range)
    const { step } = countSteps(leaves.count)
    const file = `${name}.epub`
    await writeEbook({ path: join(folder, file), working, book, leaves, output, onLeaf: step })
    return [kept(file)]
  }
  if (task.kind === 'pictures') {
    const { names, ...leaves } = trimmedLeaves(book, fonts, task)
    const { step } = countSteps(leaves.count)
    const { format, density } = task
    const files = await writePictures({
      folder,
      leaves,
      names,
      format,
      density,
      output,
      onLeaf: step,
    })
    return files.map(kept)
  }
  if (task.kind === 'wall') {
    const { step } = countSteps(1)
    const own = join(working, 'cmyk.icc')
    writeFileSync(own, profiles.cmyk.bytes)
    const finish = book.spec.profile.color === 'cmyk' ? await Inks.open('cmyk', own) : inks
    const leaves = wallLeaves(book, fonts)
    const file = await writeWallPicture({
      folder,
      name,
      format: task.format,
      leaves,
      output,
      finish,
    })
    step()
    return [kept(file)]
  }
  const leaves = homeLeaves(book, fonts, task.range, task.layout)
  const { step } = countSteps(leaves.count)
  const names = Array.from({ length: leaves.count }, (_, index) => `sheet-${index + 1}`)
  const files = await writePictures({
    folder,
    leaves,
    names,
    format: 'jpg',
    density: homeDensity,
    output,
    onLeaf: step,
  })
  return files.map(kept)
}

async function makePrint(
  { job, fonts, read, original }: Tools,
  task: PrintTask,
  working: string,
): Promise<Written[]> {
  const { book, folder, profiles } = job
  const { profile } = book.spec
  const asOnScreen = async (photoId: string) =>
    (await read(photoId, 'preview')) ?? original(photoId)
  const paths = { cmyk: join(working, 'cmyk.icc'), rgb: join(working, 'rgb.icc') }
  writeFileSync(paths.cmyk, profiles.cmyk.bytes)
  writeFileSync(paths.rgb, profiles.rgb)
  const inks = await Inks.open(profile.color, paths[profile.color]).catch(() => {
    throw new Failed({ reason: 'profile', detail: profiles.cmyk.name })
  })

  const range = task.kind === 'illustrator' ? task.range : null
  const isWall = task.kind === 'wall'
  const pages = isWall ? wallLeaves(book, fonts) : pageLeaves(book, fonts, range)
  const cover = range || isWall ? null : coverLeaves(book, fonts)
  const prints: { file: string; leaves: Leaves; limit: number }[] = [
    {
      file: isWall ? `${job.name}.pdf` : task.kind === 'print' ? 'pages.pdf' : 'book.pdf',
      leaves: pages,
      limit: profile.pageFileLimit,
    },
    ...(cover ? [{ file: 'cover.pdf', leaves: cover, limit: profile.coverFileLimit }] : []),
  ]
  const sheets = pages.count + (cover?.count ?? 0)
  const extra =
    task.kind === 'illustrator' ? pagesIn(book, range).length + Number(Boolean(cover)) : 0
  const steps = countSteps(sheets * 2 + extra)

  const written: Written[] = []
  for (const { file, leaves, limit } of prints) {
    const path = join(folder, file)
    const before = steps.done()
    const quality = await writePrintPdf({
      path,
      leaves,
      title: book.title,
      author: book.author,
      limit,
      profiles: { cmyk: { ...profiles.cmyk, path: paths.cmyk }, rgb: paths.rgb },
      output: { inks, fonts, original },
      onLeaf: steps.step,
      onRetry: () => steps.goBack(before),
    })
    if (quality === null) throw new Failed({ reason: 'tooLarge', file })
    const { problems, lowestDensity } = await inspectPdf(
      path,
      leaves,
      { inks, fonts, original: asOnScreen },
      steps.step,
      { inks, fonts, original },
    )
    if (problems.length) throw new Failed({ reason: 'inspection', file, problems })
    written.push({ file, quality, lowestDensity })
  }
  if (task.kind === 'illustrator') {
    const { name, script } = job
    const output = { inks, fonts, original }
    await writeIllustratorPackage({
      folder,
      book,
      name,
      script,
      embedPhotos: task.embedPhotos,
      range,
      output,
      onPage: steps.step,
    })
  }
  if (task.kind === 'print' && task.notes !== null) {
    writeFileSync(join(folder, 'order-notes.txt'), task.notes)
  }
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
    const job = workerData as Job | ProofJob | CheckJob
    if ('task' in job) send({ kind: 'done', files: await run(job) })
    else if ('path' in job) send({ kind: 'report', report: checkPdf(job) })
    else send({ kind: 'table', table: await proofTable(job.profile) })
  } catch (error) {
    send({ kind: 'failed', ...failureOf(error) })
  }
  port.close()
}
