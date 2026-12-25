import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { Id } from '@photobook/core'
import { windowsName } from '@photobook/photos'
import type { GoogleProblem, GoogleResult, GoogleStage } from '../../shared/google.ts'
import {
  type ImportProgress,
  type ImportSummary,
  nothingAdded,
  type SkipReason,
} from '../../shared/photos.ts'
import { failureOf } from '../books/sqlite.ts'
import type { Account } from './account.ts'
import { GoogleError, type Net } from './net.ts'
import { type Item, Picker, type Session } from './picker.ts'

type Choice = { session: Session; handled: Set<string> }
type Batch = { paths: string[]; skipped: ImportSummary['skipped']; handled: string[] }
export type Run = {
  bookId: Id
  signal: AbortSignal
  onStage: (stage: GoogleStage) => void
  onProgress: (progress: ImportProgress) => void
  add: (paths: string[], onProgress: (progress: ImportProgress) => void) => Promise<ImportSummary>
}

const batchSize = 24
const lanes = 4
const linkTime = 50 * 60_000
const farewell = 5000
const refusedName = new Set<unknown>(['ENAMETOOLONG', 'EINVAL'])

const isProblem = (error: unknown, problem: GoogleProblem) =>
  error instanceof GoogleError && error.problem === problem

export class Adding {
  private readonly account: Account
  private readonly net: Net
  private readonly folder: string
  private readonly choices = new Map<Id, Choice>()

  constructor(account: Account, net: Net, folder: string) {
    this.account = account
    this.net = net
    this.folder = folder
  }

  private async signIn({ signal, onStage }: Pick<Run, 'signal' | 'onStage'>): Promise<void> {
    const { idEnd, hasSecret, isSignedIn } = await this.account.state()
    if (!idEnd || !hasSecret) throw new GoogleError('noKey')
    if (isSignedIn) return
    onStage('signIn')
    await this.account.signIn(signal)
  }

  private async removeSession(id: string): Promise<void> {
    await new Picker(this.account, this.net, AbortSignal.timeout(farewell))
      .remove(id)
      .catch(() => {})
  }

  async test(signal: AbortSignal): Promise<GoogleProblem | null> {
    try {
      await this.signIn({ signal, onStage: () => {} })
      const { id } = await new Picker(this.account, this.net, signal).create()
      await this.removeSession(id)
      return null
    } catch (error) {
      if (signal.aborted) return null
      if (error instanceof GoogleError) return error.problem
      throw error
    }
  }

  private async waitForChoice(picker: Picker, { bookId, signal, onStage }: Run): Promise<Choice> {
    let choice = this.choices.get(bookId)
    if (choice) {
      const session = await picker.session(choice.session.id).catch((error: unknown) => {
        if (isProblem(error, 'expired')) return null
        throw error
      })
      choice = session
        ? { ...choice, session: { ...session, address: choice.session.address } }
        : undefined
    }
    choice ??= { session: await picker.create(), handled: new Set() }
    this.choices.set(bookId, choice)
    let { session } = choice
    if (session.isPicked) return choice
    onStage('choose')
    await this.net.open(session.address, signal)
    const until = Date.now() + session.timeLeft
    while (!session.isPicked) {
      if (session.timeLeft <= 0 || Date.now() >= until) throw new GoogleError('closedEarly')
      await this.net.sleep(session.interval, signal)
      session = await picker.session(session.id)
    }
    return choice
  }

  private async download(
    picker: Picker,
    items: Item[],
    folder: string,
    renewed: (item: Item) => Promise<Item | undefined>,
    batch: Batch,
  ): Promise<{ error: unknown } | null> {
    const queue = items.entries()
    let stopped: { error: unknown } | null = null
    const fetchOne = async (index: number, item: Item): Promise<void> => {
      const path = join(folder, `${index}`, windowsName(item.name))
      await mkdir(dirname(path))
      let failure: SkipReason | 'expired' | null = await picker.download(item, path)
      const fresh = failure === 'expired' && (await renewed(item))
      if (fresh) failure = await picker.download(fresh, path)
      batch.handled.push(item.id)
      if (failure) {
        const reason = failure === 'expired' ? 'unreadable' : failure
        batch.skipped.push({ name: item.name, reason })
        return
      }
      const timestamp = `${Math.floor(Date.parse(item.madeAt) / 1000)}`
      await writeFile(`${path}.json`, JSON.stringify({ photoTakenTime: { timestamp } }))
      batch.paths.push(path)
    }
    const work = Array.from({ length: lanes }, async () => {
      for (const [index, item] of queue) {
        if (stopped) return
        await fetchOne(index, item).catch((error: unknown) => {
          if (error instanceof Error && 'code' in error && refusedName.has(error.code)) {
            batch.handled.push(item.id)
            batch.skipped.push({ name: item.name, reason: 'unreadable' })
            return
          }
          stopped ??= { error }
        })
      }
    })
    await Promise.all(work)
    return stopped
  }

  private async addPicked(
    picker: Picker,
    { session, handled }: Choice,
    { signal, onStage, onProgress, add }: Run,
    summary: ImportSummary,
  ): Promise<void> {
    onStage('download')
    let items = await picker.items(session.id)
    let listedAt = Date.now()
    let relisting: Promise<void> | null = null
    const relist = async () => {
      items = await picker.items(session.id)
      listedAt = Date.now()
    }
    const renewed = async (item: Item) => {
      if (items.get(item.id)?.address === item.address) {
        relisting ??= relist().finally(() => {
          relisting = null
        })
        await relisting
      }
      return items.get(item.id)
    }
    const waiting = [...items.values()].filter(({ id }) => !handled.has(id))
    for (const { id, name } of waiting.filter(({ isVideo }) => isVideo)) {
      summary.skipped.push({ name, reason: 'video' })
      handled.add(id)
    }
    const photos = waiting.filter(({ isVideo }) => !isVideo).map(({ id }) => id)
    await mkdir(this.folder, { recursive: true })
    for (let done = 0; done < photos.length; done += batchSize) {
      signal.throwIfAborted()
      if (Date.now() - listedAt > linkTime) await relist()
      const chosen = photos.slice(done, done + batchSize).flatMap((id) => items.get(id) ?? [])
      const report = (progress: ImportProgress) =>
        onProgress({ ...progress, done: done + progress.done, total: photos.length })
      report({ done: 0, total: 0, name: '', waiting: false })
      const folder = await mkdtemp(join(this.folder, 'google-'))
      const batch: Batch = { paths: [], skipped: [], handled: [] }
      try {
        const problem = await this.download(picker, chosen, folder, renewed, batch)
        summary.skipped.push(...batch.skipped)
        signal.throwIfAborted()
        if (batch.paths.length) {
          const added = await add(batch.paths, report)
          merge(summary, added)
          if (added.failure) return
        }
        batch.handled.forEach((id) => handled.add(id))
        if (problem) throw problem.error
      } finally {
        await rm(folder, { recursive: true, force: true, maxRetries: 5 })
      }
    }
  }

  async run(run: Run): Promise<GoogleResult> {
    const { bookId, signal } = run
    const summary = nothingAdded()
    let problem: GoogleProblem | null = null
    try {
      await this.signIn(run)
      const picker = new Picker(this.account, this.net, signal)
      await this.addPicked(picker, await this.waitForChoice(picker, run), run, summary)
    } catch (error) {
      if (error instanceof GoogleError) problem = error.problem
      else if (!signal.aborted) {
        summary.failure = failureOf(error) === 'full' ? 'full' : 'failed'
      }
    }
    const choice = this.choices.get(bookId)
    const isDone = !problem && !summary.failure
    if (choice && (signal.aborted || isDone || problem === 'expired')) {
      this.choices.delete(bookId)
      await this.removeSession(choice.session.id)
    }
    return { problem: signal.aborted ? null : problem, summary }
  }

  leave(bookId: Id): void {
    const choice = this.choices.get(bookId)
    this.choices.delete(bookId)
    if (choice) void this.removeSession(choice.session.id)
  }
}

export function merge(all: ImportSummary, part: ImportSummary): void {
  all.added += part.added
  all.duplicates += part.duplicates
  all.cancelled += part.cancelled
  all.failure = part.failure
  all.skipped.push(...part.skipped)
  all.photoIds.push(...part.photoIds)
  all.sentIds.push(...part.sentIds)
  all.lastPhotos.push(...part.lastPhotos)
}
