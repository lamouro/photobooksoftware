import { expect, test } from 'vitest'
import { readMeasure, writeMeasure } from '../src/index.ts'

const mm = 72 / 25.4

test.each([
  ['3in + 5mm', 216 + 5 * mm],
  ['3 in+5 mm', 216 + 5 * mm],
  ['2', 144],
  ['2 + 1cm', 144 + 10 * mm],
  ['1,5 cm', 15 * mm],
  ['.5"', 36],
  ['12pt', 12],
  ['-1in', -72],
  ['1in - 6pt', 66],
  ['3in / 2', 108],
  ['2 * (1in + 1in)', 288],
  ['(1 + 2) × 2', 432],
  ['1 + 2 * 3', 504],
])('%s', (text, expected) => {
  expect(readMeasure(text, 'in')).toBeCloseTo(expected)
})

test.each([
  '',
  ' ',
  'wide',
  '3 inches of rain',
  '3in 4in',
  '3in +',
  '1in * 1in',
  '1/0',
  '(1',
  '1in / 1in',
  'Infinity',
])('%s is refused', (text) => {
  expect(readMeasure(text, 'in')).toBeNull()
})

test('angles take plain numbers', () => {
  expect(readMeasure('45° + 5', null)).toBe(50)
})

test('a written length reads back within its rounding', () => {
  expect(writeMeasure(216, 'in')).toBe('3 in')
  expect(writeMeasure(100, 'cm')).toBe('3.53 cm')
  expect(readMeasure(writeMeasure(123.4, 'in'), 'cm')).toBeCloseTo(123.4, 0)
})
