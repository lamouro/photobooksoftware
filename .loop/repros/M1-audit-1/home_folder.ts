import { privateDetails } from '../../../scripts/private-details.ts'

const paths = [`C:${'\\Users\\'}\u00c9mile\\book`, `/home${'/'}\u00c9mile/book`, `C:${'\\Users\\'}\u674e\\book`]
const missed = paths.filter(
  (path) => !privateDetails('notes.txt', Buffer.from(path).toString('latin1')).length,
)
console.log(`${missed.length} of ${paths.length} home folder names were not found`)
process.exitCode = missed.length ? 1 : 0
