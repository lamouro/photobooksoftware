import createHyphenator, { type HyphenationFunctionSync } from 'hyphen'
import english from 'hyphen/patterns/en-us.js'

const softHyphen = '\u00ad'
const hyphenate = createHyphenator(english) as HyphenationFunctionSync
const word = /^[^\p{L}\p{N}]*(\p{L}{5,})[^\p{L}\p{N}]*$/u
const leastBefore = 2
const leastAfter = 3
const known = new Map<string, number[]>()

function breaksInWord(letters: string): number[] {
  const parts = hyphenate(letters).split(softHyphen)
  let at = 0
  return parts
    .slice(0, -1)
    .map((part) => (at += part.length))
    .filter((place) => place >= leastBefore && letters.length - place >= leastAfter)
}

export function hyphenPlaces(text: string): number[] {
  const letters = word.exec(text)?.[1]
  if (!letters) return []
  const places = known.get(letters) ?? breaksInWord(letters)
  known.set(letters, places)
  const start = text.indexOf(letters)
  return places.map((place) => start + place)
}
