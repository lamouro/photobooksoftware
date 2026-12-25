import {
  type Guard,
  type Id,
  isFlag,
  isListOf,
  isNumber,
  isOneOf,
  isPart,
  isShape,
  isText,
  orNull,
} from '@photobook/core'
import { modelIds, type Option, type Suggestion } from '@photobook/ai'
import { join } from 'node:path'
import type { AiChoices } from '../../shared/ai.ts'
import { readJson, writeJson } from '../json-file.ts'

type Amounts = Record<string, number>
type Caption = Extract<Suggestion, { kind: 'caption' }>
type SavedCaption = { wording: string; options: Option[] }

const startingChoices: AiChoices = { model: 'claude-opus-5-6', limit: 5, hasAgreed: false }
export const isChoices = isPart({
  model: isOneOf(...modelIds),
  pickModel: isOneOf(...modelIds),
  limit: orNull(isNumber(0, 10_000)),
  hasAgreed: isFlag,
  service: isOneOf('claude', 'ollama'),
  localModel: isText(300),
  hasAgreedLocally: isFlag,
})
const isSavedCaption: Guard<SavedCaption> = isShape({
  wording: isText(100),
  options: isListOf(isShape({ text: isText(1000), check: isFlag }), 3),
})

const entriesOf = (value: unknown): [string, unknown][] =>
  Object.entries(typeof value === 'object' && value ? value : {})

const amountsIn = (path: string): Amounts =>
  Object.fromEntries(
    entriesOf(readJson(path)).filter((entry): entry is [string, number] => isNumber(0)(entry[1])),
  )

const monthOf = (time: Date): string =>
  `month ${time.getFullYear()}-${String(time.getMonth() + 1).padStart(2, '0')}`
const bookKey = (bookId: Id): string => `book ${bookId}`

export class AiStore {
  private readonly folder: string
  private readonly now: () => Date

  constructor(folder: string, now = () => new Date()) {
    this.folder = folder
    this.now = now
  }

  get choices(): AiChoices {
    const known = entriesOf(readJson(join(this.folder, 'choices.json'))).filter(([key, value]) =>
      isChoices({ [key]: value }),
    )
    return { ...startingChoices, ...Object.fromEntries(known) }
  }

  change(values: Partial<AiChoices>): void {
    writeJson(join(this.folder, 'choices.json'), { ...this.choices, ...values })
  }

  private get spending(): Amounts {
    return amountsIn(join(this.folder, 'spending.json'))
  }

  get spentThisMonth(): number {
    return this.spending[monthOf(this.now())] ?? 0
  }

  spentOn(bookId: Id): number {
    return this.spending[bookKey(bookId)] ?? 0
  }

  spend(cost: number, bookId?: Id): void {
    const { spending } = this
    for (const key of [monthOf(this.now()), ...(bookId ? [bookKey(bookId)] : [])]) {
      spending[key] = (spending[key] ?? 0) + cost
    }
    writeJson(join(this.folder, 'spending.json'), spending)
  }

  private captionsFile(bookId: Id): string {
    return join(this.folder, 'captions', `${bookId}.json`)
  }

  private savedCaptions(bookId: Id): Record<Id, SavedCaption> {
    return Object.fromEntries(
      entriesOf(readJson(this.captionsFile(bookId))).filter((entry): entry is [Id, SavedCaption] =>
        isSavedCaption(entry[1]),
      ),
    )
  }

  captions(bookId: Id, wordings: ReadonlyMap<Id, string>): Caption[] {
    const saved = this.savedCaptions(bookId)
    return [...wordings].flatMap(([photoId, wording]) => {
      const found = saved[photoId]
      return found?.wording === wording
        ? [{ kind: 'caption', photoId, options: found.options } as const]
        : []
    })
  }

  saveCaptions(bookId: Id, wordings: ReadonlyMap<Id, string>, suggestions: Suggestion[]): void {
    const added = suggestions.flatMap((suggestion) => {
      const wording = suggestion.kind === 'caption' && wordings.get(suggestion.photoId)
      return wording ? [[suggestion.photoId, { wording, options: suggestion.options }]] : []
    })
    if (!added.length) return
    writeJson(this.captionsFile(bookId), {
      ...this.savedCaptions(bookId),
      ...Object.fromEntries(added),
    })
  }
}
