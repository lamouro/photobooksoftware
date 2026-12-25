import {
  type Guard,
  type Id,
  isId,
  isListOf,
  isOneOf,
  isShape,
  isText,
  isWhole,
  orNull,
} from '@photobook/core'

export type Wording = {
  style: 'plain' | 'warm' | 'playful' | 'match'
  length: 'few' | 'one' | 'two'
  language: string
  notes: string
  examples: string[]
}
export type ChapterFacts = { id: Id; name: string; from: string | null; to: string | null }

export type Task =
  | { kind: 'captions'; photoIds: Id[]; wording: Wording }
  | { kind: 'chapters'; chapters: (ChapterFacts & { photoIds: Id[] })[]; wording: Wording }
  | { kind: 'titles'; chapters: ChapterFacts[]; photoIds: Id[]; wording: Wording }
  | { kind: 'intro'; chapters: ChapterFacts[]; wording: Wording }
  | { kind: 'tidy'; paragraphs: string[] }
  | {
      kind: 'fit'
      paragraphs: string[]
      direction: 'shorten' | 'lengthen'
      characters: number
    }
  | { kind: 'choose'; photoIds: Id[]; amount: number }
  | { kind: 'pick'; photoIds: Id[] }
export type TaskKind = Task['kind']

export type Option = { text: string; check: boolean }
export type Suggestion =
  | { kind: 'caption'; photoId: Id; options: Option[] }
  | { kind: 'chapter'; chapterId: Id; options: Option[] }
  | { kind: 'title'; title: string; subtitle: string; check: boolean }
  | { kind: 'intro'; text: string; check: boolean }
  | { kind: 'text'; versions: string[][] }
  | { kind: 'choice'; photoId: Id; score: number; reason: string }

export const mostKeyPhotos = 12
export const mostChapterPhotos = 4
export const mostPhotosToChoose = 200
export const mostExamples = 10
export const mostCharacters = 20_000

const isWording: Guard<Wording> = isShape({
  style: isOneOf('plain', 'warm', 'playful', 'match'),
  length: isOneOf('few', 'one', 'two'),
  language: isText(100),
  notes: isText(5000),
  examples: isListOf(isText(1000), mostExamples),
})
const chapter = { id: isId, name: isText(1000), from: orNull(isText(40)), to: orNull(isText(40)) }
const isChapters: Guard<ChapterFacts[]> = isListOf(isShape(chapter), 500)
const isParagraphs: Guard<string[]> = (value): value is string[] =>
  isListOf(isText(mostCharacters))(value) && value.join('').length <= mostCharacters

const guards: { [K in TaskKind]: Guard<Extract<Task, { kind: K }>> } = {
  captions: isShape({ kind: isOneOf('captions'), photoIds: isListOf(isId), wording: isWording }),
  chapters: isShape({
    kind: isOneOf('chapters'),
    chapters: isListOf(isShape({ ...chapter, photoIds: isListOf(isId, mostChapterPhotos) }), 500),
    wording: isWording,
  }),
  titles: isShape({
    kind: isOneOf('titles'),
    chapters: isChapters,
    photoIds: isListOf(isId, mostKeyPhotos),
    wording: isWording,
  }),
  intro: isShape({ kind: isOneOf('intro'), chapters: isChapters, wording: isWording }),
  tidy: isShape({ kind: isOneOf('tidy'), paragraphs: isParagraphs }),
  fit: isShape({
    kind: isOneOf('fit'),
    paragraphs: isParagraphs,
    direction: isOneOf('shorten', 'lengthen'),
    characters: isWhole(1, mostCharacters),
  }),
  choose: isShape({
    kind: isOneOf('choose'),
    photoIds: isListOf(isId, mostPhotosToChoose),
    amount: isWhole(1, mostPhotosToChoose),
  }),
  pick: isShape({ kind: isOneOf('pick'), photoIds: isListOf(isId) }),
}

export const isTask: Guard<Task> = (value): value is Task =>
  Object.values(guards).some((guard) => guard(value))
