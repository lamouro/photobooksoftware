import { isKnown } from '../../../packages/ai/src/known.ts'

const notes = ['The new boat, then two days with Anna in York.']
console.log({ York: isKnown('York', notes), Paris: isKnown('Paris', notes), 'New York': isKnown('New York', notes) })
if (!isKnown('York', notes) || isKnown('Paris', notes)) throw new Error('the check itself is wrong')
process.exit(isKnown('New York', notes) ? 1 : 0)
