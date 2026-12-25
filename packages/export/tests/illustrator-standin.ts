import { runInNewContext } from 'node:vm'

export type Item = {
  kind: string
  layer: string
  [property: string]: unknown
}
type StandInDocument = {
  preset: Record<string, unknown>
  artboards: { name: string; artboardRect: number[] }[]
  layers: { name: string; locked: boolean; printable: boolean; items: Item[] }[]
  savedAs: string | null
}
export type StandIn = {
  documents: StandInDocument[]
  alerts: string[]
  calls: string[]
  error: unknown
}
type Options = {
  version?: string
  fonts: string[]
  files: string[]
  linesOf: (contents: string) => string[]
}

const laterBuiltIns: Record<string, string[]> = {
  'Array.prototype': [
    'every',
    'filter',
    'find',
    'findIndex',
    'flat',
    'flatMap',
    'forEach',
    'includes',
    'indexOf',
    'lastIndexOf',
    'map',
    'reduce',
    'some',
    'at',
  ],
  'String.prototype': [
    'trim',
    'startsWith',
    'endsWith',
    'includes',
    'padStart',
    'repeat',
    'replaceAll',
    'normalize',
  ],
  Object: ['keys', 'assign', 'entries', 'values', 'create', 'defineProperty', 'freeze'],
  Array: ['isArray', 'from', 'of'],
  globalThis: [
    'JSON',
    'Map',
    'Set',
    'Promise',
    'Symbol',
    'Proxy',
    'Reflect',
    'console',
    'WebAssembly',
    'Intl',
  ],
}

const known: Record<string, string[]> = {
  document: [],
  artboard: ['name', 'artboardRect'],
  layer: ['name', 'locked', 'printable'],
  group: ['name', 'clipped'],
  path: [
    'closed',
    'filled',
    'stroked',
    'fillColor',
    'strokeColor',
    'strokeWidth',
    'clipping',
    'guides',
  ],
  point: ['anchor', 'leftDirection', 'rightDirection', 'pointType'],
  placed: ['file', 'width', 'height', 'position', 'opacity', 'name'],
  text: ['contents', 'columnCount', 'columnGutter', 'name'],
  range: ['start', 'end'],
  characters: [
    'textFont',
    'size',
    'autoLeading',
    'leading',
    'tracking',
    'baselineShift',
    'underline',
    'fillColor',
  ],
  paragraphs: [
    'justification',
    'hyphenation',
    'spaceBefore',
    'spaceAfter',
    'leftIndent',
    'firstLineIndent',
    'tabStops',
  ],
  application: ['userInteractionLevel', 'coordinateSystem'],
  preset: [
    'title',
    'colorMode',
    'units',
    'width',
    'height',
    'documentBleedLink',
    'documentBleedOffsetRect',
  ],
}

function strict<Value extends object>(kind: string, value: Value): Value {
  return new Proxy(value, {
    get: (target, key, receiver) => {
      if (typeof key === 'string' && !(key in target)) {
        throw new Error(`Illustrator has no ${kind}.${key}`)
      }
      return Reflect.get(target, key, receiver)
    },
    set: (target, key, next) => {
      if (!known[kind]?.includes(String(key))) {
        throw new Error(`Illustrator cannot set ${kind}.${String(key)}`)
      }
      if (typeof next === 'number' && !Number.isFinite(next)) throw new Error('an Error occurred')
      return Reflect.set(target, key, next)
    },
  })
}

const names = (enumeration: string, values: string[]) =>
  Object.fromEntries(values.map((value) => [value, `${enumeration}.${value}`]))

export function runScript(script: string, options: Options): StandIn {
  const { version = '24.0', fonts, linesOf } = options
  const record: StandIn = { documents: [], alerts: [], calls: [], error: null }
  const files = new Set(options.files)

  class StandInFile {
    readonly path: string

    constructor(path: string) {
      this.path = decodeURIComponent(path)
    }

    get parent() {
      return { absoluteURI: encodeURI(this.path.slice(0, this.path.lastIndexOf('/'))) }
    }

    get exists() {
      return files.has(this.path)
    }

    get name() {
      return encodeURIComponent(this.path.slice(this.path.lastIndexOf('/') + 1))
    }
  }

  const holderOf = (layer: string, items: Item[]) => {
    const front = (item: Item) => {
      items.unshift(item)
      return item
    }
    const path = (points: unknown[]): Item => {
      const item: Item = {
        kind: 'path',
        layer,
        points,
        closed: false,
        filled: true,
        stroked: true,
        fillColor: null,
        strokeColor: null,
        strokeWidth: 1,
        clipping: false,
        guides: false,
      }
      item.pathPoints = {
        add: () => {
          const point = { anchor: null, leftDirection: null, rightDirection: null, pointType: null }
          points.push(point)
          return strict('point', point)
        },
      }
      return strict('path', front(item))
    }
    return {
      pathItems: {
        add: () => path([]),
        rectangle: (top: number, left: number, width: number, height: number) =>
          path([{ top, left, width, height }]),
      },
      groupItems: {
        add: () => {
          const inside: Item[] = []
          const group = { kind: 'group', layer, name: '', clipped: false, items: inside }
          front(group)
          return strict('group', Object.assign(group, holderOf(layer, inside)))
        },
      },
      placedItems: {
        add: () => {
          const placed: Item = {
            kind: 'placed',
            layer,
            link: '',
            width: 0,
            height: 0,
            position: null,
            opacity: 100,
            name: '',
            angle: 0,
            embedded: false,
            rotate: (angle: number) => {
              placed.angle = Number(placed.angle) + angle
            },
            embed: () => {
              placed.embedded = true
            },
          }
          Object.defineProperty(placed, 'file', {
            get: () => placed.link,
            set: (file: StandInFile) => {
              if (!file.exists) throw new Error(`no file at ${file.path}`)
              placed.link = file.path
            },
          })
          return strict('placed', front(placed))
        },
      },
      textFrames: { areaText: (area: Item) => text(area) },
    }

    function text(area: Item) {
      items.splice(
        items.findIndex((item) => item.points === area.points),
        1,
      )
      const characters: Record<string, unknown>[] = []
      const paragraphs: Record<string, unknown>[] = []
      const item: Item = {
        kind: 'text',
        layer,
        area: (area.points as unknown[])[0],
        angle: 0,
        contents: '',
        columnCount: 1,
        columnGutter: 0,
        name: '',
        characters,
        paragraphs,
        rotate: (angle: number) => {
          item.angle = Number(item.angle) + angle
        },
      }
      Object.defineProperties(item, {
        lines: { get: () => linesOf(String(item.contents)).map((contents) => ({ contents })) },
        textRange: {
          get: () => {
            const range = {
              start: 0,
              end: String(item.contents).length,
              get characterAttributes() {
                return attributes('characters', characters, range)
              },
              get paragraphAttributes() {
                return attributes('paragraphs', paragraphs, range)
              },
            }
            return strict('range', range)
          },
        },
      })
      return strict('text', front(item))
    }
  }

  function attributes(
    kind: 'characters' | 'paragraphs',
    list: Record<string, unknown>[],
    { start, end }: { start: number; end: number },
  ) {
    const found = {
      start,
      end,
      ...Object.fromEntries((known[kind] ?? []).map((key) => [key, null])),
    }
    list.push(found)
    return strict(kind, found)
  }

  function newDocument(preset: Record<string, unknown>) {
    const layers: StandInDocument['layers'] = []
    const wrapped: object[] = []
    const addLayer = (name: string) => {
      const layer = { name, locked: false, printable: true, items: [] as Item[] }
      layers.unshift(layer)
      const strictLayer = strict('layer', Object.assign(layer, holderOf('', layer.items)))
      wrapped.unshift(strictLayer)
      return strictLayer
    }
    addLayer('Layer 1')
    const artboards: StandInDocument['artboards'] = [
      { name: 'Artboard 1', artboardRect: [0, 0, Number(preset.width), -Number(preset.height)] },
    ]
    const document: StandInDocument = { preset, artboards, layers, savedAs: null }
    record.documents.push(document)
    const boards = {
      get 0() {
        return strict('artboard', artboards[0] ?? {})
      },
      add: (rectangle: number[]) => {
        if (artboards.length >= 1000) throw new Error('too many artboards')
        const board = { name: '', artboardRect: Array.from(rectangle) }
        artboards.push(board)
        return strict('artboard', board)
      },
    }
    return strict('document', {
      artboards: boards,
      layers: Object.assign(wrapped, { add: () => addLayer('') }),
      saveAs: (file: StandInFile) => {
        if (file.exists) record.calls.push(`overwrote ${file.path}`)
        files.add(file.path)
        document.savedAs = file.path
      },
    })
  }

  const blank = (kind: string) =>
    function blankObject(this: object) {
      return kind === 'preset'
        ? strict(kind, Object.fromEntries((known.preset ?? []).map((key) => [key, null])))
        : this
    }
  const app = strict('application', {
    version,
    userInteractionLevel: 'UserInteractionLevel.DISPLAYALERTS',
    coordinateSystem: '',
    startupPresetsList: ['Mobile', 'Print', 'Web'],
    textFonts: {
      getByName: (name: string) => {
        if (!fonts.includes(name)) throw new Error('No such element')
        return { name }
      },
    },
    documents: {
      addDocument: (name: string, preset: Record<string, unknown>, asks: boolean) => {
        record.calls.push(`addDocument ${name} ${asks}`)
        return newDocument(preset)
      },
    },
    quit: () => record.calls.push('quit'),
  })
  const scope = {
    app,
    alert: (message: string) => {
      record.alerts.push(message)
      if (app.userInteractionLevel !== 'UserInteractionLevel.DISPLAYALERTS') {
        record.calls.push('hidden alert')
      }
    },
    $: { fileName: '/package/Build in Illustrator.jsx' },
    File: StandInFile,
    DocumentPreset: blank('preset'),
    CMYKColor: blank('color'),
    RGBColor: blank('color'),
    TabStopInfo: blank('tab'),
    IllustratorSaveOptions: blank('options'),
    PointType: names('PointType', ['CORNER']),
    Justification: names('Justification', ['LEFT', 'CENTER', 'RIGHT', 'FULLJUSTIFYLASTLINELEFT']),
    TabStopAlignment: names('TabStopAlignment', ['Left']),
    DocumentColorSpace: names('DocumentColorSpace', ['CMYK', 'RGB']),
    RulerUnits: names('RulerUnits', ['Points']),
    CoordinateSystem: names('CoordinateSystem', ['DOCUMENTCOORDINATESYSTEM']),
    UserInteractionLevel: names('UserInteractionLevel', ['DISPLAYALERTS', 'DONTDISPLAYALERTS']),
  }
  const removal = Object.entries(laterBuiltIns)
    .flatMap(([owner, list]) => list.map((name) => `delete ${owner}.${name};`))
    .join('')
  try {
    runInNewContext(`${removal}\n${script}`, scope)
  } catch (error) {
    record.error = error
  }
  return record
}
