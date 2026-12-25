import 'electron'
import { spawnSync } from 'node:child_process'

const needsScreen = process.platform === 'linux' && !process.env.DISPLAY
const playwright = [process.execPath, 'node_modules/@playwright/test/cli.js', 'test']
const [program = '', ...args] = [
  ...(needsScreen ? ['xvfb-run', '-a'] : []),
  ...playwright,
  ...process.argv.slice(2),
]
process.exitCode = spawnSync(program, args, { stdio: 'inherit' }).status ?? 1
