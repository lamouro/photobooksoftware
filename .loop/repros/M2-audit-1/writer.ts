import { applyCommands, blankPage } from '@photobook/core'
import { photoFrame, storyOf, textBox } from '../../../packages/core/tests/sample-book.ts'
import { desk, run } from './help.ts'
const at = desk(process.argv[3])
const session = await at.open(process.argv[2]!)
process.send?.('open')
for (;;) {
  const story = storyOf('x'.repeat(200))
  const pages = [blankPage(), blankPage()].map((page) => ({ ...page, objects: [photoFrame(null)] }))
  pages[0]!.objects.push(textBox(story.id) as never)
  run(session, [{ type: 'putStories', stories: [story] }, { type: 'addPages', at: 2, pages }])
  await new Promise((done) => setTimeout(done, 5))
  run(session, [{ type: 'deletePages', pageIds: pages.map(({ id }) => id) }])
  await new Promise((done) => setTimeout(done, 5))
}
