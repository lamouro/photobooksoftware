import { applyLayout, applyTheme, themes } from '../../../packages/layouts/src/index.ts'
import { assert, isPhoto, layoutNamed, layouts, run, sampleBook } from '../M12-audit-1/setup.ts'

const [gallery, snapshots] = ['Gallery Wall', 'Snapshots'].map((name) => themes.find((theme) => theme.name === name)!)
const make = (theme: typeof gallery) => {
  const themed = run(sampleBook(), applyTheme(sampleBook(), theme!, layouts).filter(({ type }) => type === 'changeBook' || type === 'putStyles'))
  return run(themed, applyLayout(themed, themed.cover.id, layoutNamed('cover-framed'), { photoIds: ['photo-0'] }).commands)
}
const borderOf = (book: ReturnType<typeof make>) => book.cover.objects.find(isPhoto)!.border
const book = make(gallery)
assert.deepEqual(borderOf(book), gallery!.frame.border)
const switched = run(book, applyTheme(book, snapshots!, layouts))
assert.deepEqual(borderOf(switched), borderOf(make(snapshots)), 'the untouched cover photo follows the new theme')
