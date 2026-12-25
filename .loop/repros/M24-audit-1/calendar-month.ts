import assert from 'node:assert/strict'
import type { Notebook } from '@photobook/core'
import { daysOn, monthsFrom, pagesForYear, startingNotebook } from '../../../packages/core/src/notebook.ts'

const startsOn = '2028-02-29'
const notebook: Notebook = { ...startingNotebook(), design: 'diary', startsOn }
const days = Array.from({ length: pagesForYear(notebook) }, (_, index) => daysOn(notebook, index)).flat()
const shown = monthsFrom(startsOn).map(({ year, month }) => `${year}-${String(month + 1).padStart(2, '0')}`)
const missing = days.filter((day) => !shown.includes(day.slice(0, 7)))
assert.deepEqual(missing, [])
