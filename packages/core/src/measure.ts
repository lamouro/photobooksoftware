import { points, type Unit } from './units.ts'

const names: Record<string, number> = { ...points, '"': points.in, '”': points.in, '°': 1 }
const token = /\s*(?:(\d+(?:[.,]\d+)?|[.,]\d+)\s*(pt|in|cm|mm|["”°])?|([-+−*×/÷()]))/iy

type Token = { amount: number; isLength: boolean } | { sign: string }

function tokens(text: string): Token[] | null {
  const found: Token[] = []
  token.lastIndex = 0
  while (text.slice(token.lastIndex).trim()) {
    const match = token.exec(text)
    if (!match) return null
    const [, amount, unit, sign = ''] = match
    found.push(
      amount === undefined
        ? { sign: { '−': '-', '×': '*', '÷': '/' }[sign] ?? sign }
        : {
            amount: Number(amount.replace(',', '.')) * (names[unit?.toLowerCase() ?? ''] ?? 1),
            isLength: unit !== undefined,
          },
    )
  }
  return found
}

type Value = { amount: number; isLength: boolean }

export function readMeasure(text: string, unit: Unit | null): number | null {
  const list = tokens(text)
  if (!list?.length) return null
  const scale = unit ? points[unit] : 1
  let index = 0
  const next = (...signs: string[]): string | null => {
    const found = list[index]
    if (!found || !('sign' in found) || !signs.includes(found.sign)) return null
    index += 1
    return found.sign
  }
  const asLength = ({ amount, isLength }: Value) => (isLength ? amount : amount * scale)

  const value = (): Value | null => {
    if (next('-')) {
      const inner = value()
      return inner && { ...inner, amount: -inner.amount }
    }
    if (next('+')) return value()
    if (next('(')) {
      const inner = sum()
      return next(')') ? inner : null
    }
    const found = list[index]
    if (!found || 'sign' in found) return null
    index += 1
    return found
  }
  const product = (): Value | null => {
    let left = value()
    for (let sign = next('*', '/'); left && sign; sign = next('*', '/')) {
      const right = value()
      if (!right || (right.isLength && (sign === '/' || left.isLength))) return null
      left = {
        amount: sign === '*' ? left.amount * right.amount : left.amount / right.amount,
        isLength: left.isLength || right.isLength,
      }
    }
    return left
  }
  const sum = (): Value | null => {
    let left = product()
    for (let sign = next('+', '-'); left && sign; sign = next('+', '-')) {
      const right = product()
      if (!right) return null
      const added = asLength(right) * (sign === '+' ? 1 : -1)
      left = { amount: asLength(left) + added, isLength: true }
    }
    return left
  }

  const result = sum()
  const total = result && index === list.length ? asLength(result) : null
  return total !== null && Number.isFinite(total) ? total : null
}

export function writeMeasure(amount: number, unit: Unit): string {
  const digits = { pt: 1, in: 3, cm: 2, mm: 1 }[unit]
  return `${Number((amount / points[unit]).toFixed(digits))} ${unit}`
}
