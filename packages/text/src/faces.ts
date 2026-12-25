export type FontFace = {
  family: string
  weight: number
  italic: boolean
  file: string
  noEmbedding?: true
}

const weights: Record<string, number> = {
  Thin: 100,
  ExtraLight: 200,
  Light: 300,
  Regular: 400,
  Medium: 500,
  SemiBold: 600,
  Bold: 700,
  ExtraBold: 800,
  Black: 900,
}

const allWeights = Object.keys(weights)
const withItalics = (names: string[]) => names.flatMap((name) => [name, `${name}Italic`])

const files: [family: string, path: string, styles: string[]][] = [
  ['Lato', 'lato/Lato', withItalics(allWeights)],
  ['Poppins', 'poppins/Poppins', withItalics(allWeights)],
  ['Crimson Text', 'crimsontext/CrimsonText', withItalics(['Regular', 'SemiBold', 'Bold'])],
  ['Cardo', 'cardo/Cardo', ['Regular', 'RegularItalic', 'Bold']],
  ['PT Serif', 'ptserif/PT_Serif-Web', withItalics(['Regular', 'Bold'])],
  [
    'Spectral',
    'spectral/Spectral',
    withItalics(['ExtraLight', 'Light', 'Regular', 'Medium', 'SemiBold', 'Bold', 'ExtraBold']),
  ],
  ['Gilda Display', 'gildadisplay/GildaDisplay', ['Regular']],
  ['Abril Fatface', 'abrilfatface/AbrilFatface', ['Regular']],
  [
    'IBM Plex Mono',
    'ibmplexmono/IBMPlexMono',
    withItalics(['Thin', 'ExtraLight', 'Light', 'Regular', 'Medium', 'SemiBold', 'Bold']),
  ],
  ['Alice', 'alice/Alice', ['Regular']],
  ['Caveat Brush', 'caveatbrush/CaveatBrush', ['Regular']],
  ['DM Serif Display', 'dmserifdisplay/DMSerifDisplay', withItalics(['Regular'])],
  ['Prata', 'prata/Prata', ['Regular']],
  ['Italiana', 'italiana/Italiana', ['Regular']],
  ['Homemade Apple', 'homemadeapple/HomemadeApple', ['Regular']],
]

export const bundledFaces: FontFace[] = files.flatMap(([family, path, styles]) =>
  styles.map((style) => ({
    family,
    weight: weights[style.replace('Italic', '')] ?? 400,
    italic: style.endsWith('Italic'),
    file: `${path}-${style.replace('RegularItalic', 'Italic')}.ttf`,
  })),
)
