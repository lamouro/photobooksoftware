import { expect, picture, run } from './run.ts'
const xmp = `<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:description><rdf:Alt><rdf:li xml:lang="x-default">Mum &amp; Dad</rdf:li></rdf:Alt></dc:description></rdf:Description></rdf:RDF></x:xmpmeta>`
const { added } = await run({ 'a.jpg': await picture().withXmp(xmp).jpeg().toBuffer() })
expect('caption', added['a.jpg']?.photo.caption, 'Mum & Dad')
