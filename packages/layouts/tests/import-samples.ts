import type { LeftOut, TextFile } from '@photobook/text'

type Sample = {
  name: string
  file: TextFile
  text: string[]
  leftOut?: Partial<Record<LeftOut, number>>
  pictures?: number
}

const bytes = (text: string) => new TextEncoder().encode(text)
const latin = (text: string) => Uint8Array.from(text, (letter) => letter.charCodeAt(0))
export const picture = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3])
const pictureHex = Array.from(picture, (byte) => byte.toString(16).padStart(2, '0')).join('')

const office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const main = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const packaged = 'http://schemas.openxmlformats.org/package/2006/relationships'
const relations = (list: [id: string, type: string, target: string, isExternal?: boolean][]) =>
  `${head}<Relationships xmlns="${packaged}">${list
    .map(
      ([id, type, target, isExternal]) =>
        `<Relationship Id="${id}" Type="${office}/${type}" Target="${target}"${isExternal ? ' TargetMode="External"' : ''}/>`,
    )
    .join('')}</Relationships>`

const style = (id: string, name: string, inside = '') =>
  `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/>${inside}</w:style>`
const styles = `${head}<w:styles xmlns:w="${main}">
${style('Normal', 'Normal')}
${style('Titel', 'Title')}
${style('Kop1', 'heading 1', '<w:rPr><w:b/></w:rPr>')}
${style('Kop2', 'heading 2', '<w:basedOn w:val="Kop1"/>')}
${style('Part', 'My part', '<w:basedOn w:val="Kop1"/>')}
${style('Zitat', 'Quote')}
${style('Strong', 'Loud', '<w:rPr><w:b/><w:i w:val="0"/></w:rPr>')}
${style('Bullets', 'List Bullet', '<w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr>')}
${style('TOC1', 'toc 1')}
<w:style w:type="character" w:styleId="Emphasis"><w:name w:val="Emphasis"/><w:rPr><w:i/></w:rPr></w:style>
</w:styles>`
const level = (index: number, format: string) =>
  `<w:lvl w:ilvl="${index}"><w:numFmt w:val="${format}"/></w:lvl>`
const numbering = `${head}<w:numbering xmlns:w="${main}">
<w:abstractNum w:abstractNumId="7">${level(0, 'bullet')}${level(1, 'lowerLetter')}</w:abstractNum>
<w:abstractNum w:abstractNumId="8">${level(0, 'decimal')}</w:abstractNum>
<w:num w:numId="1"><w:abstractNumId w:val="7"/></w:num>
<w:num w:numId="2"><w:abstractNumId w:val="8"/></w:num>
</w:numbering>`

export const word = (body: string, more: Record<string, string | Uint8Array> = {}): TextFile => ({
  kind: 'word',
  parts: Object.fromEntries(
    Object.entries({
      '_rels/.rels': relations([['rId1', 'officeDocument', 'word/document.xml']]),
      'word/_rels/document.xml.rels': relations([
        ['rId1', 'styles', 'styles.xml'],
        ['rId2', 'numbering', 'numbering.xml'],
        ['rId3', 'image', 'media/one.png'],
        ['rId4', 'image', 'file:///secret/picture.png', true],
        ['rId5', 'hyperlink', 'https://example.com/', true],
      ]),
      'word/styles.xml': styles,
      'word/numbering.xml': numbering,
      'word/media/one.png': picture,
      'word/document.xml': `${head}<w:document xmlns:w="${main}" xmlns:r="${office}"><w:body>${body}</w:body></w:document>`,
      ...more,
    }).map(([name, content]) => [name, typeof content === 'string' ? bytes(content) : content]),
  ),
})

const p = (inside: string, look = '') => `<w:p><w:pPr>${look}</w:pPr>${inside}</w:p>`
const r = (text: string, look = '') =>
  `<w:r><w:rPr>${look}</w:rPr><w:t xml:space="preserve">${text}</w:t></w:r>`
const styled = (id: string, text: string) => p(r(text), `<w:pStyle w:val="${id}"/>`)
const listed = (id: number, text: string, at = 0) =>
  p(r(text), `<w:numPr><w:ilvl w:val="${at}"/><w:numId w:val="${id}"/></w:numPr>`)
const drawing = (id: string, how = 'embed') =>
  `<w:r><w:drawing><a:graphic><pic:pic><a:blip r:${how}="${id}"/></pic:pic></a:graphic></w:drawing></w:r>`
const rtf = (body: string) =>
  latin(`{\\rtf1\\ansi\\ansicpg1252\\deff0
{\\fonttbl{\\f0\\froman Times;}{\\f1\\fnil\\fcharset204 Times Cyr;}}
{\\colortbl;\\red0\\green0\\blue0;}
{\\stylesheet{\\s0 Normal;}{\\s1\\b heading 1;}{\\s2 heading 2;}{\\*\\cs9 Emphasis;}{\\s5 Quote;}}
{\\*\\listtable{\\list{\\listlevel\\levelnfc23{\\leveltext\\'01\\u8226 ?;}}\\listid11}{\\list{\\listlevel\\levelnfc0{\\leveltext\\'02\\'00.;}}\\listid12}}
{\\*\\listoverridetable{\\listoverride\\listid11\\ls1}{\\listoverride\\listid12\\ls2}}
{\\info{\\title Hidden}{\\author Nobody}}
${body}}`)

export const samples: Sample[] = [
  {
    name: 'word: headings and paragraphs',
    file: word(
      styled('Titel', 'The Sea') +
        styled('Kop1', 'Arrival') +
        styled('Kop2', 'By boat') +
        p(r('We came &amp; saw &#x2014; twice.')) +
        p('') +
        styled('Part', 'Harbour') +
        p(r('Level four.'), '<w:outlineLvl w:val="3"/>'),
    ),
    text: [
      'title| The Sea',
      'chapter newPage| Arrival',
      'heading| By boat',
      'body| We came & saw — twice.',
      'body| ',
      'chapter newPage| Harbour',
      'heading| Level four.',
    ],
  },
  {
    name: 'word: bold, italic and the rest',
    file: word(
      p(
        r('Plain ') +
          r('bold', '<w:b/>') +
          r(' both', '<w:b/><w:i w:val="true"/>') +
          r(' off', '<w:b w:val="0"/>') +
          r(' named', '<w:rStyle w:val="Emphasis"/>') +
          r('line', '<w:u w:val="single"/>') +
          r('2', '<w:vertAlign w:val="superscript"/>') +
          r('CAPS', '<w:caps/>') +
          r('secret', '<w:vanish/>'),
      ) + p(r('Loud ') + r('soft', '<w:b w:val="0"/>'), '<w:pStyle w:val="Strong"/>'),
    ),
    text: ['body| Plain *bold*/* both*/ off/ named/_line_^2^{CAPS}', 'body| *Loud *soft'],
  },
  {
    name: 'word: lists',
    file: word(
      listed(1, 'Bread') +
        listed(1, 'Rye', 1) +
        listed(2, 'First') +
        listed(2, 'Second') +
        styled('Bullets', 'By style') +
        listed(0, 'Not a list'),
    ),
    text: [
      'body bullet| Bread',
      'body number| Rye',
      'body number| First',
      'body number| Second',
      'body bullet| By style',
      'body| Not a list',
    ],
  },
  {
    name: 'word: pictures inside and linked',
    file: word(
      p(r('Before') + drawing('rId3')) +
        p(drawing('rId3')) +
        p(drawing('rId3') + drawing('rId3') + r('After')) +
        p(drawing('rId4', 'link') + r('Linked')) +
        p('<w:r><w:drawing><c:chart/></w:drawing></w:r>' + r('Chart')),
    ),
    pictures: 1,
    leftOut: { pictures: 1, drawings: 1 },
    text: [
      'body picture0| Before',
      'body picture0| ',
      'body picture0| ',
      'body picture0| After',
      'body| Linked',
      'body| Chart',
    ],
  },
  {
    name: 'word: tables, notes, comments and headers',
    file: word(
      p(
        r('Kept') +
          '<w:r><w:footnoteReference w:id="1"/></w:r><w:r><w:commentReference w:id="1"/></w:r>',
      ) +
        `<w:tbl><w:tr><w:tc>${p(r('Cell'))}</w:tc></w:tr></w:tbl>` +
        p(r('After') + '<w:r><w:endnoteReference w:id="1"/></w:r><m:oMath/>'),
      {
        'word/_rels/document.xml.rels': relations([
          ['rId1', 'header', 'header1.xml'],
          ['rId2', 'footer', 'footer1.xml'],
        ]),
      },
    ),
    leftOut: { tables: 1, notes: 2, comments: 1, equations: 1, headers: 1 },
    text: ['body| Kept', 'body| After'],
  },
  {
    name: 'word: changes, links, fields and contents',
    file: word(
      `<w:sdt><w:sdtPr><w:docPartObj><w:docPartGallery w:val="Table of Contents"/></w:docPartObj></w:sdtPr><w:sdtContent>${styled('TOC1', 'Arrival 1')}</w:sdtContent></w:sdt>` +
        p(
          `<w:ins>${r('New ')}</w:ins><w:del><w:r><w:delText>old</w:delText></w:r></w:del><w:hyperlink r:id="rId5">${r('link')}</w:hyperlink>`,
        ) +
        p(
          '<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText>PAGE</w:instrText></w:r>' +
            r('7'),
        ) +
        `<w:sdt><w:sdtContent>${p(r('In a box'))}</w:sdtContent></w:sdt>`,
    ),
    leftOut: { contents: 1, deleted: 1, links: 1 },
    text: ['body| New link', 'body| 7', 'body| In a box'],
  },
  {
    name: 'word: page breaks, alignment and quotes',
    file: word(
      p(r('One'), '<w:jc w:val="center"/>') +
        p('<w:r><w:br w:type="page"/></w:r>') +
        p(r('Two') + '<w:r><w:br/></w:r>' + r('lines'), '<w:jc w:val="both"/>') +
        p(r('Mid') + '<w:r><w:br w:type="page"/></w:r>' + r('dle'), '<w:jc w:val="right"/>') +
        p(r('Own page'), '<w:pageBreakBefore/>') +
        styled('Zitat', 'Said'),
    ),
    text: [
      'body center| One',
      'body justify newPage| Two\nlines',
      'body right| Mid',
      'body right newPage| dle',
      'body newPage| Own page',
      'quote| Said',
    ],
  },
  {
    name: 'word: other prefixes, choices and text boxes',
    file: word('', {
      'word/document.xml': `${head}<!-- note --><x:document xmlns:x="http://purl.oclc.org/ooxml/wordprocessingml/main"><x:body><x:p><x:r><x:t><![CDATA[A < B]]></x:t></x:r><x:r><x:noBreakHyphen/><x:t>C</x:t></x:r></x:p><x:p><x:r><mc:AlternateContent><mc:Choice><x:drawing><x:txbxContent><x:p/></x:txbxContent></x:drawing></mc:Choice><mc:Fallback><x:pict/></mc:Fallback></mc:AlternateContent><x:t>Beside</x:t></x:r></x:p></x:body></x:document>`,
    }),
    leftOut: { textBoxes: 1 },
    text: ['body| A < B\u2011C', 'body| Beside'],
  },
  {
    name: 'rtf: letters and marks',
    file: {
      kind: 'rtf',
      bytes: rtf(
        "\\pard Plain {\\b bold}{\\b\\i  both} \\i slanted\\i0  \\ul line\\ulnone  caf\\'e9 \\u8212?\\uc2\\u228xx{\\v secret} \\{1\\}\\par\\pard\\qc H{\\sub 2}O\\line{\\super n}{\\caps up}\\emdash\\ldblquote q\\rdblquote\\par",
      ),
    },
    text: [
      'body| Plain *bold*/* both*/ /slanted/ _line_ café —ä {1}',
      'body center| H~2~O\n^n^{up}—“q”',
    ],
  },
  {
    name: 'rtf: headings, lists and page breaks',
    file: {
      kind: 'rtf',
      bytes: rtf(
        '\\pard\\s1\\b Arrival\\par\\pard\\plain\\s2 By boat\\par\\pard\\plain\\ls1{\\listtext\\bullet\\tab}Bread\\par\\pard\\ls2 {\\listtext 1.\\tab}First\\par\\pard{\\*\\pn\\pnlvlblt}\\pard Text\\page\\par\\pard\\s5 Said\\par\\pard\\outlinelevel1 Deeper\\par',
      ),
    },
    text: [
      'chapter newPage| Arrival',
      'heading| By boat',
      'body bullet| Bread',
      'body number| First',
      'body| Text',
      'quote newPage| Said',
      'heading| Deeper',
    ],
  },
  {
    name: 'rtf: pictures, tables and notes',
    file: {
      kind: 'rtf',
      bytes: rtf(
        `{\\header Top}\\pard Before{\\footnote A note}\\par{\\*\\shppict{\\pict{\\*\\picprop}\\pngblip\\picw10 ${pictureHex}}}{\\nonshppict{\\pict\\wmetafile8 00}}Below\\par\\trowd\\pard\\intbl Cell\\cell Two\\cell\\row\\trowd\\intbl Three\\cell\\row\\pard{\\pict\\wmetafile8 0102}After\\par{\\pict\\jpegblip\\bin3 {}\\}{\\field{\\*\\fldinst PAGE}{\\fldrslt 7}}\\par`,
      ),
    },
    pictures: 2,
    leftOut: { headers: 1, notes: 1, tables: 1, pictures: 1 },
    text: ['body| Before', 'body picture0| Below', 'body| After', 'body picture1| 7'],
  },
  {
    name: 'rtf: another alphabet',
    file: {
      kind: 'rtf',
      bytes: rtf("\\pard\\f1 \\'cf\\'f0\\'e8\\'e2\\'e5\\'f2\\f0  \\'cf\\par\\u-10179?\\u-8704?"),
    },
    text: ['body| Привет Ï', 'body| 😀'],
  },
  {
    name: 'plain: chapters with wrapped lines',
    file: {
      kind: 'plain',
      bytes: bytes(
        '\ufeffCHAPTER I.\n\nThe morning was grey and the harbour still slept when\nwe carried the last of the boxes over the wet stones and\ndown the steps to the boat.\n\nNobody spoke of the night before, though all of us had\nheard it, and each of us thought that the others had not\nheard a thing.\n\nChapter 2: The Crossing\n\nIt rained.\n\nEpilogue\n\nHome.\n',
      ),
    },
    text: [
      'chapter newPage| CHAPTER I.',
      'body| The morning was grey and the harbour still slept when we carried the last of the boxes over the wet stones and down the steps to the boat.',
      'body| Nobody spoke of the night before, though all of us had heard it, and each of us thought that the others had not heard a thing.',
      'chapter newPage| Chapter 2: The Crossing',
      'body| It rained.',
      'chapter newPage| Epilogue',
      'body| Home.',
    ],
  },
  {
    name: 'plain: wide letters',
    file: {
      kind: 'plain',
      bytes: Uint8Array.from([
        0xff,
        0xfe,
        ...Array.from('Één\r\ntwee\fdrie').flatMap((letter) => {
          const code = letter.charCodeAt(0)
          return [code & 255, code >> 8]
        }),
      ]),
    },
    text: ['body| Één', 'body| twee', 'body newPage| drie'],
  },
  {
    name: 'plain: old letters, one line for each paragraph',
    file: {
      kind: 'plain',
      bytes: latin(
        'Caf\xe9 \x93Zee\x94\nA part of the story is not a heading.\n\nChapters are long\n',
      ),
    },
    text: [
      'body| Café “Zee”',
      'body| A part of the story is not a heading.',
      'body| Chapters are long',
    ],
  },
]
