import { packageApp } from './package-app.ts'
import { requestedVersion } from './version.ts'

await packageApp(requestedVersion())
