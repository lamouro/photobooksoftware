import { writeFileSync } from 'node:fs'
import { sampleBook } from '../../../packages/core/tests/sample-book.ts'
import { check, desk, rename, run } from './help.ts'
const hour = 60 * 60 * 1000
const at = desk()
let session = await at.create(sampleBook())
at.clock.now += hour
run(session, rename('Old work'))
session.close()
at.clock.now -= 3 * hour
session = await at.open(session.path)
run(session, rename('Today, first'))
at.clock.now += hour
run(session, rename('Today, latest'))
check(session.backups().some(({ changedAt }) => changedAt === Date.parse(session.book.changedAt)), 'set up: no backup of the latest work')
session.close()
writeFileSync(session.path, 'rubbish'.repeat(1000))
const recovered = await at.open(session.path)
recovered.close()
check(recovered.book.title === 'Today, latest', `recovered "${recovered.book.title}" though a backup of "Today, latest" exists`)
