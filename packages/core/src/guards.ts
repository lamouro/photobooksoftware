export type Guard<T> = (value: unknown) => value is T
type Guarded<G> = G extends Guard<infer T> ? T : never
type Fields = Record<string, Guard<unknown>>
type Shape<F extends Fields> = { [K in keyof F]: Guarded<F[K]> }

export const isText =
  (limit: number): Guard<string> =>
  (value): value is string =>
    typeof value === 'string' && value.length <= limit

export const isNumber =
  (low = -1e12, high = 1e12): Guard<number> =>
  (value): value is number =>
    typeof value === 'number' && value >= low && value <= high

export const isWhole =
  (low: number, high = Number.MAX_SAFE_INTEGER): Guard<number> =>
  (value): value is number =>
    Number.isInteger(value) && isNumber(low, high)(value)

export const isFlag: Guard<boolean> = (value) => typeof value === 'boolean'

export const isOneOf =
  <const T extends string | number>(...choices: T[]): Guard<T> =>
  (value): value is T =>
    choices.some((choice) => choice === value)

export const orNull =
  <T>(guard: Guard<T>): Guard<T | null> =>
  (value): value is T | null =>
    value === null || guard(value)

export const either =
  <A, B>(first: Guard<A>, second: Guard<B>): Guard<A | B> =>
  (value): value is A | B =>
    first(value) || second(value)

export const isListOf =
  <T>(guard: Guard<T>, limit = 100_000): Guard<T[]> =>
  (value): value is T[] =>
    Array.isArray(value) && value.length <= limit && value.every(guard)

export const shorten = (text: string, most: number): string =>
  text.slice(0, most).replace(/[\uD800-\uDBFF]$/, '')

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const fits = (value: Record<string, unknown>, fields: Fields) =>
  Object.entries(value).every(([key, item]) => Object.hasOwn(fields, key) && fields[key]?.(item))

export const isPart =
  <F extends Fields>(fields: F): Guard<Partial<Shape<F>>> =>
  (value): value is Partial<Shape<F>> =>
    isObject(value) && fits(value, fields)

export const isShape =
  <F extends Fields, O extends Fields = Record<string, never>>(
    fields: F,
    optional?: O,
  ): Guard<Shape<F> & Partial<Shape<O>>> =>
  (value): value is Shape<F> & Partial<Shape<O>> =>
    isObject(value) &&
    Object.keys(fields).every((key) => Object.hasOwn(value, key)) &&
    fits(value, { ...fields, ...optional })

export const isId: Guard<string> = (value): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9][\w.:-]{0,99}$/.test(value)

export const isRecordOf =
  <T>(guard: Guard<T>): Guard<Record<string, T>> =>
  (value): value is Record<string, T> =>
    isObject(value) && Object.entries(value).every(([key, item]) => isId(key) && guard(item))
