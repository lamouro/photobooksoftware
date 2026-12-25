import { parseArgs } from 'node:util'
import root from '../package.json' with { type: 'json' }

export function requestedVersion(): string {
  const { values } = parseArgs({
    options: { version: { type: 'string', default: root.version } },
  })
  if (!/^\d+\.\d+\.\d+$/.test(values.version)) {
    throw new Error(`Version must look like 1.2.3, not ${values.version}`)
  }
  return values.version
}
