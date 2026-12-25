import { withoutStyling } from '../../../packages/text/src/index.ts'
import { assert } from '../M12-audit-1/setup.ts'

const html = `<p>Hello</p><!-- ${'<'.repeat(100_000)}`
const start = performance.now()
withoutStyling(html)
const took = performance.now() - start
assert.ok(took < 1000, `a 100 KB paste holds the window for ${Math.round(took)} ms, and twice the size takes four times as long`)
