import { expect, test } from 'vitest'
import { dateInName, dateInPhoto } from '../src/dates.ts'
import { shiftDate } from '../src/index.ts'

test.each([
  ['2023:05:01 12:33:44', undefined, '2023-05-01T12:33:44'],
  ['2023:05:01 12:33:44', '+02:00', '2023-05-01T12:33:44+02:00'],
  ['2023-05-01T12:33:44Z', undefined, '2023-05-01T12:33:44Z'],
  ['2023-05-01T12:33:44.120-07:00', undefined, '2023-05-01T12:33:44-07:00'],
  ['2023-05-01T12:33', undefined, '2023-05-01T12:33:00'],
  ['0000:00:00 00:00:00', undefined, null],
  ['2023:02:30 10:00:00', undefined, null],
  ['    :  :     :  :  ', undefined, null],
  [undefined, undefined, null],
])('the photo date %s with zone %s is %s', (value, zone, want) => {
  expect(dateInPhoto(value, zone)).toBe(want)
})

test.each([
  ['IMG_20230501_123344.jpg', '2023-05-01T12:33:44'],
  ['PXL_20230501_123344123.jpg', '2023-05-01T12:33:44'],
  ['Screenshot_2023-05-01-12-33-44.png', '2023-05-01T12:33:44'],
  ['2023-05-01 12.33.44.jpg', '2023-05-01T12:33:44'],
  ['WhatsApp Image 2023-05-01 at 12.33.44.jpeg', '2023-05-01T12:33:44'],
  ['IMG-20230501-WA0007.jpg', '2023-05-01T00:00:00'],
  ['20230501_996699.jpg', '2023-05-01T00:00:00'],
  ['IMG20230501123344.jpg', '2023-05-01T12:33:44'],
  ['20230501123344567.jpg', '2023-05-01T12:33:44'],
  ['WhatsApp Image 2023-05-01 at 10.15.22 PM.jpeg', '2023-05-01T22:15:22'],
  ['Screenshot 2023-05-01 at 9.15.22\u202fPM.png', '2023-05-01T21:15:22'],
  ['2023-05-01 12.15.22 AM.jpg', '2023-05-01T00:15:22'],
  ['2023-05-01 12.15.22 PM.jpg', '2023-05-01T12:15:22'],
  ['1970-01-01.jpg', '1970-01-01T00:00:00'],
  ['2023050112.jpg', null],
  ['IMG_20231399_123344.jpg', null],
  ['DSC_0042.JPG', null],
  ['120230501.jpg', null],
  ['20991231.jpg', null],
])('the name %s gives %s', (name, want) => {
  expect(dateInName(name, Date.UTC(2030, 0, 1))).toBe(want)
})

test('dates shift together and keep their zone', () => {
  const hour = 60 * 60 * 1000
  expect(shiftDate('2023-12-31T23:30:00', hour)).toBe('2024-01-01T00:30:00')
  expect(shiftDate('2023-05-01T12:00:00+02:00', -hour)).toBe('2023-05-01T11:00:00+02:00')
  expect(shiftDate('2023-05-01T12:00:00.500Z', hour)).toBe('2023-05-01T13:00:00Z')
})
