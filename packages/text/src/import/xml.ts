import { decodeAs } from './decode.ts'
import { UnreadableText } from './draft.ts'

export type XmlNode = {
  name: string
  attributes: Record<string, string>
  children: (XmlNode | string)[]
}

const deepest = 256
const mostParts = 3_000_000
const fewChildren = 16
const known = new Map([
  ['http://schemas.openxmlformats.org/wordprocessingml/2006/main', 'w'],
  ['http://purl.oclc.org/ooxml/wordprocessingml/main', 'w'],
  ['http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'r'],
  ['http://purl.oclc.org/ooxml/officeDocument/relationships', 'r'],
])
const entities = new Map([
  ['lt', '<'],
  ['gt', '>'],
  ['amp', '&'],
  ['quot', '"'],
  ['apos', "'"],
])
const token =
  /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<\/([^\s>]+)\s*>|<([^\s/>!?]+)(?=[\s/>])((?:[^>"']|"[^"]*"|'[^']*')*)>|([^<]+)|(<)/g
const attribute = /([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/g

function decoded(text: string): string {
  return text.replaceAll(/&(#x[\da-f]+|#\d+|\w+);/gi, (whole, name: string) => {
    if (!name.startsWith('#')) return entities.get(name) ?? whole
    const code = /^#x/i.test(name) ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1))
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ''
  })
}

export function readXml(bytes: Uint8Array): XmlNode {
  const isWide = bytes[0] === 0xff || bytes[0] === 0xfe
  const encoding = isWide ? (bytes[0] === 0xff ? 'utf-16le' : 'utf-16be') : 'utf-8'
  const source = decodeAs(encoding, bytes)
  if (/<!DOCTYPE/i.test(source)) throw new UnreadableText('This file defines its own entities')
  const root: XmlNode = { name: '', attributes: {}, children: [] }
  const open = [root]
  const prefixes = new Map<string, string>()
  let left = mostParts
  const count = () => {
    if (!left--) throw new UnreadableText('This file has too many parts')
  }
  const named = (name: string) => {
    const [first = '', second] = name.split(':')
    if (second === undefined) return prefixes.has('') ? `${prefixes.get('')}:${first}` : first
    return `${prefixes.get(first) ?? first}:${second}`
  }
  for (const [, data, closing, opening, inside = '', words, stray] of source.matchAll(token)) {
    const parent = open.at(-1)!
    if (closing === undefined) count()
    if (data !== undefined) parent.children.push(data)
    else if (words !== undefined) {
      if (parent !== root) parent.children.push(decoded(words))
    } else if (closing !== undefined) {
      if (open.length < 2 || named(closing) !== parent.name)
        throw new UnreadableText('A part of this file is damaged')
      open.pop()
    } else if (opening !== undefined) {
      const found: { name: string; value: string }[] = []
      for (const [, name = '', a, b] of inside.matchAll(attribute)) {
        const value = a ?? b
        if (value === undefined) continue
        count()
        found.push({ name, value: decoded(value) })
      }
      for (const { name, value } of found) {
        const prefix = name === 'xmlns' ? '' : name.startsWith('xmlns:') ? name.slice(6) : null
        const usual = known.get(value)
        if (prefix !== null && usual) prefixes.set(prefix, usual)
      }
      const node: XmlNode = {
        name: named(opening),
        attributes: Object.fromEntries(
          found.map(({ name, value }) => [name.includes(':') ? named(name) : name, value]),
        ),
        children: [],
      }
      parent.children.push(node)
      if (!inside.endsWith('/')) open.push(node)
      if (open.length > deepest) throw new UnreadableText('This file is nested too deeply')
    } else if (stray !== undefined) throw new UnreadableText('A part of this file is damaged')
  }
  const top = root.children.find((each) => typeof each !== 'string')
  if (open.length > 1 || !top) throw new UnreadableText('A part of this file is damaged')
  return top
}

export const nodesIn = ({ children }: XmlNode): XmlNode[] =>
  children.filter((each): each is XmlNode => typeof each !== 'string')

const firsts = new WeakMap<XmlNode, Map<string, XmlNode>>()

function firstIn(node: XmlNode): Map<string, XmlNode> {
  const indexed = firsts.get(node)
  if (indexed) return indexed
  const found = new Map(
    nodesIn(node)
      .toReversed()
      .map((each) => [each.name, each]),
  )
  firsts.set(node, found)
  return found
}

export function child(node: XmlNode | undefined, name: string): XmlNode | undefined {
  if (!node) return undefined
  return node.children.length > fewChildren
    ? firstIn(node).get(name)
    : nodesIn(node).find((each) => each.name === name)
}

export const wordsIn = ({ children }: XmlNode): string =>
  children.map((each) => (typeof each === 'string' ? each : wordsIn(each))).join('')

export function findIn(node: XmlNode, isWanted: (node: XmlNode) => boolean): XmlNode | undefined {
  if (isWanted(node)) return node
  for (const each of nodesIn(node)) {
    const found = findIn(each, isWanted)
    if (found) return found
  }
  return undefined
}
